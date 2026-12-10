/**
 * VP情報からテンプレートの説明を取得する
 *
 * @param {string|Object|null} vpInfo VP情報
 * @returns {string|null} テンプレートの説明
 */
const getTemplateDescription = (vpInfo) => {
  if (!vpInfo) {
    return null;
  }

  // VP情報をJSONオブジェクトに変換する
  const data =
    typeof vpInfo === "string" ? JSON.parse(vpInfo) : vpInfo;

  // TODO: vp_infoに保存するJSONデータの構造について確認中
  return data?.template?.description ?? null;
};

/**
 * Presentation Request URL基本レスポンスを生成する
 *
 * @param {Object} data DB取得データ
 * @returns {Object} Presentation Request URL基本レスポンス
 */
const createPresentationRequestUrlBaseResponse = (data) => {
  const {
    id,
    groupId,
    presentationRequestUrl,
    vpDefinitionName,
    vpInfo,
    updateDate,
    createDate,
    name,
  } = data;

  return {
    id,
    groupId,
    presentationRequestUrl,
    templateName: vpDefinitionName,
    templateDescription: getTemplateDescription(vpInfo),
    updateDate,
    createDate,
    name,
    targets: [],
  };
};

/**
 * Presentation Request URL一覧レスポンスを生成する
 *
 * @param {Object[]} datas DB取得データ
 * @param {string} targetKey targetsに設定する項目名
 * @returns {Object[]} Presentation Request URL一覧レスポンス
 */
const createPresentationRequestUrlListResponse = (
  datas = [],
  targetKey,
) => {
  const tempObj = new Map();

  for (const data of datas) {
    const { id } = data;
    const targetValue = data[targetKey];

    // リクエストID単位で基本情報を生成する
    if (!tempObj.has(id)) {
      const baseInfo = createPresentationRequestUrlBaseResponse(data);

      baseInfo._targetSet = new Set();

      tempObj.set(id, baseInfo);
    }

    const obj = tempObj.get(id);

    // NULL、空文字及び重複する対象者情報を除外する
    if (
      typeof targetValue === "string" &&
      targetValue.trim() !== "" &&
      !obj._targetSet.has(targetValue)
    ) {
      obj._targetSet.add(targetValue);
      obj.targets.push(targetValue);
    }
  }

  // 内部管理用項目を削除し、一覧レスポンスを生成する
  const list = Array.from(tempObj.values()).map((item) => {
    delete item._targetSet;
    return item;
  });

  return list;
};

/**
 * Presentation Request URL詳細レスポンスを生成する
 *
 * @param {Object[]} datas DB取得データ
 * @param {string} targetKey targetsに設定する項目名
 * @returns {Object} Presentation Request URL詳細レスポンス
 */
const createPresentationRequestUrlInfoResponse = (
  datas = [],
  targetKey,
) => {
  const targetSet = new Set();
  const targets = [];
  let baseInfo = null;

  for (const data of datas) {
    const targetValue = data[targetKey];

    // 先頭データから基本情報を生成する
    if (!baseInfo) {
      baseInfo = createPresentationRequestUrlBaseResponse(data);
    }

    // NULL、空文字及び重複する対象者情報を除外する
    if (
      typeof targetValue === "string" &&
      targetValue.trim() !== "" &&
      !targetSet.has(targetValue)
    ) {
      targetSet.add(targetValue);
      targets.push(targetValue);
    }
  }

  // 該当するデータが存在しない場合、空のオブジェクトを返却する
  if (!baseInfo) {
    return {};
  }

  // 対象者情報をレスポンス情報に設定する
  baseInfo.targets = targets;

  return baseInfo;
};

/**
 * Presentation Request URL一覧取得サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL一覧取得結果
 */
const listPresentationRequestURLs = async (params) => {
  logger.debug("*** listPresentationRequestURLs start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { realmName, kcUser, groupId } = params;

  let result = {};

  try {
    const values = [groupId];

    let sql = "SELECT ";
    sql += "a.id, ";
    sql += "a.group_id, ";
    sql += "a.presentation_request_url, ";
    sql += "a.vp_definition_name, ";
    sql += "a.vp_info, ";
    sql += "a.create_date, ";
    sql += "a.update_date, ";
    sql += "b.name, ";
    sql += "c.user_id ";
    sql += "FROM presentation_request_url a ";
    sql += "INNER JOIN verifier b ON b.group_id = a.group_id ";
    sql += "INNER JOIN presentation_request_url_user c ON c.request_id = a.id ";
    sql += "WHERE a.group_id = $1 ";

    // Presentation Request URLの有効期限を確認する
    sql += "AND ( ";
    sql += "a.presentation_request_url IS NULL ";
    sql += "OR a.presentation_request_expires_at IS NULL ";
    sql +=
      "OR a.presentation_request_expires_at > (EXTRACT(EPOCH FROM NOW()) * 1000) ";
    sql += ") ";

    // 個人Realmの場合はログインIDで絞り込む
    if (realmName === keycloak.allowedRealms.individual) {
      sql += "AND c.user_id = $2 ";
      values.push(kcUser.preferred_username);
    }

    sql += "ORDER BY a.create_date DESC ";

    const { rows } = await walletDBService.walletDBPool.query(sql, values);
    const datas = rows.map(mapRow);

    // Presentation Request URL一覧レスポンスを生成する
    const list = createPresentationRequestUrlListResponse(datas, "userId");

    result = { list: list };

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** listPresentationRequestURLs end ***");
  }
};

/**
 * Presentation Request URL情報取得サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL情報取得結果
 */
const getPresentationRequestURLInfo = async (params) => {
  logger.debug("*** getPresentationRequestURLInfo start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { groupId, requestId } = params;

  let result = {};

  try {
    let sql = "SELECT ";
    sql += "a.id, ";
    sql += "a.group_id, ";
    sql += "a.presentation_request_url, ";
    sql += "a.vp_definition_name, ";
    sql += "a.vp_info, ";
    sql += "a.create_date, ";
    sql += "a.update_date, ";
    sql += "b.name, ";
    sql += "c.user_id ";
    sql += "FROM presentation_request_url a ";
    sql += "INNER JOIN verifier b ON b.group_id = a.group_id ";
    sql += "INNER JOIN presentation_request_url_user c ON c.request_id = a.id ";
    sql += "WHERE a.group_id = $1 ";
    sql += "AND a.id = $2 ";

    const values = [groupId, requestId];

    const { rows } = await walletDBService.walletDBPool.query(sql, values);
    const datas = rows.map(mapRow);

    // Presentation Request URL詳細レスポンスを生成する
    result = createPresentationRequestUrlInfoResponse(datas, "userId");

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** getPresentationRequestURLInfo end ***");
  }
};

/**
 * 組織Presentation Request URL一覧取得サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} 組織Presentation Request URL一覧取得結果
 */
const listOrgPresentationRequestURLs = async (params) => {
  logger.debug("*** listOrgPresentationRequestURLs start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { groupId, kcUser } = params;

  let result = {};

  try {
    const values = [groupId, kcUser.preferred_username];

    let sql = "SELECT ";
    sql += "a.id, ";
    sql += "a.group_id, ";
    sql += "a.presentation_request_url, ";
    sql += "a.vp_definition_name, ";
    sql += "a.vp_info, ";
    sql += "a.create_date, ";
    sql += "a.update_date, ";
    sql += "b.name, ";
    sql += "c.org_wallet_did ";
    sql += "FROM org_presentation_request_url a ";
    sql += "INNER JOIN verifier b ON b.group_id = a.group_id ";
    sql +=
      "INNER JOIN org_presentation_request_url_user c ON c.request_id = a.id ";
    sql += "WHERE a.group_id = $1 ";

    // Presentation Request URLの有効期限を確認する
    sql += "AND ( ";
    sql += "a.presentation_request_url IS NULL ";
    sql += "OR a.presentation_request_expires_at IS NULL ";
    sql +=
      "OR a.presentation_request_expires_at > (EXTRACT(EPOCH FROM NOW()) * 1000) ";
    sql += ") ";

    // 発行者のログインIDで絞り込む
    // TODO: issued_by_user_idの変更に伴う既存データの移行対応について確認中
    sql += "AND a.issued_by_user_id = $2 ";

    sql += "ORDER BY a.create_date DESC ";

    const { rows } = await walletDBService.walletDBPool.query(sql, values);
    const datas = rows.map(mapRow);

    // Presentation Request URL一覧レスポンスを生成する
    const list = createPresentationRequestUrlListResponse(datas, "orgWalletDid");

    result = { list: list };

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** listOrgPresentationRequestURLs end ***");
  }
};

/**
 * 組織Presentation Request URL情報取得サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} 組織Presentation Request URL情報取得結果
 */
const getOrgPresentationRequestURLInfo = async (params) => {
  logger.debug("*** getOrgPresentationRequestURLInfo start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { groupId, requestId } = params;

  let result = {};

  try {
    let sql = "SELECT ";
    sql += "a.id, ";
    sql += "a.group_id, ";
    sql += "a.presentation_request_url, ";
    sql += "a.vp_definition_name, ";
    sql += "a.vp_info, ";
    sql += "a.create_date, ";
    sql += "a.update_date, ";
    sql += "b.name, ";
    sql += "c.org_wallet_did ";
    sql += "FROM org_presentation_request_url a ";
    sql += "INNER JOIN verifier b ON b.group_id = a.group_id ";
    sql +=
      "INNER JOIN org_presentation_request_url_user c ON c.request_id = a.id ";
    sql += "WHERE a.group_id = $1 ";
    sql += "AND a.id = $2 ";

    const values = [groupId, requestId];

    const { rows } = await walletDBService.walletDBPool.query(sql, values);
    const datas = rows.map(mapRow);

    // Presentation Request URL詳細レスポンスを生成する
    result = createPresentationRequestUrlInfoResponse(datas, "orgWalletDid");

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** getOrgPresentationRequestURLInfo end ***");
  }
};
