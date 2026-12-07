// Presentation Requestステータス
const PRESENTATION_REQUEST_STATUS = Object.freeze({
  UNPRESENTED: 'UNPRESENTED',
  PRESENTING: 'PRESENTING',
  PRESENTED: 'PRESENTED',
  EXPIRED: 'EXPIRED',
  LOST: 'LOST'
})

// Presentation Request検証結果
const PRESENTATION_REQUEST_RESULT = Object.freeze({
  SUCCESS: 'SUCCESS',
  FAILURE: 'FAILURE'
})

// Presentation Request検証結果理由
const PRESENTATION_REQUEST_RESULT_REASON = Object.freeze({
  VP_COUNT_EXCEEDED: 'VP_COUNT_EXCEEDED',
  LEGACY_VCT_INTEGRITY: 'LEGACY_VCT_INTEGRITY',
  POLICY_FAILED: 'POLICY_FAILED',
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  PROCESSING_TIMEOUT: 'PROCESSING_TIMEOUT'
})

// walt.id Verifier2 Sessionステータス
// TODO: Verifier2から返却される全ステータスを実機で確認する
const VERIFIER2_SESSION_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  UNUSED: 'UNUSED',
  IN_USE: 'IN_USE',
  VALIDATING_RECEIVED_REQUEST: 'VALIDATING_RECEIVED_REQUEST',
  PROCESSING_FLOW: 'PROCESSING_FLOW',
  SUCCESSFUL: 'SUCCESSFUL',
  FAILED: 'FAILED',
  EXPIRED: 'EXPIRED'
})


PRESENTATION_REQUEST_STATUS,
PRESENTATION_REQUEST_RESULT,
PRESENTATION_REQUEST_RESULT_REASON,
VERIFIER2_SESSION_STATUS



const log4js = require('log4js')

const walletDBService = require('../db/walletDBService')
const verifier2Service = require('../waltid/verifier2Service')
const dateService = require('../common/dateService')

const serverConfig = require('../../../config/server.json')

const {
  PRESENTATION_REQUEST_STATUS,
  PRESENTATION_REQUEST_RESULT,
  PRESENTATION_REQUEST_RESULT_REASON,
  VERIFIER2_SESSION_STATUS
} = require('../../constants/credentialConstants')

const logger = log4js.getLogger(
  'presentationRequestPollingService'
)

// ポーリング設定
const pollingConfig =
  serverConfig.presentationRequestPolling ?? {}

const POLLING_ENABLED = pollingConfig.enabled ?? true
const POLLING_INTERVAL = pollingConfig.interval ?? 30
const POLLING_BATCH_SIZE = pollingConfig.batchSize ?? 100
const POLLING_CONCURRENCY = pollingConfig.concurrency ?? 5
const PROCESSING_TIMEOUT =
  pollingConfig.processingTimeout ?? 600
const ERROR_THRESHOLD = pollingConfig.errorThreshold ?? 10

// ポーリング実行管理情報
let pollingTimer = null
let pollingPromise = null
let isPolling = false

/**
 * ポーリング設定値を検証する
 */
const validatePollingConfig = () => {
  const values = {
    interval: POLLING_INTERVAL,
    batchSize: POLLING_BATCH_SIZE,
    concurrency: POLLING_CONCURRENCY,
    processingTimeout: PROCESSING_TIMEOUT,
    errorThreshold: ERROR_THRESHOLD
  }

  for (const [key, value] of Object.entries(values)) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new Error(
        `Invalid presentation request polling config: ${key}`
      )
    }
  }
}

/**
 * Presentation Requestのポーリング処理を開始する
 */
const startPolling = () => {
  logger.debug('*** startPolling start ***')

  try {
    if (!POLLING_ENABLED) {
      logger.info(
        'Presentation Request polling is disabled.'
      )
      return
    }

    if (isPolling || pollingPromise) {
      return
    }

    validatePollingConfig()

    isPolling = true

    logger.info(
      'Presentation Request polling started.'
    )

    schedulePolling(0)
  } finally {
    logger.debug('*** startPolling end ***')
  }
}

/**
 * Presentation Requestのポーリング処理を停止する
 *
 * @returns {Promise<void>}
 */
const stopPolling = async () => {
  logger.debug('*** stopPolling start ***')

  try {
    isPolling = false

    // 次回ポーリング処理をキャンセルする
    if (pollingTimer !== null) {
      clearTimeout(pollingTimer)
      pollingTimer = null
    }

    // 実行中のポーリング処理の終了を待機する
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

/**
 * 次回ポーリング処理を設定する
 *
 * @param {number} delay 待機時間（ミリ秒）
 */
const schedulePolling = (
  delay = POLLING_INTERVAL * 1000
) => {
  if (!isPolling) {
    return
  }

  pollingTimer = setTimeout(() => {
    pollingTimer = null

    if (!isPolling) {
      return
    }

    pollingPromise = executePolling()
      .catch((error) => {
        logger.error(
          'Presentation Request polling failed.',
          error.message
        )
      })
      .finally(() => {
        pollingPromise = null

        if (isPolling) {
          schedulePolling()
        }
      })
  }, delay)
}

/**
 * Presentation Requestのポーリング処理を実行する
 *
 * @returns {Promise<void>}
 */
const executePolling = async () => {
  logger.debug('*** executePolling start ***')

  try {
    let processedCount = 0

    // 1回のポーリング処理における
    // 最大処理件数まで処理する
    while (
      isPolling &&
      processedCount < POLLING_BATCH_SIZE
    ) {
      // 実際に同時処理可能な件数のみ確保する
      const limit = Math.min(
        POLLING_CONCURRENCY,
        POLLING_BATCH_SIZE - processedCount
      )

      const targets =
        await walletDBService
          .getPresentationRequestPollingTargets(
            limit,
            POLLING_INTERVAL
          )

      if (targets.length === 0) {
        break
      }

      // 確保した対象は停止要求後も処理を完了させる
      const results = await Promise.allSettled(
        targets.map((target) =>
          processPollingTarget(target)
        )
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          logger.error(
            'Polling target processing failed.',
            targets[index].sessionId,
            result.reason?.message
          )
        }
      })

      processedCount += targets.length
    }

    logger.debug(
      'processedCount: ',
      processedCount
    )
  } finally {
    logger.debug('*** executePolling end ***')
  }
}

/**
 * ポーリング対象ごとの処理を実行する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {Promise<void>}
 */
const processPollingTarget = async (target) => {
  logger.debug('*** processPollingTarget start ***')

  const { sessionId } = target

  try {
    let sessionInfo

    // Verifier2からSession情報を取得する
    try {
      sessionInfo =
        await verifier2Service.getVerificationSessionInfo(
          sessionId
        )
    } catch (error) {
      await handlePollingError(target, error)
      return
    }

    // Session情報を検証する
    if (
      !sessionInfo ||
      sessionInfo.id !== sessionId ||
      typeof sessionInfo.status !== 'string'
    ) {
      await handlePollingError(
        target,
        new Error('Invalid verification session information.')
      )
      return
    }

    // Sessionステータス及び検証結果を判定する
    let updateData

    try {
      updateData = determineSessionStatus(
        target,
        sessionInfo
      )
    } catch (error) {
      await handlePollingError(target, error)
      return
    }

    // 状態管理テーブルを更新する
    await updatePollingResult(target, updateData)
  } finally {
    logger.debug('sessionId: ', sessionId)
    logger.debug('*** processPollingTarget end ***')
  }
}

/**
 * Verifier2のSessionステータスから
 * Presentation Requestの状態を判定する
 *
 * @param {Object} target ポーリング対象情報
 * @param {Object} sessionInfo Session情報
 * @returns {Object} 更新情報
 */
const determineSessionStatus = (
  target,
  sessionInfo
) => {
  const { status } = sessionInfo

  const updateData = {
    waltid_status: status,
    error_count: 0
  }

  switch (status) {
    case VERIFIER2_SESSION_STATUS.ACTIVE:
    case VERIFIER2_SESSION_STATUS.UNUSED:
      return {
        ...updateData,
        ...determineUnpresentedStatus(target)
      }

    case VERIFIER2_SESSION_STATUS.IN_USE:
    case VERIFIER2_SESSION_STATUS.VALIDATING_RECEIVED_REQUEST:
    case VERIFIER2_SESSION_STATUS.PROCESSING_FLOW:
      return {
        ...updateData,
        ...determinePresentingStatus(target)
      }

    case VERIFIER2_SESSION_STATUS.SUCCESSFUL:
    case VERIFIER2_SESSION_STATUS.FAILED:
      // TODO: FAILEDかつreattemptableがtrueの場合の
      // 再提示可否及び終了条件を確認する
      return {
        ...updateData,
        ...determinePresentedStatus(sessionInfo)
      }

    case VERIFIER2_SESSION_STATUS.EXPIRED:
      return {
        ...updateData,
        ...createFinishedStatus(
          PRESENTATION_REQUEST_STATUS.EXPIRED
        )
      }

    default:
      // TODO: Verifier2の全Sessionステータスを確認する
      throw new Error(
        `Unsupported verification session status: ${status}`
      )
  }
}

/**
 * 未提示状態を判定する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {Object} 更新情報
 */
const determineUnpresentedStatus = (target) => {
  // TODO: Verifier2のACTIVE、UNUSEDと
  // Cloud Wallet側の有効期限の優先順位を確認する
  if (isRequestExpired(target.expiresAt)) {
    return createFinishedStatus(
      PRESENTATION_REQUEST_STATUS.EXPIRED
    )
  }

  return {
    status: PRESENTATION_REQUEST_STATUS.UNPRESENTED,
    result: null,
    result_reason: null,
    processing_since: null,
    finished_at: null
  }
}

/**
 * 提示中状態を判定する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {Object} 更新情報
 */
const determinePresentingStatus = (target) => {
  // 提示処理開始日時を取得する
  const processingSince =
    target.processingSince ?? new Date()

  // 提示処理タイムアウトを判定する
  if (isProcessingTimeout(processingSince)) {
    // TODO: タイムアウト時の終了ステータスを確認する
    return createFinishedStatus(
      PRESENTATION_REQUEST_STATUS.LOST,
      PRESENTATION_REQUEST_RESULT.FAILURE,
      PRESENTATION_REQUEST_RESULT_REASON.PROCESSING_TIMEOUT
    )
  }

  return {
    status: PRESENTATION_REQUEST_STATUS.PRESENTING,
    result: null,
    result_reason: null,
    processing_since: processingSince,
    finished_at: null
  }
}

/**
 * 提示済状態を判定する
 *
 * @param {Object} sessionInfo Session情報
 * @returns {Object} 更新情報
 */
const determinePresentedStatus = (sessionInfo) => {
  const verificationResult =
    determineVerificationResult(sessionInfo)

  return createFinishedStatus(
    PRESENTATION_REQUEST_STATUS.PRESENTED,
    verificationResult.result,
    verificationResult.result_reason
  )
}

/**
 * Presentation Requestの検証結果を判定する
 *
 * @param {Object} sessionInfo Session情報
 * @returns {Object} 検証結果
 */
const determineVerificationResult = (
  sessionInfo
) => {
  // VP数の上限を確認する
  if (isVpCountExceeded(sessionInfo)) {
    return {
      result: PRESENTATION_REQUEST_RESULT.FAILURE,
      result_reason:
        PRESENTATION_REQUEST_RESULT_REASON.VP_COUNT_EXCEEDED
    }
  }

  // Verifier2の検証結果が成功の場合
  if (
    sessionInfo.status ===
      VERIFIER2_SESSION_STATUS.SUCCESSFUL &&
    sessionInfo.policy_results?.overallSuccess === true
  ) {
    return {
      result: PRESENTATION_REQUEST_RESULT.SUCCESS,
      result_reason: null
    }
  }

  // 旧形式SD-JWTの検証結果を確認する
  if (isLegacyVctIntegrity(sessionInfo)) {
    return {
      result: PRESENTATION_REQUEST_RESULT.SUCCESS,
      result_reason:
        PRESENTATION_REQUEST_RESULT_REASON.LEGACY_VCT_INTEGRITY
    }
  }

  // TODO: Policy以外の検証失敗理由について確認する
  // TODO: SUCCESSFULの場合にpolicy_resultsが
  // 存在しないケースがあるか確認する

  return {
    result: PRESENTATION_REQUEST_RESULT.FAILURE,
    result_reason:
      PRESENTATION_REQUEST_RESULT_REASON.POLICY_FAILED
  }
}

/**
 * 提示されたVP Tokenの件数を取得する
 *
 * @param {Object} sessionInfo Session情報
 * @returns {number|null} VP Token件数
 */
const getVpCount = (sessionInfo) => {
  const vpToken =
    sessionInfo.presented_raw_data?.vpToken

  if (
    !vpToken ||
    typeof vpToken !== 'object' ||
    Array.isArray(vpToken)
  ) {
    return null
  }

  const tokens = Object.values(vpToken)

  if (
    !tokens.every((value) => Array.isArray(value))
  ) {
    return null
  }

  return tokens.reduce(
    (count, value) => count + value.length,
    0
  )
}

/**
 * VP Tokenの件数が上限を超えているか判定する
 *
 * @param {Object} sessionInfo Session情報
 * @returns {boolean} 上限超過判定結果
 */
const isVpCountExceeded = (sessionInfo) => {
  const vpCount = getVpCount(sessionInfo)

  // TODO: VP数の上限値及び判定単位を確認する
  // ・Session単位
  // ・DCQL Query単位
  // ・提示者単位
  //
  // 現時点では判定条件が未確定のため、
  // VP_COUNT_EXCEEDEDの判定を行わない

  if (vpCount === null) {
    return false
  }

  return false
}

/**
 * VP Policyの検証結果一覧を取得する
 *
 * @param {Object} sessionInfo Session情報
 * @returns {Object[]} VP Policy検証結果一覧
 */
const getVpPolicyResults = (sessionInfo) => {
  const vpPolicies =
    sessionInfo.policy_results?.vp_policies ?? {}

  return Object.values(vpPolicies).flatMap(
    (policies) => Object.values(policies ?? {})
  )
}

/**
 * VC Policyの検証結果一覧を取得する
 *
 * @param {Object} sessionInfo Session情報
 * @returns {Object[]} VC Policy検証結果一覧
 */
const getVcPolicyResults = (sessionInfo) => {
  const vcPolicies =
    sessionInfo.policy_results?.vc_policies

  return Array.isArray(vcPolicies)
    ? vcPolicies
    : []
}

/**
 * Specific VC Policyの検証結果一覧を取得する
 *
 * @param {Object} sessionInfo Session情報
 * @returns {Object[]} Specific VC Policy検証結果一覧
 */
const getSpecificVcPolicyResults = (
  sessionInfo
) => {
  const specificVcPolicies =
    sessionInfo.policy_results
      ?.specific_vc_policies ?? {}

  return Object.values(specificVcPolicies)
    .flatMap((policies) =>
      Array.isArray(policies) ? policies : []
    )
}

/**
 * 旧形式SD-JWTのvct#integrity未設定による
 * 検証失敗のみであるか判定する
 *
 * @param {Object} sessionInfo Session情報
 * @returns {boolean} 判定結果
 */
const isLegacyVctIntegrity = (sessionInfo) => {
  // Verifier2の検証結果が失敗の場合のみ対象とする
  if (
    sessionInfo.status !==
      VERIFIER2_SESSION_STATUS.FAILED ||
    sessionInfo.policy_results?.overallSuccess !== false
  ) {
    return false
  }

  const vpPolicyResults =
    getVpPolicyResults(sessionInfo)

  const vcPolicyResults =
    getVcPolicyResults(sessionInfo)

  const specificVcPolicyResults =
    getSpecificVcPolicyResults(sessionInfo)

  // VP Policy及びVC Policyの検証失敗を確認する
  const failedVpPolicies = vpPolicyResults.filter(
    (policy) => policy?.success === false
  )

  const failedVcPolicies = vcPolicyResults.filter(
    (policy) => policy?.success === false
  )

  if (
    failedVpPolicies.length > 0 ||
    failedVcPolicies.length > 0
  ) {
    return false
  }

  // Specific VC Policyの検証失敗を取得する
  const failedSpecificVcPolicies =
    specificVcPolicyResults.filter(
      (policy) => policy?.success === false
    )

  if (failedSpecificVcPolicies.length === 0) {
    return false
  }

  // TODO: vct#integrityが未設定の場合の
  // 実際のResponse構造を確認する
  //
  // TODO: vct-integrity以外の検証失敗が存在しないこと、
  // 必要なPolicyがすべて実行されていること、
  // 対象証明書がSD-JWTであることを確認する
  //
  // TODO: failure.violationsとの整合性を確認する
  //
  // 未設定と値不一致を区別できるまでは
  // 検証成功として扱わない

  return false
}

/**
 * Presentation Requestの有効期限を確認する
 *
 * @param {number|string} expiresAt 有効期限
 * @returns {boolean} 有効期限切れ判定結果
 */
const isRequestExpired = (expiresAt) => {
  const timestamp = Number(expiresAt)

  if (
    expiresAt === null ||
    expiresAt === undefined ||
    expiresAt === '' ||
    !Number.isSafeInteger(timestamp) ||
    timestamp <= 0 ||
    !Number.isFinite(new Date(timestamp).getTime())
  ) {
    throw new Error(
      'Invalid Presentation Request expiration date.'
    )
  }

  return !dateService.isFutureUnixMilliseconds(
    timestamp
  )
}

/**
 * 提示処理タイムアウトを判定する
 *
 * @param {Date|string} processingSince 提示処理開始日時
 * @returns {boolean} タイムアウト判定結果
 */
const isProcessingTimeout = (processingSince) => {
  if (!processingSince) {
    return false
  }

  const timestamp = new Date(
    processingSince
  ).getTime()

  if (!Number.isFinite(timestamp)) {
    throw new Error(
      'Invalid Presentation Request processing date.'
    )
  }

  return (
    Date.now() - timestamp >=
    PROCESSING_TIMEOUT * 1000
  )
}

/**
 * 終了ステータスの更新情報を生成する
 *
 * @param {string} status ステータス
 * @param {string|null} result 検証結果
 * @param {string|null} resultReason 検証結果理由
 * @returns {Object} 更新情報
 */
const createFinishedStatus = (
  status,
  result = null,
  resultReason = null
) => {
  return {
    status,
    result,
    result_reason: resultReason,
    finished_at: new Date()
  }
}

/**
 * ポーリング処理時のエラーを処理する
 *
 * @param {Object} target ポーリング対象情報
 * @param {Error} error エラー情報
 * @returns {Promise<void>}
 */
const handlePollingError = async (
  target,
  error
) => {
  logger.debug('*** handlePollingError start ***')

  try {
    const httpStatus = error.response?.status

    // Sessionが存在しない場合
    if (httpStatus === 404) {
      const updateData =
        determineSessionNotFoundStatus(target)

      await updatePollingResult(
        target,
        updateData
      )

      return
    }

    // 通信エラー等の場合
    const errorCount =
      Number(target.errorCount ?? 0) + 1

    logger.warn(
      'Verification session polling error.',
      {
        sessionId: target.sessionId,
        httpStatus,
        errorCount,
        message: error.message
      }
    )

    if (errorCount >= ERROR_THRESHOLD) {
      logger.error(
        'Polling error threshold exceeded.',
        {
          sessionId: target.sessionId,
          errorCount
        }
      )

      // TODO: 連続エラー回数が閾値に達した場合の
      // 終了条件及びステータスを確認する
      //
      // 一時的な通信障害による誤判定を防ぐため、
      // 現時点ではポーリング対象から除外しない
    }

    await updatePollingResult(target, {
      error_count: errorCount
    })
  } finally {
    logger.debug('*** handlePollingError end ***')
  }
}

/**
 * Sessionが存在しない場合の状態を判定する
 *
 * @param {Object} target ポーリング対象情報
 * @returns {Object} 更新情報
 */
const determineSessionNotFoundStatus = (
  target
) => {
  // TODO: Session消失と有効期限切れの
  // 判定条件及び優先順位を確認する
  //
  // 現時点では未提示状態かつ有効期限切れの場合、
  // EXPIREDとして扱う

  if (
    target.status ===
      PRESENTATION_REQUEST_STATUS.UNPRESENTED &&
    isRequestExpired(target.expiresAt)
  ) {
    return {
      ...createFinishedStatus(
        PRESENTATION_REQUEST_STATUS.EXPIRED
      ),
      error_count: 0
    }
  }

  // Sessionが消失した場合
  return {
    ...createFinishedStatus(
      PRESENTATION_REQUEST_STATUS.LOST,
      PRESENTATION_REQUEST_RESULT.FAILURE,
      PRESENTATION_REQUEST_RESULT_REASON.SESSION_NOT_FOUND
    ),
    error_count: 0
  }
}

/**
 * Presentation Requestのポーリング結果を更新する
 *
 * @param {Object} target ポーリング対象情報
 * @param {Object} updateData 更新情報
 * @returns {Promise<void>}
 */
const updatePollingResult = async (
  target,
  updateData
) => {
  const updated =
    await walletDBService
      .updatePresentationRequestPollingResult(
        target.sessionId,
        target.pollingClaimedAt,
        updateData
      )

  // 他のインスタンスによって対象が更新された場合
  if (!updated) {
    logger.debug(
      'Polling result update skipped.',
      {
        sessionId: target.sessionId
      }
    )

    return
  }

  logger.debug(
    'Polling result updated.',
    {
      sessionId: target.sessionId,
      status: updateData.status,
      waltidStatus: updateData.waltid_status,
      result: updateData.result,
      resultReason: updateData.result_reason
    }
  )

  // TODO: 詳細画面で使用する検証結果の
  // 保存先及び保存項目を確認する
}

module.exports = {
  startPolling,
  stopPolling
}
