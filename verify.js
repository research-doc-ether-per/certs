const log4js = require('log4js')
const { randomUUID } = require('crypto')

const walletDBService = require('../db/walletDBService')
const { getVerificationSessionInfo } = require('../waltid/verifier2Service')
const { isFutureUnixMilliseconds } = require('../dateService')

const {
  PRESENTATION_REQUEST_STATUS,
  PRESENTATION_REQUEST_RESULT,
  PRESENTATION_REQUEST_RESULT_REASON,
  VERIFICATION_SESSION_STATUS,
} = require('../../constants/credentialConstants')

const serverConfig = require('../../../config/server.json')

const logger = log4js.getLogger('presentationRequestPollingService')

// ポーリング設定
const pollingConfig = serverConfig.presentationRequestPolling ?? {}

const POLLING_ENABLED = pollingConfig.enabled ?? true
const POLLING_INTERVAL = pollingConfig.interval ?? 30
const POLLING_BATCH_SIZE = pollingConfig.batchSize ?? 100
const POLLING_CONCURRENCY = pollingConfig.concurrency ?? 5
const POLLING_LOCK_TIMEOUT = pollingConfig.lockTimeout ?? 120
const PROCESSING_TIMEOUT = pollingConfig.processingTimeout ?? 600
const ERROR_THRESHOLD = pollingConfig.errorThreshold ?? 10

// Presentation Request関連定数
const STATUS = PRESENTATION_REQUEST_STATUS
const RESULT = PRESENTATION_REQUEST_RESULT
const REASON = PRESENTATION_REQUEST_RESULT_REASON
const WALTID_STATUS = VERIFICATION_SESSION_STATUS

// ポーリング実行管理情報
let pollingTimer = null
let pollingPromise = null
let isPollingStopped = true

/**
 * ポーリング設定を検証する
 *
 * @returns {void}
 */
const validatePollingConfig = () => {
  if (typeof POLLING_ENABLED !== 'boolean') {
    throw new Error('Invalid polling enabled configuration.')
  }

  const values = {
    POLLING_INTERVAL,
    POLLING_BATCH_SIZE,
    POLLING_CONCURRENCY,
    POLLING_LOCK_TIMEOUT,
    PROCESSING_TIMEOUT,
    ERROR_THRESHOLD,
  }

  Object.entries(values).forEach(([key, value]) => {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new Error(`Invalid polling configuration: ${key}`)
    }
  })

  // TODO:
  // walt.id APIの通信タイムアウト及び同時実行制限による
  // 待機時間を考慮し、確保時間の妥当性を確認する。
  if (POLLING_LOCK_TIMEOUT <= 10) {
    throw new Error('Polling lock timeout is too short.')
  }
}

/**
 * Presentation Requestのポーリング対象を取得・確保する
 *
 * @param {number} limit 最大取得件数
 * @param {string[]} processedSessionIds 処理済みSession ID一覧
 * @returns {Promise<Object[]>} ポーリング対象情報
 */
const getPollingTargets = async (
  limit,
  processedSessionIds = []
) => {
  logger.debug('*** getPollingTargets start ***')

  try {
    const pollingToken = randomUUID()

    return await walletDBService.withTransaction(async (client) => {
      const sql = `
        WITH targets AS (
          SELECT session_id
          FROM presentation_request_status
          WHERE status IN ($1, $2)
            AND (
              last_checked_at IS NULL
              OR last_checked_at <=
                CURRENT_TIMESTAMP
                - ($3::integer * INTERVAL '1 second')
            )
            AND (
              polling_locked_until IS NULL
              OR polling_locked_until <= CURRENT_TIMESTAMP
            )
            AND NOT (
              session_id = ANY($4::varchar[])
            )
          ORDER BY
            last_checked_at ASC NULLS FIRST,
            create_date ASC,
            session_id ASC
          LIMIT $5
          FOR UPDATE SKIP LOCKED
        )
        UPDATE presentation_request_status AS prs
        SET
          polling_token = $6,
          polling_locked_until =
            clock_timestamp()
            + ($7::integer * INTERVAL '1 second'),
          last_checked_at = clock_timestamp(),
          update_date = CURRENT_TIMESTAMP
        FROM targets
        WHERE prs.session_id = targets.session_id
        RETURNING prs.*
      `

      const values = [
        STATUS.UNPRESENTED,
        STATUS.PRESENTING,
        POLLING_INTERVAL,
        processedSessionIds,
        limit,
        pollingToken,
        POLLING_LOCK_TIMEOUT,
      ]

      const { rows } = await walletDBService._query(
        client,
        sql,
        values
      )

      return rows
    })
  } finally {
    logger.debug('*** getPollingTargets end ***')
  }
}

/**
 * Presentation Requestの有効期限切れを判定する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {boolean} 有効期限切れの場合はtrue
 */
const isRequestExpired = (target) => {
  const expiresAt = Number(target.expiresAt)

  if (
    target.expiresAt === null ||
    target.expiresAt === undefined ||
    target.expiresAt === '' ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= 0 ||
    !Number.isFinite(new Date(expiresAt).getTime())
  ) {
    throw new Error('Invalid Presentation Request expiration date.')
  }

  return !isFutureUnixMilliseconds(expiresAt)
}

/**
 * Presentation Requestの提示処理タイムアウトを判定する
 *
 * @param {Date|string|null} processingSince 提示処理開始日時
 * @returns {boolean} タイムアウトの場合はtrue
 */
const isProcessingTimeout = (processingSince) => {
  if (!processingSince) {
    return false
  }

  const startedAt = new Date(processingSince).getTime()

  if (!Number.isFinite(startedAt)) {
    throw new Error('Invalid processing start date.')
  }

  return Date.now() - startedAt >= PROCESSING_TIMEOUT * 1000
}

/**
 * 検証に失敗したポリシー情報を取得する
 *
 * @param {Object} session Verification Session情報
 * @returns {Object[]} 検証失敗ポリシー情報
 */
const getFailedPolicies = (session) => {
  const failedPolicies = []

  const policyResults = session.policy_results ?? {}

  // VPポリシー
  const vpPolicies = policyResults.vp_policies ?? {}

  Object.entries(vpPolicies).forEach(([queryId, policies]) => {
    Object.entries(policies ?? {}).forEach(([policyId, policy]) => {
      if (policy?.success === false) {
        failedPolicies.push({
          category: 'VP',
          queryId,
          policyId,
          policy,
        })
      }
    })
  })

  // VC共通ポリシー
  const vcPolicies = policyResults.vc_policies ?? []

  vcPolicies.forEach((policy) => {
    if (policy?.success === false) {
      failedPolicies.push({
        category: 'VC',
        queryId: policy.query_id,
        credentialIndex: policy.credential_index,
        policyId: policy.policy?.id ?? policy.policy?.policy,
        policy,
      })
    }
  })

  // VC個別ポリシー
  const specificVcPolicies =
    policyResults.specific_vc_policies ?? {}

  Object.entries(specificVcPolicies).forEach(
    ([queryId, policies]) => {
      const policyList = policies ?? []

      policyList.forEach((policy) => {
        if (policy?.success === false) {
          failedPolicies.push({
            category: 'SPECIFIC_VC',
            queryId,
            credentialIndex: policy.credential_index,
            policyId: policy.policy?.id ?? policy.policy?.policy,
            policy,
          })
        }
      })
    }
  )

  return failedPolicies
}

/**
 * VPの提示件数が上限を超えているか判定する
 *
 * @param {Object} session Verification Session情報
 * @returns {boolean} 上限超過の場合はtrue
 */
const isVpCountExceeded = (session) => {
  const vpToken = session.presented_raw_data?.vpToken

  if (
    !vpToken ||
    typeof vpToken !== 'object' ||
    Array.isArray(vpToken)
  ) {
    return false
  }

  // TODO:
  // VP提示件数の上限及び判定単位を確認する。
  //
  // ・Session単位
  // ・DCQL Query単位
  // ・DCQL multiple指定時の取り扱い
  // ・VP件数超過時のfailure情報
  //
  // 判定仕様確定後に実装する。

  return false
}

/**
 * 旧形式SD-JWTのvct#integrity未設定エラーを判定する
 *
 * @param {Object} failedPolicy 検証失敗ポリシー情報
 * @returns {boolean} 旧形式SD-JWTの場合はtrue
 */
const isLegacyVctIntegrityFailure = (failedPolicy) => {
  if (failedPolicy.policyId !== 'vct-integrity') {
    return false
  }

  // TODO:
  // vct#integrity未設定時の実際のResponseを確認する。
  //
  // ・vct_integrity_present === false
  // ・failure.violations
  // ・policy.error
  // ・対象証明書のformat
  //
  // vct#integrity未設定の場合のみ旧形式として扱う。
  // フォーマット不正及びハッシュ不一致は検証失敗とする。
  //
  // 判定仕様確定までは検証失敗として扱う。

  return false
}

/**
 * 旧形式SD-JWTのvct#integrity未設定による
 * 検証失敗のみであるか判定する
 *
 * @param {Object} session Verification Session情報
 * @param {Object[]} failedPolicies 検証失敗ポリシー情報
 * @returns {boolean} 判定結果
 */
const isLegacyVctIntegrityOnly = (
  session,
  failedPolicies
) => {
  if (
    session.status !== WALTID_STATUS.FAILED ||
    session.policy_results?.overallSuccess !== false ||
    failedPolicies.length === 0
  ) {
    return false
  }

  if (!failedPolicies.every(isLegacyVctIntegrityFailure)) {
    return false
  }

  // TODO:
  // failure.violationsにその他の検証失敗が
  // 含まれていないことを確認する。
  //
  // VP検証、DCQL検証及び必要なポリシーが
  // すべて正常に実行されていることを確認する。
  //
  // 判定仕様確定後に実装する。

  return false
}

/**
 * Presentation Requestの最終検証結果を判定する
 *
 * @param {Object} session Verification Session情報
 * @returns {Object} 検証結果情報
 */
const determineVerificationResult = (session) => {
  // VP提示件数上限チェック
  if (isVpCountExceeded(session)) {
    return {
      result: RESULT.FAILURE,
      result_reason: REASON.VP_COUNT_EXCEEDED,
    }
  }

  const failedPolicies = getFailedPolicies(session)

  // 検証成功
  if (session.status === WALTID_STATUS.SUCCESSFUL) {
    if (
      session.policy_results?.overallSuccess === true &&
      failedPolicies.length === 0 &&
      !session.failure
    ) {
      return {
        result: RESULT.SUCCESS,
        result_reason: null,
      }
    }

    // TODO:
    // SUCCESSFULの場合にpolicy_resultsが
    // 存在しないケースがあるか確認する。
    //
    // Session状態と検証結果が一致しない場合は
    // 最終状態を確定せず、ポーリングエラーとして扱う。
    throw new Error('Inconsistent verification session result.')
  }

  // 旧形式SD-JWTのvct#integrity未設定チェック
  if (isLegacyVctIntegrityOnly(session, failedPolicies)) {
    return {
      result: RESULT.SUCCESS,
      result_reason: REASON.LEGACY_VCT_INTEGRITY,
    }
  }

  // 検証失敗
  return {
    result: RESULT.FAILURE,
    result_reason: REASON.POLICY_FAILED,
  }
}

/**
 * VP管理テーブルに保存する検証結果情報を生成する
 *
 * @param {Object} session Verification Session情報
 * @returns {Object} 検証結果情報
 */
const createVerificationResultData = (session) => {
  // TODO:
  // 詳細画面の表示項目に応じて保存対象項目を精査する。
  //
  // ・重複情報の除外
  // ・不要な機密情報の除外
  // ・Type Metadata関連情報
  // ・未検証証明書情報の取り扱い
  // ・検証結果情報の保存期間

  return {
    policy_results:
      session.policy_results ?? null,

    presentation_validation_results:
      session.presentation_validation_results ?? null,

    presented_presentations:
      session.presented_presentations ?? null,

    presented_credentials:
      session.presented_credentials ?? null,

    failure:
      session.failure ?? null,
  }
}

/**
 * VP管理テーブルに保存する情報を生成する
 *
 * @param {Object} target ポーリング対象情報
 * @param {Object} session Verification Session情報
 * @returns {Object} VP保存情報
 */
const createVpData = (target, session) => {
  const vpToken = session.presented_raw_data?.vpToken ?? null

  const verifyResult = createVerificationResultData(session)

  return {
    session_id: target.sessionId,
    group_id: target.groupId,

    // 既存項目
    state: session.presented_raw_data?.state ?? null,

    // TEXT型のためJSON文字列として保存する
    vp_token: JSON.stringify(vpToken),
    verify_result: JSON.stringify(verifyResult),

    // 提示者はPresentation Request状態管理テーブルの
    // presenter_didで管理する
    user_id: null,
  }
}

/**
 * VP管理テーブルに検証結果を保存する
 *
 * @param {Object} client トランザクション用Client
 * @param {Object} data VP保存情報
 * @returns {Promise<void>}
 */
const saveVp = async (client, data) => {
  logger.debug('*** saveVp start ***')

  try {
    const sql = `
      INSERT INTO vp (
        session_id,
        group_id,
        state,
        vp_token,
        verify_result,
        user_id,
        create_date,
        update_date
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )
      ON CONFLICT (session_id)
      DO UPDATE SET
        state = EXCLUDED.state,
        vp_token = EXCLUDED.vp_token,
        verify_result = EXCLUDED.verify_result,
        update_date = CURRENT_TIMESTAMP
      WHERE vp.group_id = EXCLUDED.group_id
    `

    const values = [
      data.session_id,
      data.group_id,
      data.state,
      data.vp_token,
      data.verify_result,
      data.user_id,
    ]

    const { rowCount } = await walletDBService._query(
      client,
      sql,
      values
    )

    if (rowCount !== 1) {
      throw new Error('Failed to save VP information.')
    }
  } finally {
    logger.debug('*** saveVp end ***')
  }
}

/**
 * Presentation Request状態管理テーブルの更新情報を生成する
 *
 * @param {string} status Presentation Request状態
 * @param {string|null} result 検証結果
 * @param {string|null} resultReason 検証結果理由
 * @returns {Object} 更新情報
 */
const createFinishedUpdateData = (
  status,
  result = null,
  resultReason = null
) => {
  return {
    status,
    result,
    result_reason: resultReason,
    finished_at: new Date(),
  }
}

/**
 * 提示完了時の更新情報を生成する
 *
 * @param {Object} session Verification Session情報
 * @returns {Object} 更新情報
 */
const createPresentedUpdateData = (session) => {
  const verificationResult = determineVerificationResult(session)

  return {
    ...createFinishedUpdateData(
      STATUS.PRESENTED,
      verificationResult.result,
      verificationResult.result_reason
    ),
    waltid_status: session.status,
    error_count: 0,
  }
}

/**
 * 未提示時の更新情報を生成する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {Object} 更新情報
 */
const createUnpresentedUpdateData = (target) => {
  // TODO:
  // 提示処理中からACTIVE又はUNUSEDに戻るケース及び
  // 再提示時の状態遷移を確認する。

  if (target.status === STATUS.PRESENTING) {
    const processingSince =
      target.processingSince ?? new Date()

    if (isProcessingTimeout(processingSince)) {
      return {
        ...createFinishedUpdateData(
          STATUS.LOST,
          null,
          REASON.PROCESSING_TIMEOUT
        ),
        processing_since: processingSince,
      }
    }

    return {
      status: STATUS.PRESENTING,
      processing_since: processingSince,
    }
  }

  // TODO:
  // Verifier2のSession状態とCloud Wallet側の有効期限が
  // 一致しない場合の優先順位を確認する。
  if (isRequestExpired(target)) {
    return createFinishedUpdateData(STATUS.EXPIRED)
  }

  return {
    status: STATUS.UNPRESENTED,
    result: null,
    result_reason: null,
    processing_since: null,
    finished_at: null,
  }
}

/**
 * 提示処理中の更新情報を生成する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {Object} 更新情報
 */
const createPresentingUpdateData = (target) => {
  const processingSince =
    target.processingSince ?? new Date()

  // 提示処理タイムアウト
  if (isProcessingTimeout(processingSince)) {
    // TODO:
    // 提示処理タイムアウト時の最終状態を確認する。

    return {
      ...createFinishedUpdateData(
        STATUS.LOST,
        null,
        REASON.PROCESSING_TIMEOUT
      ),
      processing_since: processingSince,
    }
  }

  return {
    status: STATUS.PRESENTING,
    result: null,
    result_reason: null,
    processing_since: processingSince,
    finished_at: null,
  }
}

/**
 * Verification Session状態に応じた更新情報を生成する
 *
 * @param {Object} target ポーリング対象情報
 * @param {Object} session Verification Session情報
 * @returns {Object} 更新情報
 */
const createSessionUpdateData = (target, session) => {
  if (
    !session ||
    session.id !== target.sessionId ||
    typeof session.status !== 'string'
  ) {
    throw new Error('Invalid Verification Session response.')
  }

  const updateData = {
    waltid_status: session.status,
    error_count: 0,
  }

  switch (session.status) {
    // 未提示
    case WALTID_STATUS.ACTIVE:
    case WALTID_STATUS.UNUSED:
      return {
        ...updateData,
        ...createUnpresentedUpdateData(target),
      }

    // 提示処理中
    case WALTID_STATUS.IN_USE:
    case WALTID_STATUS.VALIDATING_RECEIVED_REQUEST:
    case WALTID_STATUS.PROCESSING_FLOW:
      return {
        ...updateData,
        ...createPresentingUpdateData(target),
      }

    // 提示完了
    case WALTID_STATUS.SUCCESSFUL:
    case WALTID_STATUS.FAILED:
      // TODO:
      // FAILEDかつreattemptable=trueの場合の
      // 再提示可否及び最終状態確定条件を確認する。

      return createPresentedUpdateData(session)

    // 有効期限切れ
    case WALTID_STATUS.EXPIRED:
      return {
        ...updateData,
        ...createFinishedUpdateData(STATUS.EXPIRED),
      }

    default:
      // TODO:
      // Verifier2から返却される全Session状態を確認する。
      //
      // 未定義の状態は最終状態として扱わない。

      throw new Error('Unsupported Verification Session status.')
  }
}

/**
 * Verification Sessionが存在しない場合の更新情報を生成する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {Object} 更新情報
 */
const createSessionNotFoundUpdateData = (target) => {
  // TODO:
  // walt.idの有効期限切れによるSession削除と
  // 再起動によるSession消失の判定条件を確認する。
  //
  // 現時点では、未提示かつ有効期限切れの場合はEXPIRED、
  // その他の場合はLOSTとして扱う。

  if (
    target.status === STATUS.UNPRESENTED &&
    isRequestExpired(target)
  ) {
    return {
      ...createFinishedUpdateData(STATUS.EXPIRED),
      error_count: 0,
    }
  }

  return {
    ...createFinishedUpdateData(
      STATUS.LOST,
      null,
      REASON.SESSION_NOT_FOUND
    ),
    error_count: 0,
  }
}

/**
 * ポーリングエラー時の更新情報を生成する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {Object} 更新情報
 */
const createPollingErrorUpdateData = (target) => {
  const errorCount = Math.min(
    Number(target.errorCount ?? 0) + 1,
    2147483647
  )

  // 連続エラー回数が閾値に達した場合
  if (errorCount === ERROR_THRESHOLD) {
    logger.warn(
      'Polling error threshold reached. sessionId: ',
      target.sessionId
    )
  }

  // TODO:
  // 通信エラーが継続している場合の終了条件を確認する。
  //
  // 通信エラーのみではSession消失と判定しない。
  // Verifier2復旧後に検証結果を取得できるようにする。

  return {
    error_count: errorCount,
  }
}

/**
 * Presentation Request状態管理テーブルを更新する
 *
 * @param {Object} client トランザクション用Client
 * @param {Object} target ポーリング対象情報
 * @param {Object} data 更新情報
 * @returns {Promise<boolean>} 更新結果
 */
const updatePresentationRequestStatus = async (
  client,
  target,
  data
) => {
  logger.debug('*** updatePresentationRequestStatus start ***')

  try {
    // ポーリング処理で更新可能な項目
    const allowedColumns = [
      'status',
      'waltid_status',
      'result',
      'result_reason',
      'processing_since',
      'error_count',
      'finished_at',
    ]

    const entries = Object.entries(data).filter(
      ([key, value]) =>
        allowedColumns.includes(key) &&
        value !== undefined
    )

    if (entries.length === 0) {
      throw new Error('Polling update data is empty.')
    }

    const sets = entries.map(
      ([key], index) => `"${key}" = $${index + 1}`
    )

    const values = entries.map(([, value]) => value)

    const sessionIdIndex = values.length + 1
    const groupIdIndex = values.length + 2
    const pollingTokenIndex = values.length + 3
    const statusIndex = values.length + 4

    const sql = `
      UPDATE presentation_request_status
      SET
        ${sets.join(', ')},
        polling_token = NULL,
        polling_locked_until = NULL,
        update_date = CURRENT_TIMESTAMP
      WHERE session_id = $${sessionIdIndex}
        AND group_id = $${groupIdIndex}
        AND polling_token = $${pollingTokenIndex}
        AND polling_locked_until > clock_timestamp()
        AND status IN (
          $${statusIndex},
          $${statusIndex + 1}
        )
    `

    const { rowCount } = await walletDBService._query(
      client,
      sql,
      [
        ...values,
        target.sessionId,
        target.groupId,
        target.pollingToken,
        STATUS.UNPRESENTED,
        STATUS.PRESENTING,
      ]
    )

    return rowCount === 1
  } finally {
    logger.debug('*** updatePresentationRequestStatus end ***')
  }
}

/**
 * Presentation Requestのポーリング結果を保存する
 *
 * Presentation Request状態管理テーブル及びVP管理テーブルを
 * 同一トランザクション内で更新する。
 *
 * @param {Object} target ポーリング対象情報
 * @param {Object} updateData 状態更新情報
 * @param {Object|null} vpData VP保存情報
 * @returns {Promise<boolean>} 更新結果
 */
const savePollingResult = async (
  target,
  updateData,
  vpData = null
) => {
  logger.debug('*** savePollingResult start ***')

  try {
    if (
      updateData.status === STATUS.PRESENTED &&
      !vpData
    ) {
      throw new Error('VP information is required.')
    }

    return await walletDBService.withTransaction(async (client) => {
      // Presentation Request状態管理テーブル更新
      const updated = await updatePresentationRequestStatus(
        client,
        target,
        updateData
      )

      // 他のインスタンスによって再確保された場合、
      // 又は確保期限が切れた場合は更新しない
      if (!updated) {
        logger.warn(
          'Polling target is no longer available. sessionId: ',
          target.sessionId
        )

        return false
      }

      // 提示完了時のみVP管理テーブルに保存する
      if (
        updateData.status === STATUS.PRESENTED &&
        vpData
      ) {
        await saveVp(client, vpData)
      }

      return true
    })
  } finally {
    logger.debug('*** savePollingResult end ***')
  }
}

/**
 * Presentation Request単位のポーリングを実行する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {Promise<void>}
 */
const pollingPresentationRequest = async (target) => {
  logger.debug('*** pollingPresentationRequest start ***')

  const sessionId = target.sessionId

  try {
    let session = null
    let updateData
    let vpData = null

    // Verification Session情報取得
    try {
      // TODO:
      // Verification Session情報取得時に
      // アクセストークンが必要か確認する。

      session = await getVerificationSessionInfo(sessionId)
    } catch (error) {
      const httpStatus = error.response?.status

      if (httpStatus === 404) {
        // Verification Sessionが存在しない場合
        updateData = createSessionNotFoundUpdateData(target)
      } else {
        // 通信エラー等の場合
        logger.warn('sessionId: ', sessionId)
        logger.warn('httpStatus: ', httpStatus)
        logger.warn('error.code: ', error.code)

        updateData = createPollingErrorUpdateData(target)
      }
    }

    // Verification Session情報取得成功時
    if (!updateData) {
      try {
        // Session状態及び検証結果判定
        updateData = createSessionUpdateData(
          target,
          session
        )

        // 提示完了時はVP保存情報を生成する
        if (updateData.status === STATUS.PRESENTED) {
          vpData = createVpData(
            target,
            session
          )
        }
      } catch (error) {
        // Session情報又は検証結果の判定に失敗した場合
        logger.warn(
          'Verification Session response processing failed.'
        )
        logger.warn('sessionId: ', sessionId)

        updateData = createPollingErrorUpdateData(target)
        vpData = null
      }
    }

    // ポーリング結果保存
    const updated = await savePollingResult(
      target,
      updateData,
      vpData
    )

    if (updated) {
      logger.debug('sessionId: ', sessionId)
      logger.debug('status: ', updateData.status)
      logger.debug('waltidStatus: ', updateData.waltid_status)
      logger.debug('result: ', updateData.result)
      logger.debug('resultReason: ', updateData.result_reason)
    }
  } catch (error) {
    // DB更新又はその他の処理に失敗した場合
    //
    // トランザクションをロールバックし、
    // 確保期限切れ後に再度ポーリング対象として取得する。
    logger.error('Polling processing failed.')
    logger.error('sessionId: ', sessionId)
    logger.error('error.code: ', error.code)
  } finally {
    logger.debug('*** pollingPresentationRequest end ***')
  }
}

/**
 * Presentation Requestのポーリングを実行する
 *
 * @returns {Promise<void>}
 */
const executePolling = async () => {
  logger.debug('*** executePolling start ***')

  // 同一ポーリング処理内での重複取得を防止する
  const processedSessionIds = new Set()

  let processedCount = 0

  try {
    while (
      !isPollingStopped &&
      processedCount < POLLING_BATCH_SIZE
    ) {
      // 同時処理可能件数分のみ確保する
      const limit = Math.min(
        POLLING_CONCURRENCY,
        POLLING_BATCH_SIZE - processedCount
      )

      // ポーリング対象取得
      const targets = await getPollingTargets(
        limit,
        [...processedSessionIds]
      )

      if (targets.length === 0) {
        break
      }

      // 処理対象Session IDを保持する
      targets.forEach((target) => {
        processedSessionIds.add(target.sessionId)
      })

      // Presentation Request単位で並列処理する
      const results = await Promise.allSettled(
        targets.map((target) =>
          pollingPresentationRequest(target)
        )
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          logger.error(
            'Polling target processing failed. sessionId: ',
            targets[index].sessionId
          )
        }
      })

      processedCount += targets.length
    }

    logger.debug('processedCount: ', processedCount)
  } catch (error) {
    logger.error('Polling execution failed.')
    logger.error('error.code: ', error.code)
  } finally {
    logger.debug('*** executePolling end ***')
  }
}

/**
 * 次回ポーリング処理をスケジュールする
 *
 * @param {number} delay 待機時間（ミリ秒）
 * @returns {void}
 */
const schedulePolling = (
  delay = POLLING_INTERVAL * 1000
) => {
  if (isPollingStopped) {
    return
  }

  pollingTimer = setTimeout(() => {
    pollingTimer = null

    if (isPollingStopped) {
      return
    }

    pollingPromise = executePolling()
      .catch((error) => {
        logger.error('Polling execution failed.')
        logger.error('error.code: ', error.code)
      })
      .finally(() => {
        pollingPromise = null

        // ポーリング停止要求がない場合のみ
        // 次回ポーリング処理をスケジュールする
        if (!isPollingStopped) {
          schedulePolling()
        }
      })
  }, delay)
}

/**
 * Presentation Requestのポーリングを開始する
 *
 * @returns {void}
 */
const startPolling = () => {
  logger.debug('*** startPolling start ***')

  try {
    validatePollingConfig()

    if (!POLLING_ENABLED) {
      logger.info(
        'Presentation Request polling is disabled.'
      )
      return
    }

    if (!isPollingStopped || pollingPromise !== null) {
      logger.warn(
        'Presentation Request polling is already running.'
      )
      return
    }

    isPollingStopped = false

    // 初回ポーリングを即時実行する
    schedulePolling(0)

    logger.info(
      'Presentation Request polling started.'
    )
  } finally {
    logger.debug('*** startPolling end ***')
  }
}

/**
 * Presentation Requestのポーリングを停止する
 *
 * @returns {Promise<void>}
 */
const stopPolling = async () => {
  logger.debug('*** stopPolling start ***')

  try {
    isPollingStopped = true

    // 次回ポーリング処理をキャンセルする
    if (pollingTimer !== null) {
      clearTimeout(pollingTimer)
      pollingTimer = null
    }

    // 実行中のポーリング処理完了を待機する
    if (pollingPromise !== null) {
      await pollingPromise
    }

    logger.info(
      'Presentation Request polling stopped.'
    )
  } finally {
    logger.debug('*** stopPolling end ***')
  }
}

module.exports = {
  startPolling,
  stopPolling,
}
