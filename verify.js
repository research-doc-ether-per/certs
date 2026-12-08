/**
 * Verification Sessionの有効期限を取得する
 *
 * @param {string} sessionId Verification Session ID
 * @returns {Promise<number>} Verification Sessionの有効期限（Unixエポックミリ秒）
 */
const getVerificationSessionExpiresAt = async (sessionId) => {
  // Verification Session情報を取得する
  const sessionInfo =
    await verifier2Service.getVerificationSessionInfo(sessionId);

  // Verification Sessionの有効期限を取得する
  const expirationDate = sessionInfo?.expirationDate;

  if (!expirationDate) {
    throw new Error("Verification Session の expirationDate が取得できません。");
  }

  // 有効期限をUnixエポックミリ秒に変換する
  const expiresAt = convertToUnixMilliseconds(expirationDate);

  // 変換後の有効期限が有効な値であるか確認する
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= 0) {
    throw new Error("Verification Session の expirationDate が不正です。");
  }

  return expiresAt;
};

/**
 * ID指定Presentation Request URL発行サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL発行結果
 */
const issuePresentationRequestURLById = async (params) => {
  logger.debug("*** issuePresentationRequestURLById start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { groupId, id, userName } = params;

  let result = {};

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId);

    // Presentation Request URL情報を取得する
    let sql = "SELECT a.*, ";
    sql += "b.name, ";
    sql += "c.user_id ";
    sql += "FROM presentation_request_url a ";
    sql += "INNER JOIN verifier b ON b.group_id = a.group_id ";
    sql += "INNER JOIN presentation_request_url_user c ON c.request_id = a.id ";
    sql += "WHERE a.group_id = $1 ";
    sql += "AND a.presentation_request_url IS NULL ";
    sql += "AND a.id = $2 ";
    sql += "AND c.user_id = $3 ";

    const { rows } = await walletDBService.walletDBPool.query(sql, [
      groupId,
      id,
      userName,
    ]);

    if (rows.length === 0) {
      const error = new Error(`Does not exist. groupId: ${groupId} id: ${id}`);
      error.code = "InvalidParamsError";
      error.params = [id];

      throw error;
    }

    const datas = rows.map(mapRow);
    const data = datas[0];

    // Verification Session作成用リクエストデータを取得する
    const createSessionParams = JSON.parse(data.vpInfo);

    // Verification Sessionを作成する
    const verificationSession =
      await verifier2Service.createVerificationSession(createSessionParams);

    // Verification Session IDを取得する
    const sessionId = verificationSession.sessionId;

    if (!sessionId) {
      throw new Error("Verification Session の sessionId が取得できません。");
    }

    // Presentation Request URLを取得する
    const requestUrl = verificationSession.bootstrapAuthorizationRequestUrl;

    if (!requestUrl) {
      throw new Error("bootstrapAuthorizationRequestUrl が取得できません。");
    }

    // Verification Session情報から有効期限を取得する
    const presentationRequestExpiresAt =
      await getVerificationSessionExpiresAt(sessionId);

    // DBへデータ登録
    await walletDBService.withTransaction(async (client) => {
      // Presentation Request状態管理テーブル
      await insertPresentationRequestStatus(client, {
        sessionId,
        flow: "individual",
        requestId: id,
        groupId,
        expiresAt: presentationRequestExpiresAt,
      });
    });

    result = {
      url: requestUrl,
      requestId: id,
    };

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** issuePresentationRequestURLById end ***");
  }
};

/**
 * ID指定組織Presentation Request URL発行サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL発行結果
 */
const issueOrgPresentationRequestURLById = async (params) => {
  logger.debug("*** issueOrgPresentationRequestURLById start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { groupId, id, walletDid } = params;

  let result = {};

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId);

    // 組織Presentation Request URL情報を取得する
    let sql = "SELECT a.*, ";
    sql += "b.name, ";
    sql += "c.org_wallet_did ";
    sql += "FROM org_presentation_request_url a ";
    sql += "INNER JOIN verifier b ON b.group_id = a.group_id ";
    sql +=
      "INNER JOIN org_presentation_request_url_user c ON c.request_id = a.id ";
    sql += "WHERE a.group_id = $1 ";
    sql += "AND a.presentation_request_url IS NULL ";
    sql += "AND a.id = $2 ";
    sql += "AND c.org_wallet_did = $3 ";

    const { rows } = await walletDBService.walletDBPool.query(sql, [
      groupId,
      id,
      walletDid,
    ]);

    if (rows.length === 0) {
      const error = new Error(`Does not exist. groupId: ${groupId} id: ${id}`);
      error.code = "InvalidParamsError";
      error.params = [id];

      throw error;
    }

    const datas = rows.map(mapRow);
    const data = datas[0];

    // Verification Session作成用リクエストデータを取得する
    const createSessionParams = JSON.parse(data.vpInfo);

    // Verification Sessionを作成する
    const verificationSession =
      await verifier2Service.createVerificationSession(createSessionParams);

    // Verification Session IDを取得する
    const sessionId = verificationSession.sessionId;

    if (!sessionId) {
      throw new Error("Verification Session の sessionId が取得できません。");
    }

    // Presentation Request URLを取得する
    const requestUrl = verificationSession.bootstrapAuthorizationRequestUrl;

    if (!requestUrl) {
      throw new Error("bootstrapAuthorizationRequestUrl が取得できません。");
    }

    // Verification Session情報から有効期限を取得する
    const presentationRequestExpiresAt =
      await getVerificationSessionExpiresAt(sessionId);

    // DBへデータ登録
    await walletDBService.withTransaction(async (client) => {
      // Presentation Request状態管理テーブル
      await insertPresentationRequestStatus(client, {
        sessionId,
        flow: "org",
        requestId: id,
        groupId,
        expiresAt: presentationRequestExpiresAt,
      });
    });

    result = {
      url: requestUrl,
      requestId: id,
    };

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** issueOrgPresentationRequestURLById end ***");
  }
};
