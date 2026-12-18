const log4js = require('log4js')
const { randomUUID } = require('crypto')

const walletDBService = require('../postgres/walletDBService')
const {
  getVerificationSessionInfo
} = require('../waltid/verifier2Service')

const {
  PRESENTATION_REQUEST_STATUS,
  PRESENTATION_REQUEST_RESULT,
  PRESENTATION_REQUEST_RESULT_REASON,
  VERIFICATION_SESSION_STATUS
} = require('../../constants/credentialConstants')

const serverConfig = require('../../../config/server.json')

const logger = log4js.getLogger('presentationRequestPollingService')

// ポーリング設定情報
const pollingConfig = serverConfig.presentationRequestPolling

// ポーリング対象状態
const POLLING_TARGET_STATUSES = [
  PRESENTATION_REQUEST_STATUS.UNPRESENTED,
  PRESENTATION_REQUEST_STATUS.PRESENTING
]

// 終端状態
const FINISHED_STATUSES = [
  PRESENTATION_REQUEST_STATUS.PRESENTED,
  PRESENTATION_REQUEST_STATUS.EXPIRED,
  PRESENTATION_REQUEST_STATUS.LOST
]

// 旧形式SD-JWTのvct-integrityエラーメッセージ
const LEGACY_VCT_INTEGRITY_ERROR_PREFIX =
  'vct#integrity claim is missing'

// ポーリングタイマー
let pollingTimer = null

// 実行中のポーリング処理
let pollingPromise = null

// ポーリング停止フラグ
let isPollingStopped = true

/**
 * DB処理エラー
 */
class PollingDBError extends Error {
  constructor(error, sessionId = null) {
    super('Presentation Request polling DB error.')

    this.name = 'PollingDBError'
    this.code = error?.code
    this.sessionId = sessionId
    this.cause = error
  }
}

/**
 * ポーリング設定値のエラーを生成する
 *
 * @param {string} key 設定項目名
 * @returns {Error} エラー情報
 */
const createConfigError = (key) => {
  return new Error(
    `Invalid Presentation Request polling configuration: ${key}`
  )
}

/**
 * ポーリング設定値の妥当性を検証する
 */
const validatePollingConfig = () => {
  if (
    !pollingConfig ||
    typeof pollingConfig !== 'object' ||
    Array.isArray(pollingConfig)
  ) {
    throw createConfigError('presentationRequestPolling')
  }

  if (typeof pollingConfig.enabled !== 'boolean') {
    throw createConfigError('enabled')
  }

  // ポーリングの有効・無効にかかわらず停止処理設定を検証する
  if (
    !Number.isSafeInteger(pollingConfig.shutdownTimeout) ||
    pollingConfig.shutdownTimeout <= 0 ||
    pollingConfig.shutdownTimeout * 1000 > 2147483647
  ) {
    throw createConfigError('shutdownTimeout')
  }

  // ポーリングが無効の場合はその他の設定値を検証しない
  if (!pollingConfig.enabled) {
    return
  }

  const numericKeys = [
    'interval',
    'batchSize',
    'concurrency',
    'timeout',
    'processingTimeout',
    'errorThreshold',
    'lockTimeout'
  ]

  for (const key of numericKeys) {
    const value = pollingConfig[key]

    if (!Number.isSafeInteger(value) || value <= 0) {
      throw createConfigError(key)
    }
  }

  if (pollingConfig.interval * 1000 > 2147483647) {
    throw createConfigError('interval')
  }

  if (pollingConfig.timeout * 1000 > 2147483647) {
    throw createConfigError('timeout')
  }

  if (pollingConfig.concurrency > pollingConfig.batchSize) {
    throw createConfigError('concurrency')
  }

  if (pollingConfig.lockTimeout <= pollingConfig.timeout) {
    throw createConfigError('lockTimeout')
  }
}

/**
 * 停止処理タイムアウトを取得する
 *
 * @returns {number} 停止処理タイムアウト（ミリ秒）
 */
const getShutdownTimeout = () => {
  return pollingConfig.shutdownTimeout * 1000
}

/**
 * DB処理を実行する
 *
 * @param {Function} callback DB処理
 * @param {string|null} sessionId Verification Session ID
 * @returns {Promise<*>} DB処理結果
 */
const executeDB = async (callback, sessionId = null) => {
  try {
    return await callback()
  } catch (error) {
    if (error instanceof PollingDBError) {
      throw error
    }

    throw new PollingDBError(error, sessionId)
  }
}

/**
 * DBの現在日時を取得する
 *
 * @param {string|null} sessionId Verification Session ID
 * @returns {Promise<Date>} DBの現在日時
 */
const getCurrentDBDate = async (sessionId = null) => {
  return executeDB(async () => {
    const result = await walletDBService.query(`
      SELECT clock_timestamp() AS current_datetime
    `)

    const currentDate = new Date(result.rows[0]?.currentDatetime)

    if (!Number.isFinite(currentDate.getTime())) {
      throw new Error('Failed to get current database datetime.')
    }

    return currentDate
  }, sessionId)
}

/**
 * ポーリング対象を取得する
 *
 * @param {number} limit 最大取得件数
 * @param {string[]} acquiredSessionIds 取得済みSession ID
 * @returns {Promise<Object[]>} ポーリング対象
 */
const getPollingTargets = async (
  limit,
  acquiredSessionIds = []
) => {
  const pollingToken = randomUUID()

  return executeDB(async () => {
    return walletDBService.withTransaction(async (client) => {
      const sql = `
        WITH targets AS (
          SELECT
            session_id,
            last_checked_at AS previous_last_checked_at
          FROM
            presentation_request_status
          WHERE
            status = ANY($1::varchar[])
            AND (
              last_checked_at IS NULL
              OR last_checked_at <=
                clock_timestamp() - ($2 * INTERVAL '1 second')
            )
            AND (
              polling_locked_until IS NULL
              OR polling_locked_until <= clock_timestamp()
            )
            AND NOT (
              session_id = ANY($3::varchar[])
            )
          ORDER BY
            last_checked_at ASC NULLS FIRST,
            create_date ASC,
            session_id ASC
          LIMIT $4
          FOR UPDATE SKIP LOCKED
        )
        UPDATE
          presentation_request_status AS prs
        SET
          polling_token = $5,
          polling_locked_until =
            clock_timestamp() + ($6 * INTERVAL '1 second'),
          last_checked_at = clock_timestamp(),
          update_date = clock_timestamp()
        FROM
          targets
        WHERE
          prs.session_id = targets.session_id
        RETURNING
          prs.*,
          targets.previous_last_checked_at
      `

      const values = [
        POLLING_TARGET_STATUSES,
        pollingConfig.interval,
        acquiredSessionIds,
        limit,
        pollingToken,
        pollingConfig.lockTimeout
      ]

      const result = await walletDBService._query(
        client,
        sql,
        values
      )

      return result.rows
    })
  })
}

/**
 * Presentation Requestの有効期限切れを判定する
 *
 * @param {Object} target ポーリング対象
 * @param {Date} currentDate DBの現在日時
 * @returns {boolean} 有効期限切れの場合はtrue
 */
const isRequestExpired = (target, currentDate) => {
  const expiresAt = Number(target.expiresAt)

  if (
    target.expiresAt === null ||
    target.expiresAt === undefined ||
    !Number.isSafeInteger(expiresAt)
  ) {
    throw new Error('Invalid Presentation Request expiration date.')
  }

  return currentDate.getTime() >= expiresAt
}

/**
 * 検証処理タイムアウトを判定する
 *
 * @param {Date} processingSince 検証処理開始確認日時
 * @param {Date} currentDate DBの現在日時
 * @returns {boolean} タイムアウトの場合はtrue
 */
const isProcessingTimeout = (
  processingSince,
  currentDate
) => {
  if (!processingSince) {
    return false
  }

  const startedAt = new Date(processingSince).getTime()

  if (!Number.isFinite(startedAt)) {
    throw new Error('Invalid verification processing date.')
  }

  return currentDate.getTime() >=
    startedAt + pollingConfig.processingTimeout * 1000
}

/**
 * オブジェクト形式を判定する
 *
 * @param {*} value 判定対象
 * @returns {boolean} オブジェクトの場合はtrue
 */
const isObject = (value) => {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
}

/**
 * VP提示件数の上限超過を判定する
 *
 * @param {Object} sessionInfo Verification Session情報
 * @returns {boolean} 上限超過の場合はtrue
 */
const isVpCountExceeded = (sessionInfo) => {
  const vpToken = sessionInfo.presented_raw_data?.vpToken

  if (vpToken === undefined || vpToken === null) {
    return false
  }

  if (!isObject(vpToken)) {
    throw new Error('Invalid VP Token structure.')
  }

  // クエリ単位でVP提示件数を判定する
  return Object.values(vpToken).some((tokens) => {
    if (!Array.isArray(tokens)) {
      throw new Error('Invalid VP Token query structure.')
    }

    return tokens.length >= 2
  })
}

/**
 * VP検証ルールを取得する
 *
 * @param {Object} sessionInfo Verification Session情報
 * @returns {Object[]|null} VP検証ルール
 */
const getVpPolicies = (sessionInfo) => {
  const vpPolicies = sessionInfo.policy_results?.vp_policies

  if (!isObject(vpPolicies)) {
    return null
  }

  const policies = []

  for (const queryPolicies of Object.values(vpPolicies)) {
    if (!isObject(queryPolicies)) {
      return null
    }

    for (const policy of Object.values(queryPolicies)) {
      if (!isObject(policy)) {
        return null
      }

      policies.push(policy)
    }
  }

  return policies
}

/**
 * VC検証ルールを取得する
 *
 * @param {Object} sessionInfo Verification Session情報
 * @returns {Object[]|null} VC検証ルール
 */
const getVcPolicies = (sessionInfo) => {
  const policyResults = sessionInfo.policy_results

  if (!isObject(policyResults)) {
    return null
  }

  const vcPolicies = policyResults.vc_policies
  const specificVcPolicies = policyResults.specific_vc_policies

  if (
    !Array.isArray(vcPolicies) ||
    !isObject(specificVcPolicies)
  ) {
    return null
  }

  const policies = [...vcPolicies]

  for (const queryPolicies of Object.values(specificVcPolicies)) {
    if (!Array.isArray(queryPolicies)) {
      return null
    }

    policies.push(...queryPolicies)
  }

  if (policies.some((policy) => !isObject(policy))) {
    return null
  }

  return policies
}

/**
 * 旧形式SD-JWTのvct-integrityエラーを判定する
 *
 * @param {Object} policy VC検証ルール
 * @returns {boolean} 対象エラーの場合はtrue
 */
const isLegacyVctIntegrityFailure = (policy) => {
  return policy.success !== true &&
    policy.policy?.policy === 'vct-integrity' &&
    typeof policy.error === 'string' &&
    policy.error.startsWith(
      LEGACY_VCT_INTEGRITY_ERROR_PREFIX
    )
}

/**
 * 旧形式SD-JWTのvct-integrityエラーのみであるかを判定する
 *
 * @param {Object} sessionInfo Verification Session情報
 * @returns {boolean} 対象エラーのみの場合はtrue
 */
const isLegacyVctIntegrityOnly = (sessionInfo) => {
  if (
    sessionInfo.status !== VERIFICATION_SESSION_STATUS.FAILED ||
    sessionInfo.failure?.type !== 'vc_policy_violations'
  ) {
    return false
  }

  const vpPolicies = getVpPolicies(sessionInfo)
  const vcPolicies = getVcPolicies(sessionInfo)

  // 検証結果情報が不足している場合は検証成功としない
  if (
    !vpPolicies ||
    vpPolicies.length === 0 ||
    !vcPolicies ||
    vcPolicies.length === 0
  ) {
    return false
  }

  // VPの検証ルールがすべて成功していること
  if (vpPolicies.some((policy) => policy.success !== true)) {
    return false
  }

  // 失敗したVCの検証ルールを取得する
  const failedVcPolicies = vcPolicies.filter(
    (policy) => policy.success !== true
  )

  if (failedVcPolicies.length === 0) {
    return false
  }

  return failedVcPolicies.every(
    isLegacyVctIntegrityFailure
  )
}

/**
 * 検証結果を判定する
 *
 * @param {Object} sessionInfo Verification Session情報
 * @returns {Object} 検証結果
 */
const determineVerificationResult = (sessionInfo) => {
  // VP提示件数上限超過を優先して判定する
  if (isVpCountExceeded(sessionInfo)) {
    return {
      result: PRESENTATION_REQUEST_RESULT.FAILURE,
      result_reason:
        PRESENTATION_REQUEST_RESULT_REASON.VP_COUNT_EXCEEDED
    }
  }

  // 検証成功
  if (
    sessionInfo.status === VERIFICATION_SESSION_STATUS.SUCCESSFUL
  ) {
    return {
      result: PRESENTATION_REQUEST_RESULT.SUCCESS,
      result_reason: null
    }
  }

  // 旧形式SD-JWTのvct-integrity未設定
  if (isLegacyVctIntegrityOnly(sessionInfo)) {
    return {
      result: PRESENTATION_REQUEST_RESULT.SUCCESS,
      result_reason:
        PRESENTATION_REQUEST_RESULT_REASON.LEGACY_VCT_INTEGRITY
    }
  }

  // その他の検証失敗
  return {
    result: PRESENTATION_REQUEST_RESULT.FAILURE,
    result_reason:
      PRESENTATION_REQUEST_RESULT_REASON.POLICY_FAILED
  }
}

/**
 * DID URLからDIDを取得する
 *
 * @param {string} value DIDまたはDID URL
 * @returns {string|null} DID
 */
const extractDid = (value) => {
  if (typeof value !== 'string') {
    return null
  }

  const did = value.split(/[/?#]/)[0]

  if (!/^did:[a-z0-9]+:[A-Za-z0-9._:%-]+$/.test(did)) {
    return null
  }

  return did
}

/**
 * JWKから提示者DIDを取得する
 *
 * @param {Object} jwk JWK
 * @returns {Promise<string|null>} 提示者DID
 */
const getPresenterDidByJwk = async (jwk) => {
  if (!isObject(jwk)) {
    return null
  }

  // TODO:
  // JWK Thumbprintを生成し、did_aliases.key_idに対応するDIDを取得する。
  // 既存のDID取得処理及びテーブル定義の確認後に実装する。

  return null
}

/**
 * presented_presentationsを「クエリID → 提示の配列」の形にそろえる
 *
 * walt.id 1.0.0は「クエリID → 提示1つ」、1.3.1は「クエリID → 提示の配列」で返すため、
 * 配列でない値は配列に包む（docs/waltid-131-c11.md の5章。C-2）
 *
 * @param {Object} presentedPresentations Verification Session情報のpresented_presentations
 * @returns {Object} クエリIDごとの提示の配列
 */
const normalizePresentedPresentations = (presentedPresentations) => {
  if (!isObject(presentedPresentations)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(presentedPresentations).map(([queryId, presentations]) => {
      if (Array.isArray(presentations)) {
        return [queryId, presentations]
      }

      return [
        queryId,
        presentations === null || presentations === undefined
          ? []
          : [presentations]
      ]
    })
  )
}

/**
 * Verification Session情報から提示者DIDを取得する
 *
 * @param {Object} sessionInfo Verification Session情報
 * @returns {Promise<string|null>} 提示者DID
 */
const getPresenterDid = async (sessionInfo) => {
  const dids = new Set()

  const presentations = Object.values(
    normalizePresentedPresentations(sessionInfo.presented_presentations)
  ).flat()

  const credentials =
    sessionInfo.presented_credentials || {}

  let hasJwtVp = false

  // JWT VPの署名者DIDを取得する
  for (const presentation of presentations) {
    if (presentation?.format !== 'jwt_vc_json') {
      continue
    }

    hasJwtVp = true

    const did = extractDid(
      presentation.payload?.iss
    )

    if (did) {
      dids.add(did)
    }
  }

  // JWT VPが含まれる場合はJWT VPの署名者DIDを使用する
  if (hasJwtVp) {
    return dids.size > 0
      ? [...dids].join(',')
      : null
  }

  // SD-JWTのみの場合はcnfから提示者DIDを取得する
  for (const queryCredentials of Object.values(credentials)) {
    if (!Array.isArray(queryCredentials)) {
      continue
    }

    for (const credential of queryCredentials) {
      if (
        credential?.format !== 'dc+sd-jwt' &&
        credential?.type !== 'vc-sd_jwt'
      ) {
        continue
      }

      // SD-JWTのレスポンス構造確認後に取得箇所を確定する
      const cnf = credential.credentialData?.cnf

      if (!cnf) {
        continue
      }

      const did = extractDid(cnf.kid)

      if (did) {
        dids.add(did)
        continue
      }

      if (cnf.jwk) {
        const jwkDid = await getPresenterDidByJwk(cnf.jwk)

        if (jwkDid) {
          dids.add(jwkDid)
        }
      }
    }
  }

  return dids.size > 0
    ? [...dids].join(',')
    : null
}

/**
 * 保存対象の検証ルール情報を生成する
 *
 * @param {Object} policy 検証ルール情報
 * @returns {Object} 保存対象の検証ルール情報
 */
const createPolicyDefinitionData = (policy) => {
  if (!isObject(policy)) {
    return {}
  }

  // 検証ルールの引数及び認証情報は保存しない
  return {
    policy: policy.policy,
    id: policy.id
  }
}

/**
 * 保存対象のVC検証結果を生成する
 *
 * @param {Object} policy VC検証結果
 * @returns {Object} 保存対象のVC検証結果
 */
const createVcPolicyResultData = (policy) => {
  return {
    policy: createPolicyDefinitionData(policy.policy),
    success: policy.success,
    query_id: policy.query_id,
    credential_index: policy.credential_index
  }
}

/**
 * 保存対象のVP検証結果を生成する
 *
 * @param {Object} vpPolicies VP検証結果
 * @returns {Object} 保存対象のVP検証結果
 */
const createVpPolicyResultData = (vpPolicies = {}) => {
  return Object.fromEntries(
    Object.entries(vpPolicies).map(
      ([queryId, queryPolicies]) => {
        return [
          queryId,
          Object.fromEntries(
            Object.entries(queryPolicies).map(
              ([policyId, policy]) => {
                return [
                  policyId,
                  {
                    policy_executed: createPolicyDefinitionData(
                      policy.policy_executed
                    ),
                    success: policy.success,
                    execution_time: policy.execution_time
                  }
                ]
              }
            )
          )
        ]
      }
    )
  )
}

/**
 * 保存対象の検証結果情報を生成する
 *
 * @param {Object} sessionInfo Verification Session情報
 * @returns {Object} 検証結果情報
 */
const createVerificationResultData = (sessionInfo) => {
  const policyResults = sessionInfo.policy_results || {}

  const specificVcPolicies = Object.fromEntries(
    Object.entries(
      policyResults.specific_vc_policies || {}
    ).map(([queryId, policies]) => {
      return [
        queryId,
        policies.map(createVcPolicyResultData)
      ]
    })
  )

  // 検証ルールの引数及び認証情報を除外する
  return {
    status: sessionInfo.status,

    policy_results: {
      vp_policies: createVpPolicyResultData(
        policyResults.vp_policies || {}
      ),

      vc_policies: (
        policyResults.vc_policies || []
      ).map(createVcPolicyResultData),

      specific_vc_policies: specificVcPolicies,

      overallSuccess: policyResults.overallSuccess
    },

    // walt.id の版によらず「クエリID → 提示の配列」で保存する（C-2）
    presented_presentations: normalizePresentedPresentations(
      sessionInfo.presented_presentations
    ),

    presented_credentials:
      sessionInfo.presented_credentials || {},

    failure: sessionInfo.failure
      ? {
          type: sessionInfo.failure.type
        }
      : null
  }
}

/**
 * VP検証結果登録情報を生成する
 *
 * @param {Object} target ポーリング対象
 * @param {Object} sessionInfo Verification Session情報
 * @returns {Object} VP検証結果登録情報
 */
const createVpVerificationResultData = (
  target,
  sessionInfo
) => {
  return {
    session_id: target.sessionId,
    group_id: target.groupId,
    vp_token: JSON.stringify(
      sessionInfo.presented_raw_data.vpToken
    ),
    verify_result: JSON.stringify(
      createVerificationResultData(sessionInfo)
    )
  }
}

/**
 * 終端状態の更新情報を生成する
 *
 * @param {string} status Presentation Request状態
 * @param {string|null} resultReason 検証結果理由
 * @returns {Object} 更新情報
 */
const createFinishedUpdateData = (
  status,
  resultReason = null
) => {
  return {
    status,
    result: null,
    result_reason: resultReason
  }
}

/**
 * 状態確認成功時の共通更新情報を生成する
 *
 * @param {Object} sessionInfo Verification Session情報
 * @param {Date} currentDate DBの現在日時
 * @returns {Object} 更新情報
 */
const createSuccessfulCheckUpdateData = (
  sessionInfo,
  currentDate
) => {
  return {
    waltid_status: sessionInfo.status,
    last_successful_checked_at: currentDate,
    error_count: 0
  }
}

/**
 * 確認不能時の警告ログを出力する
 *
 * @param {Object} target ポーリング対象
 * @param {string} message ログメッセージ
 * @param {string} resultReason 確認不能理由
 */
const logLostStatus = (
  target,
  message,
  resultReason
) => {
  logger.warn(message, {
    sessionId: target.sessionId,
    resultReason,
    previousStatus: target.status,
    expiresAt: target.expiresAt,
    previousLastCheckedAt: target.previousLastCheckedAt,
    lastSuccessfulCheckedAt: target.lastSuccessfulCheckedAt,
    processingSince: target.processingSince
  })
}

/**
 * 未提示状態の更新情報を生成する
 *
 * @returns {Object} 更新情報
 */
const createUnpresentedUpdateData = () => {
  return {
    status: PRESENTATION_REQUEST_STATUS.UNPRESENTED,
    processing_since: null
  }
}

/**
 * 提示中状態の更新情報を生成する
 *
 * @param {Object} target ポーリング対象
 * @param {Object} sessionInfo Verification Session情報
 * @param {Date} currentDate DBの現在日時
 * @returns {Object} 更新情報
 */
const createPresentingUpdateData = (
  target,
  sessionInfo,
  currentDate
) => {
  // IN_USEの場合は検証処理タイムアウトの判定を行わない
  if (
    sessionInfo.status === VERIFICATION_SESSION_STATUS.IN_USE
  ) {
    return {
      status: PRESENTATION_REQUEST_STATUS.PRESENTING
    }
  }

  // 検証処理開始確認日時が未設定の場合はDBの現在日時を使用する
  const processingSince =
    target.processingSince || currentDate

  // 検証処理タイムアウトを判定する
  if (isProcessingTimeout(processingSince, currentDate)) {
    logLostStatus(
      target,
      'Verification Session processing timeout.',
      PRESENTATION_REQUEST_RESULT_REASON.PROCESSING_TIMEOUT
    )

    return {
      ...createFinishedUpdateData(
        PRESENTATION_REQUEST_STATUS.LOST,
        PRESENTATION_REQUEST_RESULT_REASON.PROCESSING_TIMEOUT
      ),
      processing_since: processingSince
    }
  }

  return {
    status: PRESENTATION_REQUEST_STATUS.PRESENTING,
    processing_since: processingSince
  }
}

/**
 * 提示済み状態の更新情報を生成する
 *
 * @param {Object} sessionInfo Verification Session情報
 * @returns {Promise<Object>} 更新情報
 */
const createPresentedUpdateData = async (sessionInfo) => {
  const verificationResult =
    determineVerificationResult(sessionInfo)

  const presenterDid = await getPresenterDid(sessionInfo)

  return {
    status: PRESENTATION_REQUEST_STATUS.PRESENTED,
    presenter_did: presenterDid,
    ...verificationResult
  }
}

/**
 * 提示を受けたあとにIN_USEへ戻ったVerification Sessionを、提示済みとして判定する状態に読み替える
 *
 * walt.id 1.0.0のverifier2は、提示済みのセッションでも/requestを取り直すとstatusをIN_USEに戻し、
 * 期限後も消えない（KI-80）。policy_resultsとpresented_raw_data.vpTokenの両方が残っていれば
 * 提示済みとし、overallSuccessがtrueならSUCCESSFUL、それ以外はFAILEDとみなす（決定 1.3b-3・1.3b-4）
 *
 * @param {Object} sessionInfo Verification Session情報
 * @returns {Object} 判定に使用するVerification Session情報
 */
const resolveRevertedInUseSession = (sessionInfo) => {
  const vpToken = sessionInfo.presented_raw_data?.vpToken

  if (
    sessionInfo.status !== VERIFICATION_SESSION_STATUS.IN_USE ||
    !isObject(sessionInfo.policy_results) ||
    vpToken === undefined ||
    vpToken === null
  ) {
    return sessionInfo
  }

  return {
    ...sessionInfo,
    status:
      sessionInfo.policy_results.overallSuccess === true
        ? VERIFICATION_SESSION_STATUS.SUCCESSFUL
        : VERIFICATION_SESSION_STATUS.FAILED
  }
}

/**
 * Verification Session状態に応じた更新情報を生成する
 *
 * @param {Object} target ポーリング対象
 * @param {Object} sessionInfo Verification Session情報
 * @param {Date} currentDate DBの現在日時
 * @returns {Promise<Object>} 更新情報
 */
const createSessionUpdateData = async (
  target,
  sessionInfo,
  currentDate
) => {
  if (!isObject(sessionInfo)) {
    throw new Error('Invalid Verification Session information.')
  }

  if (sessionInfo.id !== target.sessionId) {
    throw new Error('Verification Session ID does not match.')
  }

  // IN_USEに戻った提示済みのセッションは、結果が残っていれば提示済みとして判定する（KI-80）。
  // waltid_statusにはverifier2の実際の値（IN_USE）を記録する
  const judgedSessionInfo = resolveRevertedInUseSession(sessionInfo)

  if (judgedSessionInfo !== sessionInfo) {
    logger.warn(
      'Verification Session reverted to IN_USE after presentation. Treated as presented.',
      {
        sessionId: target.sessionId,
        judgedStatus: judgedSessionInfo.status
      }
    )
  }

  let updateData

  switch (judgedSessionInfo.status) {
    case VERIFICATION_SESSION_STATUS.ACTIVE:
    case VERIFICATION_SESSION_STATUS.UNUSED:
      updateData = createUnpresentedUpdateData()
      break

    case VERIFICATION_SESSION_STATUS.IN_USE:
    case VERIFICATION_SESSION_STATUS.VALIDATING_RECEIVED_REQUEST:
    case VERIFICATION_SESSION_STATUS.PROCESSING_FLOW:
      updateData = createPresentingUpdateData(
        target,
        sessionInfo,
        currentDate
      )
      break

    case VERIFICATION_SESSION_STATUS.SUCCESSFUL:
    case VERIFICATION_SESSION_STATUS.FAILED:
      updateData = await createPresentedUpdateData(
        judgedSessionInfo
      )
      break

    case VERIFICATION_SESSION_STATUS.EXPIRED:
      updateData = createFinishedUpdateData(
        PRESENTATION_REQUEST_STATUS.EXPIRED
      )
      break

    default:
      logger.warn(
        'Unexpected Verification Session status.',
        {
          sessionId: target.sessionId,
          status: typeof sessionInfo.status === 'string'
            ? sessionInfo.status.slice(0, 64)
            : null
        }
      )

      return {}
  }

  return {
    ...createSuccessfulCheckUpdateData(
      sessionInfo,
      currentDate
    ),
    ...updateData
  }
}

/**
 * 有効期限前に未提示状態を確認済みであるかを判定する
 *
 * @param {Object} target ポーリング対象
 * @returns {boolean} 確認済みの場合はtrue
 */
const wasUnpresentedBeforeExpiration = (target) => {
  const expiresAt = Number(target.expiresAt)

  const previousLastCheckedAt =
    target.previousLastCheckedAt

  const lastSuccessfulCheckedAt =
    target.lastSuccessfulCheckedAt

  if (
    !previousLastCheckedAt ||
    !lastSuccessfulCheckedAt
  ) {
    return false
  }

  const previousCheckedTime =
    new Date(previousLastCheckedAt).getTime()

  const successfulCheckedTime =
    new Date(lastSuccessfulCheckedAt).getTime()

  // Presentation Requestの状態を判定する
  const isValidStatus =
    target.status ===
      PRESENTATION_REQUEST_STATUS.UNPRESENTED ||
    (
      target.status ===
        PRESENTATION_REQUEST_STATUS.PRESENTING &&
      target.waltidStatus ===
        VERIFICATION_SESSION_STATUS.IN_USE
    )

  // Verification Sessionの状態を判定する
  const isValidWaltidStatus = [
    VERIFICATION_SESSION_STATUS.ACTIVE,
    VERIFICATION_SESSION_STATUS.UNUSED,
    VERIFICATION_SESSION_STATUS.IN_USE
  ].includes(target.waltidStatus)

  return (
    isValidStatus &&
    isValidWaltidStatus &&
    previousCheckedTime < expiresAt &&
    successfulCheckedTime < expiresAt
  )
}

/**
 * Verification Session未検出時の更新情報を生成する
 *
 * @param {Object} target ポーリング対象
 * @param {Date} currentDate DBの現在日時
 * @returns {Object} 更新情報
 */
const createSessionNotFoundUpdateData = (
  target,
  currentDate
) => {
  // 有効期限切れを判定する
  if (
    isRequestExpired(target, currentDate) &&
    wasUnpresentedBeforeExpiration(target)
  ) {
    return {
      ...createFinishedUpdateData(
        PRESENTATION_REQUEST_STATUS.EXPIRED
      ),
      error_count: 0
    }
  }

  // 有効期限切れの条件を満たさない場合は確認不能とする
  logLostStatus(
    target,
    'Verification Session not found.',
    PRESENTATION_REQUEST_RESULT_REASON.SESSION_NOT_FOUND
  )

  return {
    ...createFinishedUpdateData(
      PRESENTATION_REQUEST_STATUS.LOST,
      PRESENTATION_REQUEST_RESULT_REASON.SESSION_NOT_FOUND
    ),
    error_count: 0
  }
}

/**
 * Verification Session情報取得エラー時の更新情報を生成する
 *
 * @param {Object} target ポーリング対象
 * @param {Error} error HTTP通信エラー
 * @returns {Object} 更新情報
 */
const createPollingErrorUpdateData = (
  target,
  error
) => {
  const errorCount = Number(target.errorCount || 0) + 1
  const httpStatus = error.response?.status

  const logData = {
    sessionId: target.sessionId,
    httpStatus,
    errorCode: error.code,
    errorCount
  }

  // 404以外の4xxの場合はエラーログを出力する
  if (
    httpStatus >= 400 &&
    httpStatus < 500 &&
    httpStatus !== 404
  ) {
    logger.error(
      'Verification Session information request failed.',
      logData
    )

    return {
      error_count: errorCount
    }
  }

  // タイムアウト、接続エラーまたは5xxの場合
  if (!httpStatus || httpStatus >= 500) {
    logger.warn(
      'Failed to get Verification Session information.',
      logData
    )
  } else {
    // その他のHTTPステータスの場合
    logger.warn(
      'Unexpected Verification Session HTTP status.',
      logData
    )
  }

  // 連続エラー回数が閾値以上の場合
  if (errorCount >= pollingConfig.errorThreshold) {
    logger.error(
      'Verification Session information retrieval error threshold reached.',
      logData
    )
  }

  return {
    error_count: errorCount
  }
}

/**
 * Presentation Request状態管理情報を更新する
 *
 * @param {Object} client DBクライアント
 * @param {Object} target ポーリング対象
 * @param {Object} updateData 更新情報
 * @returns {Promise<Object|null>} 更新結果
 */
const updatePresentationRequestStatus = async (
  client,
  target,
  updateData
) => {
  // 更新可能な項目を定義する
  const allowedColumns = [
    'status',
    'waltid_status',
    'presenter_did',
    'result',
    'result_reason',
    'last_successful_checked_at',
    'processing_since',
    'error_count'
  ]

  const columns = Object.keys(updateData)

  if (
    columns.some(
      (column) => !allowedColumns.includes(column)
    )
  ) {
    throw new Error('Invalid Presentation Request update column.')
  }

  const values = []

  const updateParts = columns.map((column) => {
    values.push(updateData[column])

    return `"${column}" = $${values.length}`
  })

  // 終端状態に遷移する場合は終了日時を設定する
  if (FINISHED_STATUSES.includes(updateData.status)) {
    updateParts.push(
      'finished_at = clock_timestamp()'
    )
  }

  // ポーリング対象確保情報を解除する
  updateParts.push(
    'polling_token = NULL',
    'polling_locked_until = NULL',
    'update_date = clock_timestamp()'
  )

  values.push(target.sessionId)
  const sessionIdIndex = values.length

  values.push(target.groupId)
  const groupIdIndex = values.length

  values.push(target.pollingToken)
  const pollingTokenIndex = values.length

  values.push(POLLING_TARGET_STATUSES)
  const statusesIndex = values.length

  const sql = `
    UPDATE
      presentation_request_status
    SET
      ${updateParts.join(', ')}
    WHERE
      session_id = $${sessionIdIndex}
      AND group_id = $${groupIdIndex}
      AND polling_token = $${pollingTokenIndex}
      AND status = ANY($${statusesIndex}::varchar[])
      AND polling_locked_until > clock_timestamp()
    RETURNING *
  `

  const result = await walletDBService._query(
    client,
    sql,
    values
  )

  if (result.rowCount === 0) {
    return null
  }

  return result.rows[0]
}

/**
 * VP検証結果を保存する
 *
 * @param {Object} client DBクライアント
 * @param {Object} vpData VP検証結果登録情報
 */
const saveVpVerificationResult = async (
  client,
  vpData
) => {
  const sql = `
    INSERT INTO vp (
      session_id,
      group_id,
      vp_token,
      verify_result,
      create_date,
      update_date
    )
    VALUES (
      $1,
      $2,
      $3,
      $4,
      clock_timestamp(),
      clock_timestamp()
    )
    ON CONFLICT (session_id)
    DO UPDATE SET
      vp_token = EXCLUDED.vp_token,
      verify_result = EXCLUDED.verify_result,
      update_date = clock_timestamp()
    WHERE
      vp.group_id = EXCLUDED.group_id
    RETURNING session_id
  `

  const values = [
    vpData.session_id,
    vpData.group_id,
    vpData.vp_token,
    vpData.verify_result
  ]

  const result = await walletDBService._query(
    client,
    sql,
    values
  )

  if (result.rowCount !== 1) {
    throw new Error(
      'Failed to save VP verification result.'
    )
  }
}

/**
 * Presentation Request状態及びVP検証結果を保存する
 *
 * @param {Object} target ポーリング対象
 * @param {Object} updateData 更新情報
 * @param {Object|null} vpData VP検証結果登録情報
 * @returns {Promise<Object|null>} 保存結果
 */
const savePollingResult = async (
  target,
  updateData,
  vpData = null
) => {
  const updatedData = await executeDB(async () => {
    return walletDBService.withTransaction(
      async (client) => {
        const result =
          await updatePresentationRequestStatus(
            client,
            target,
            updateData
          )

        // ポーリング対象の確保権限が失われている場合
        if (!result) {
          return null
        }

        // 提示済みの場合はVP検証結果を保存する
        if (
          result.status === PRESENTATION_REQUEST_STATUS.PRESENTED
        ) {
          if (!vpData) {
            throw new Error('VP verification result is required.')
          }

          await saveVpVerificationResult(
            client,
            vpData
          )
        }

        return result
      }
    )
  }, target.sessionId)

  if (!updatedData) {
    logger.warn(
      'Presentation Request polling lock is no longer valid.',
      {
        sessionId: target.sessionId
      }
    )

    return null
  }

  // コミット完了後に状態変更ログを出力する
  if (target.status !== updatedData.status) {
    logger.info(
      'Presentation Request status changed.',
      {
        sessionId: target.sessionId,
        flow: target.flow,
        requestId: target.requestId,
        previousStatus: target.status,
        status: updatedData.status,
        result: updatedData.result,
        resultReason: updatedData.resultReason
      }
    )
  }

  return updatedData
}

/**
 * ポーリング対象のVerification Session情報を取得する
 *
 * @param {Object} target ポーリング対象
 * @returns {Promise<Object>} Verification Session取得結果
 */
const fetchVerificationSession = async (target) => {
  try {
    const response = await getVerificationSessionInfo(
      target.sessionId,
      null,
      {
        timeout: pollingConfig.timeout * 1000,
        skipConcurrencyLimit: true,
        suppressErrorLog: true,
        returnResponse: true
      }
    )

    // HTTPステータスが200または404以外の場合
    if (
      response.status !== 200 &&
      response.status !== 404
    ) {
      const error = new Error(
        'Unexpected Verification Session HTTP status.'
      )

      error.response = {
        status: response.status
      }

      return {
        httpStatus: response.status,
        sessionInfo: null,
        error
      }
    }

    return {
      httpStatus: response.status,
      sessionInfo: response.data,
      error: null
    }
  } catch (error) {
    return {
      httpStatus: error.response?.status,
      sessionInfo: null,
      error
    }
  }
}

/**
 * Session単位のポーリング処理を実行する
 *
 * @param {Object} target ポーリング対象
 * @returns {Promise<Object>} ポーリング処理結果
 */
const pollingPresentationRequest = async (target) => {
  const {
    httpStatus,
    sessionInfo,
    error
  } = await fetchVerificationSession(target)

  let updateData = {}
  let vpData = null
  let isFailed = false

  // Verification Session情報の取得に失敗した場合
  if (
    httpStatus !== 200 &&
    httpStatus !== 404
  ) {
    updateData = createPollingErrorUpdateData(
      target,
      error
    )

    isFailed = true
  } else {
    // 状態判定に使用するDBの現在日時を取得する
    const currentDate = await getCurrentDBDate(
      target.sessionId
    )

    try {
      if (httpStatus === 404) {
        // Verification Sessionが存在しない場合
        updateData = createSessionNotFoundUpdateData(
          target,
          currentDate
        )
      } else {
        // Verification Sessionの状態を判定する
        updateData = await createSessionUpdateData(
          target,
          sessionInfo,
          currentDate
        )

        if (Object.keys(updateData).length === 0) {
          isFailed = true
        }

        // 提示済みの場合はVP検証結果登録情報を生成する
        if (
          updateData.status ===
          PRESENTATION_REQUEST_STATUS.PRESENTED
        ) {
          const vpToken =
            sessionInfo.presented_raw_data?.vpToken

          // VP Token情報が存在しない場合は確認不能とする
          if (
            vpToken === undefined ||
            vpToken === null
          ) {
            logger.error('VP Token is missing.', {
              sessionId: target.sessionId,
              resultReason:
                PRESENTATION_REQUEST_RESULT_REASON
                  .VP_TOKEN_MISSING
            })

            updateData = {
              ...createSuccessfulCheckUpdateData(
                sessionInfo,
                currentDate
              ),
              ...createFinishedUpdateData(
                PRESENTATION_REQUEST_STATUS.LOST,
                PRESENTATION_REQUEST_RESULT_REASON
                  .VP_TOKEN_MISSING
              )
            }

            isFailed = true
          } else {
            vpData = createVpVerificationResultData(
              target,
              resolveRevertedInUseSession(sessionInfo)
            )
          }
        }
      }
    } catch (error) {
      // DBエラーは解析エラーとして扱わない
      if (error instanceof PollingDBError) {
        throw error
      }

      logger.warn(
        'Failed to parse Verification Session information.',
        {
          sessionId: target.sessionId,
          errorCode: error.code,
          errorType: error.name
        }
      )

      // 解析途中の更新情報を破棄する
      updateData = {}
      vpData = null
      isFailed = true
    }
  }

  // 取得・解析失敗時も確保情報を解除する
  const updatedData = await savePollingResult(
    target,
    updateData,
    vpData
  )

  return {
    sessionId: target.sessionId,
    status: updatedData?.status || null,
    isFailed: isFailed || !updatedData
  }
}

/**
 * DBエラーログを出力する
 *
 * @param {Error} error DBエラー
 */
const logDBError = (error) => {
  logger.error(
    'Presentation Request polling DB error.',
    {
      sessionId: error.sessionId,
      errorCode: error.code,
      errorType: error.cause?.name
    }
  )
}

/**
 * ポーリング処理を実行する
 */
const executePolling = async () => {
  const startedAt = Date.now()

  // 今回のポーリング処理で取得済みのSession ID
  const acquiredSessionIds = new Set()

  // ポーリング処理結果
  const summary = {
    acquiredCount: 0,
    statusCounts: {
      [PRESENTATION_REQUEST_STATUS.UNPRESENTED]: 0,
      [PRESENTATION_REQUEST_STATUS.PRESENTING]: 0,
      [PRESENTATION_REQUEST_STATUS.PRESENTED]: 0,
      [PRESENTATION_REQUEST_STATUS.EXPIRED]: 0,
      [PRESENTATION_REQUEST_STATUS.LOST]: 0
    },
    failedCount: 0,
    interrupted: false
  }

  try {
    while (
      !isPollingStopped &&
      summary.acquiredCount < pollingConfig.batchSize
    ) {
      const remainingCount =
        pollingConfig.batchSize - summary.acquiredCount

      const limit = Math.min(
        pollingConfig.concurrency,
        remainingCount
      )

      // ポーリング対象を取得する
      const targets = await getPollingTargets(
        limit,
        [...acquiredSessionIds]
      )

      // ポーリング対象が存在しない場合は処理を終了する
      if (targets.length === 0) {
        break
      }

      for (const target of targets) {
        acquiredSessionIds.add(target.sessionId)
      }

      summary.acquiredCount += targets.length

      // 対象取得中に停止処理が開始された場合は新規処理を行わない
      if (isPollingStopped) {
        summary.interrupted = true
        break
      }

      // ポーリング対象を並列処理する
      const results = await Promise.allSettled(
        targets.map(
          (target) => pollingPresentationRequest(target)
        )
      )

      let hasDBError = false

      // ポーリング処理結果を集計する
      for (const result of results) {
        if (result.status === 'rejected') {
          summary.failedCount += 1

          if (result.reason instanceof PollingDBError) {
            hasDBError = true

            logDBError(result.reason)
          } else {
            logger.error(
              'Presentation Request polling processing failed.',
              {
                errorCode: result.reason?.code,
                errorType: result.reason?.name
              }
            )

            summary.interrupted = true
          }

          continue
        }

        const pollingResult = result.value

        if (pollingResult.isFailed) {
          summary.failedCount += 1
        }

        if (
          pollingResult.status &&
          Object.prototype.hasOwnProperty.call(
            summary.statusCounts,
            pollingResult.status
          )
        ) {
          summary.statusCounts[pollingResult.status] += 1
        }
      }

      // DBエラー発生時は新規対象の取得を中止する
      if (hasDBError || summary.interrupted) {
        summary.interrupted = true
        break
      }
    }
  } catch (error) {
    summary.interrupted = true

    if (error instanceof PollingDBError) {
      logDBError(error)
    } else {
      logger.error(
        'Presentation Request polling processing failed.',
        {
          errorCode: error.code,
          errorType: error.name
        }
      )
    }
  } finally {
    if (isPollingStopped) {
      summary.interrupted = true
    }

    // ポーリング処理結果をログに出力する
    logger.info(
      'Presentation Request polling completed.',
      {
        ...summary,
        processingTime: Date.now() - startedAt
      }
    )
  }
}

/**
 * ポーリング処理をスケジュールする
 */
const schedulePolling = () => {
  // 停止処理中または前回の処理が実行中の場合は処理を行わない
  if (isPollingStopped || pollingPromise) {
    return
  }

  pollingPromise = executePolling()
    .catch((error) => {
      logger.error(
        'Presentation Request polling processing failed.',
        {
          errorCode: error.code,
          errorType: error.name
        }
      )
    })
    .finally(() => {
      pollingPromise = null
    })
}

/**
 * ポーリング処理を開始する
 */
const startPolling = () => {
  // ポーリング設定値の妥当性を検証する
  validatePollingConfig()

  // ポーリングが無効の場合は処理を開始しない
  if (!pollingConfig.enabled) {
    return
  }

  // ポーリング処理が開始済みの場合は処理を行わない
  if (!isPollingStopped || pollingTimer) {
    return
  }

  isPollingStopped = false

  // 設定された実行間隔ごとにポーリング処理を実行する
  pollingTimer = setInterval(
    schedulePolling,
    pollingConfig.interval * 1000
  )

  logger.info(
    'Presentation Request polling started.',
    {
      ...pollingConfig
    }
  )
}

/**
 * ポーリング処理を停止する
 */
const stopPolling = async () => {
  // 新規ポーリング処理を停止する
  isPollingStopped = true

  // ポーリングタイマーを停止する
  if (pollingTimer) {
    clearInterval(pollingTimer)
    pollingTimer = null
  }

  // 実行中のポーリング処理の完了を待つ
  if (pollingPromise) {
    await pollingPromise
  }
}

module.exports = {
  validatePollingConfig,
  getShutdownTimeout,
  startPolling,
  stopPolling
}
