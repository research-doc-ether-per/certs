/**
 * Unix Time（ミリ秒）が現在日時より後であるかをチェックする
 *
 * @param {number|string} unixMilliseconds Unix Time（ミリ秒）
 * @returns {boolean} 現在日時より後の場合はtrue
 */
const isFutureUnixMilliseconds = (unixMilliseconds) => {
  if (
    unixMilliseconds === null ||
    unixMilliseconds === undefined ||
    unixMilliseconds === ''
  ) {
    return false
  }

  const timestamp = Number(unixMilliseconds)

  // Unix Time（ミリ秒）が有効な整数であることをチェックする
  if (!Number.isSafeInteger(timestamp)) {
    return false
  }

  const targetDate = dayjs(timestamp)

  // 有効な日時かつ現在日時より後であることをチェックする
  return targetDate.isValid() && targetDate.isAfter(dayjs())
}


/**
 * Presentation Request状態管理情報を登録する
 *
 * @param {Object} client DBクライアント
 * @param {Object} params パラメータ
 * @param {string} params.sessionId 検証セッションID
 * @param {string} params.flow 種別
 * @param {string} params.requestId リクエストID
 * @param {string} params.groupId グループID
 * @param {number} params.expiresAt 検証セッションの有効期限（Unix Time・ミリ秒）
 * @returns {Object} 登録結果
 */
const insertPresentationRequestStatus = async (client, params) => {
  const {
    sessionId,
    flow,
    requestId,
    groupId,
    expiresAt,
  } = params

  // Presentation Request状態管理テーブルに登録する
  return await walletDBService._insert(
    client,
    'presentation_request_status',
    {
      session_id: sessionId,
      flow: flow,
      request_id: requestId,
      group_id: groupId,
      expires_at: expiresAt,
    }
  )
}



 // Presentation Request状態管理テーブル
      await insertPresentationRequestStatus(client, {
        sessionId,
        flow: 'individual',
        requestId,
        groupId,
        expiresAt: presentationRequestExpiresAt,
      })



/**
 * ID指定Presentation Request URL発行サービス
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL発行結果
 */
const issuePresentationRequestURLById = async (params) => {
  logger.debug('*** issuePresentationRequestURLById start ***')
  logger.debug('params: ', JSON.stringify(params, null, 2))

  const { groupId, id, userName } = params

  let result = {}

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId)

    // Presentation Request URL情報を取得する
    let sql = 'SELECT a.*, '
    sql += 'b.name, '
    sql += 'c.user_id '
    sql += 'FROM presentation_request_url a '
    sql += 'INNER JOIN verifier b ON b.group_id = a.group_id '
    sql += 'INNER JOIN presentation_request_url_user c ON c.request_id = a.id '
    sql += 'WHERE a.group_id = $1 '
    sql += 'AND a.presentation_request_url IS NULL '
    sql += 'AND a.id = $2 '
    sql += 'AND c.user_id = $3 '

    const { rows } = await walletDBService.walletDBPool.query(sql, [
      groupId,
      id,
      userName,
    ])

    if (rows.length === 0) {
      const error = new Error(
        `Does not exist. groupId: ${groupId} id: ${id}`
      )
      error.code = 'InvalidParamsError'
      error.params = [id]

      throw error
    }

    const datas = rows.map(mapRow)
    const data = datas[0]

    // Presentation Requestの有効期限を取得する
    const presentationRequestExpiresAt =
      data.presentationRequestExpiresAt

    // 有効期限日時が現在日時より後であることをチェックする
    if (
      !dateService.isFutureUnixMilliseconds(
        presentationRequestExpiresAt
      )
    ) {
      const error = new Error(
        `Invalid expirationDate. expirationDate: ${presentationRequestExpiresAt}`
      )
      error.code = 'InvalidParamsError'
      error.params = [presentationRequestExpiresAt]

      throw error
    }

    // Verification Session作成用リクエストデータを取得する
    const createSessionParams = JSON.parse(data.vpInfo)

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

    // DBへデータ登録
    await walletDBService.withTransaction(async (client) => {
      // Presentation Request状態管理テーブル
      await insertPresentationRequestStatus(client, {
        sessionId,
        flow: 'individual',
        requestId: id,
        groupId,
        expiresAt: presentationRequestExpiresAt,
      })
    })

    result = {
      url: requestUrl,
      requestId: id,
    }

    logger.debug('result: ', JSON.stringify(result, null, 2))

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** issuePresentationRequestURLById end ***')
  }
}



—————————————————

Presentation Request状態管理情報を登録する。

■登録対象テーブル
Presentation Request状態管理テーブル
（presentation_request_status）

■登録情報
session_id：Verification Session作成時に取得したsessionId
flow：individual
request_id：Presentation Request URLテーブルへの登録時に取得したID
group_id：リクエストパラメータのgroupId
expires_at：有効期限日時（Unix Time・ミリ秒）

※その他の項目はテーブルのデフォルト値を使用する。
※Presentation Request URL情報、対象者情報及び状態管理情報の登録は、同一トランザクション内で行う。



—————————————————

取得したPresentation Request URL情報の有効期限日時が現在日時より後であることをチェックする。

有効期限日時が不正、又は現在日時以前の場合、エラーとする。

■エラー情報
InvalidParamsError

—————————————————

Presentation Request状態管理情報を登録する。

■登録対象テーブル
Presentation Request状態管理テーブル
（presentation_request_status）

■登録情報
session_id：Verification Session作成時に取得したsessionId
flow：individual
request_id：リクエストパラメータのid
group_id：リクエストパラメータのgroupId
expires_at：取得したPresentation Request URL情報のpresentation_request_expires_at

※その他の項目はテーブルのデフォルト値を使用する。
※同一のリクエストIDに対して複数のVerification Sessionが作成される場合、セッションごとに新規レコードを登録する。



/**
 * ID指定組織Presentation Request URL発行サービス
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL発行結果
 */
const issueOrgPresentationRequestURLById = async (params) => {
  logger.debug('*** issueOrgPresentationRequestURLById start ***')
  logger.debug('params: ', JSON.stringify(params, null, 2))

  const { groupId, id, walletDid } = params

  let result = {}

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId)

    // 組織Presentation Request URL情報を取得する
    let sql = 'SELECT a.*, '
    sql += 'b.name, '
    sql += 'c.org_wallet_did '
    sql += 'FROM org_presentation_request_url a '
    sql += 'INNER JOIN verifier b ON b.group_id = a.group_id '
    sql += 'INNER JOIN org_presentation_request_url_user c ON c.request_id = a.id '
    sql += 'WHERE a.group_id = $1 '
    sql += 'AND a.presentation_request_url IS NULL '
    sql += 'AND a.id = $2 '
    sql += 'AND c.org_wallet_did = $3 '

    const { rows } = await walletDBService.walletDBPool.query(sql, [
      groupId,
      id,
      walletDid,
    ])

    if (rows.length === 0) {
      const error = new Error(
        `Does not exist. groupId: ${groupId} id: ${id}`
      )
      error.code = 'InvalidParamsError'
      error.params = [id]

      throw error
    }

    const datas = rows.map(mapRow)
    const data = datas[0]

    // Presentation Requestの有効期限を取得する
    const presentationRequestExpiresAt =
      data.presentationRequestExpiresAt

    // 有効期限日時が現在日時より後であることをチェックする
    if (
      !dateService.isFutureUnixMilliseconds(
        presentationRequestExpiresAt
      )
    ) {
      const error = new Error(
        `Invalid expirationDate. expirationDate: ${presentationRequestExpiresAt}`
      )
      error.code = 'InvalidParamsError'
      error.params = [presentationRequestExpiresAt]

      throw error
    }

    // Verification Session作成用リクエストデータを取得する
    const createSessionParams = JSON.parse(data.vpInfo)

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

    // DBへデータ登録
    await walletDBService.withTransaction(async (client) => {
      // Presentation Request状態管理テーブル
      await insertPresentationRequestStatus(client, {
        sessionId,
        flow: 'org',
        requestId: id,
        groupId,
        expiresAt: presentationRequestExpiresAt,
      })
    })

    result = {
      url: requestUrl,
      requestId: id,
    }

    logger.debug('result: ', JSON.stringify(result, null, 2))

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** issueOrgPresentationRequestURLById end ***')
  }
}


/**
 * ID指定組織Presentation Request URL発行サービス
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL発行結果
 */
const issueOrgPresentationRequestURLById = async (params) => {
  logger.debug('*** issueOrgPresentationRequestURLById start ***')
  logger.debug('params: ', JSON.stringify(params, null, 2))

  const { groupId, id, walletDid } = params

  let result = {}

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId)

    // 組織Presentation Request URL情報を取得する
    let sql = 'SELECT a.*, '
    sql += 'b.name, '
    sql += 'c.org_wallet_did '
    sql += 'FROM org_presentation_request_url a '
    sql += 'INNER JOIN verifier b ON b.group_id = a.group_id '
    sql += 'INNER JOIN org_presentation_request_url_user c ON c.request_id = a.id '
    sql += 'WHERE a.group_id = $1 '
    sql += 'AND a.presentation_request_url IS NULL '
    sql += 'AND a.id = $2 '
    sql += 'AND c.org_wallet_did = $3 '

    const { rows } = await walletDBService.walletDBPool.query(sql, [
      groupId,
      id,
      walletDid,
    ])

    if (rows.length === 0) {
      const error = new Error(
        `Does not exist. groupId: ${groupId} id: ${id}`
      )
      error.code = 'InvalidParamsError'
      error.params = [id]

      throw error
    }

    const datas = rows.map(mapRow)
    const data = datas[0]

    // Presentation Requestの有効期限を取得する
    const presentationRequestExpiresAt =
      data.presentationRequestExpiresAt

    // 有効期限日時が現在日時より後であることをチェックする
    if (
      !dateService.isFutureUnixMilliseconds(
        presentationRequestExpiresAt
      )
    ) {
      const error = new Error(
        `Invalid expirationDate. expirationDate: ${presentationRequestExpiresAt}`
      )
      error.code = 'InvalidParamsError'
      error.params = [presentationRequestExpiresAt]

      throw error
    }

    // Verification Session作成用リクエストデータを取得する
    const createSessionParams = JSON.parse(data.vpInfo)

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

    // DBへデータ登録
    await walletDBService.withTransaction(async (client) => {
      // Presentation Request状態管理テーブル
      await insertPresentationRequestStatus(client, {
        sessionId,
        flow: 'org',
        requestId: id,
        groupId,
        expiresAt: presentationRequestExpiresAt,
      })
    })

    result = {
      url: requestUrl,
      requestId: id,
    }

    logger.debug('result: ', JSON.stringify(result, null, 2))

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** issueOrgPresentationRequestURLById end ***')
  }
}



—————————————————

Presentation Request状態管理情報を登録する。

■登録対象テーブル
Presentation Request状態管理テーブル
（presentation_request_status）

■登録情報
session_id：Verification Session作成時に取得したsessionId
flow：org
request_id：組織Presentation Request URLテーブルへの登録時に取得したID
group_id：リクエストパラメータのgroupId
expires_at：有効期限日時（Unix Time・ミリ秒）

※その他の項目はテーブルのデフォルト値を使用する。
※組織Presentation Request URL情報、対象者情報及び状態管理情報の登録は、同一トランザクション内で行う。




—————————————————

取得した組織Presentation Request URL情報の有効期限日時が現在日時より後であることをチェックする。

有効期限日時が不正、又は現在日時以前の場合、エラーとする。

■エラー情報
InvalidParamsError

—————————————————

—————————————————

Presentation Request状態管理情報を登録する。

■登録対象テーブル
Presentation Request状態管理テーブル
（presentation_request_status）

■登録情報
session_id：Verification Session作成時に取得したsessionId
flow：org
request_id：リクエストパラメータのid
group_id：リクエストパラメータのgroupId
expires_at：取得した組織Presentation Request URL情報のpresentation_request_expires_at

※その他の項目はテーブルのデフォルト値を使用する。
※同一のリクエストIDに対して複数のVerification Sessionが作成される場合、セッションごとに新規レコードを登録する。

—————————————————




