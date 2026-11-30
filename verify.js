-- * Presentation Request URLテーブルのデフォルト値変更
ALTER TABLE presentation_request_url
    ALTER COLUMN state SET DEFAULT NULL,
    ALTER COLUMN type SET DEFAULT NULL,
    ALTER COLUMN format SET DEFAULT NULL;


// Verification Sessionのフロータイプ
const VERIFICATION_FLOW_TYPES = {
  CROSS_DEVICE: 'cross_device',
  SAME_DEVICE: 'same_device',
}

// 有効期限日時のフォーマット
const EXPIRATION_DATE_FORMAT = 'YYYY-MM-DDTHH:mm:ssZ'


/**
 * 有効期限日時の妥当性チェック
 * @param {string} expirationDate 有効期限日時
 * @returns {boolean} チェック結果
 */
const isValidExpirationDate = (expirationDate) => {
  if (typeof expirationDate !== 'string') {
    return false
  }

  // 日時フォーマットをチェックする
  const pattern =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-](?:0\d|1[0-4]):[0-5]\d$/

  if (!pattern.test(expirationDate)) {
    return false
  }

  // タイムゾーンの範囲をチェックする
  const timezone = expirationDate.slice(-6)

  if (
    timezone.slice(1, 3) === '14' &&
    timezone.slice(4, 6) !== '00'
  ) {
    return false
  }

  // 日時の妥当性をチェックする
  const dateTime = expirationDate.slice(0, 19)

  const dateTimeFormat = EXPIRATION_DATE_FORMAT.slice(0, -1)

  if (!dayjs.utc(dateTime, dateTimeFormat, true).isValid()) {
    return false
  }

  return dayjs(expirationDate).isValid()
}


/**
 * Verification Session作成用リクエストデータ生成
 * @param {Object} params パラメータ
 * @param {Object} params.vpDefinitions VP定義情報
 * @param {string} params.expirationDate 有効期限日時
 * @returns {Object} Verification Session作成用リクエストデータ
 */
const createVerificationSessionParams = ({
  vpDefinitions = {},
  expirationDate,
}) => {
  logger.debug('*** createVerificationSessionParams start ***')

  const { dcqlQuery, policies } = vpDefinitions

  const result = {
    flow_type: VERIFICATION_FLOW_TYPES.CROSS_DEVICE,
    core_flow: {
      dcql_query: dcqlQuery,
      policies,
      expiration_date: expirationDate,
    },
  }

  logger.debug('result: ', JSON.stringify(result, null, 2))
  logger.debug('*** createVerificationSessionParams end ***')

  return result
}


/**
 * Presentation Request URL発行サービス
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL発行結果
 */
const issuePresentationRequestURL = async (params) => {
  logger.debug('*** issuePresentationRequestURL start ***')
  logger.debug('params: ', JSON.stringify(params, null, 2))

  const {
    groupId,
    credentialTypes,
    vpDefinitions,
    expirationDate,
    targets,
  } = params

  let result = {}

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId)

    let presentationRequestExpiresAt = null

    // 有効期限日時が指定されている場合
    if (expirationDate !== undefined && expirationDate !== null) {
      // 有効期限日時の妥当性をチェックする
      if (!isValidExpirationDate(expirationDate)) {
        const error = new Error('Invalid expirationDate.')
        error.code = 'InvalidParamsError'
        throw error
      }

      const expiration = dayjs(expirationDate)

      // 有効期限日時が現在日時より後であることをチェックする
      if (!expiration.isAfter(dayjs())) {
        const error = new Error('Invalid expirationDate.')
        error.code = 'InvalidParamsError'
        throw error
      }

      // 有効期限日時をUnix Time（ミリ秒）に変換する
      presentationRequestExpiresAt = expiration.valueOf()
    }

    // Presentation Request用のリクエストデータを生成する
    const createSessionParams = createVerificationSessionParams({
      vpDefinitions,
      expirationDate,
    })

    // Verification Sessionを作成する
    const verificationSession =
      await verifier2Service.createVerificationSession(
        createSessionParams
      )

    // Verification Session IDを取得する
    const sessionId = verificationSession.sessionId

    if (!sessionId) {
      throw new Error(
        'Verification Session の sessionId が取得できません。'
      )
    }

    // Presentation Request URLを取得する
    const requestUrl =
      verificationSession.bootstrapAuthorizationRequestUrl

    if (!requestUrl) {
      throw new Error(
        'bootstrapAuthorizationRequestUrl が取得できません。'
      )
    }

    let requestId

    // DBへデータ登録
    await walletDBService.withTransaction(async (client) => {
      // Presentation Request URLテーブル
      const insertResult = await walletDBService._insert(
        client,
        'presentation_request_url',
        {
          id: v4(),
          group_id: groupId,
          presentation_request_session_id: sessionId,
          presentation_request_expires_at:
            presentationRequestExpiresAt,
          presentation_request_url: requestUrl,
          vp_info: JSON.stringify(verificationSession),
          credential_types: JSON.stringify(credentialTypes),
        }
      )

      logger.debug(
        'insertResult: ',
        JSON.stringify(insertResult, null, 2)
      )

      requestId = insertResult?.id

      // Presentation Request URL対象者情報テーブル
      if (targets && Array.isArray(targets)) {
        for (const target of targets) {
          await walletDBService._insert(
            client,
            'presentation_request_url_user',
            {
              request_id: requestId,
              group_id: groupId,
              user_id: target,
            }
          )
        }
      }
    })

    result = {
      url: requestUrl,
      requestId: requestId,
    }

    logger.debug('result: ', JSON.stringify(result, null, 2))

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** issuePresentationRequestURL end ***')
  }
}

module.exports = {
  issuePresentationRequestURL,
}
