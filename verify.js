/**
 * Presentation Request URL 詳細レスポンスを生成する
 *
 * @param {Object[]} datas DB取得データ
 * @param {string} targetKey targetsに設定する項目名
 * @param {string[]} additionalKeys 追加でレスポンスに含める項目名
 * @returns {Object} Presentation Request URL詳細レスポンス
 */
const createPresentationRequestUrlInfoResponse = (
  datas = [],
  targetKey,
  additionalKeys = [],
) => {
  const targetSet = new Set();
  const targets = [];
  let baseInfo = null;

  for (const data of datas) {
    const {
      id,
      groupId,
      presentationRequestUrl,
      credentialTypes,
      vpDefinitionName,
      vpDefinitionDescription,
      updateDate,
      createDate,
      name,
    } = data;

    const targetValue = data[targetKey];

    // 先頭データから基本情報を生成する
    if (!baseInfo) {
      baseInfo = {
        id,
        groupId,
        presentationRequestUrl,
        credentialTypes,
        vpDefinitionName,
        vpDefinitionDescription,
        updateDate,
        createDate,
        name,
        targets: [],
      };

      // 追加項目をレスポンス情報に設定する
      for (const key of additionalKeys) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          baseInfo[key] = data[key];
        }
      }
    }

    // 重複を除外して対象者情報を取得する
    if (targetValue && !targetSet.has(targetValue)) {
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
 * Presentation Request URL情報取得 サービス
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
    sql += "a.credential_types, ";
    sql += "a.vp_definition_name, ";
    sql += "COALESCE(d.description, e.description) AS vp_definition_description, ";
    sql += "a.create_date, ";
    sql += "a.update_date, ";
    sql += "b.name, ";
    sql += "c.user_id ";
    sql += "FROM presentation_request_url a ";
    sql += "INNER JOIN verifier b ON b.group_id = a.group_id ";
    sql += "INNER JOIN presentation_request_url_user c ON c.request_id = a.id ";

    // テンプレート名及びgroup_idが一致するVP定義を取得する
    sql += "LEFT JOIN vp_definitions d ";
    sql += "ON d.name = a.vp_definition_name ";
    sql += "AND d.group_id = a.group_id ";

    // 同一のgroup_idを持つVP定義が存在しない場合のみ、共通のVP定義を取得する
    sql += "LEFT JOIN vp_definitions e ";
    sql += "ON e.name = a.vp_definition_name ";
    sql += "AND e.group_id = 'all' ";
    sql += "AND d.id IS NULL ";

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
 * 組織Presentation Request URL情報取得 サービス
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
    sql += "a.credential_types, ";
    sql += "a.vp_definition_name, ";
    sql += "COALESCE(d.description, e.description) AS vp_definition_description, ";
    sql += "a.issued_by_user_id, ";
    sql += "a.create_date, ";
    sql += "a.update_date, ";
    sql += "b.name, ";
    sql += "c.org_wallet_did ";
    sql += "FROM org_presentation_request_url a ";
    sql += "INNER JOIN verifier b ON b.group_id = a.group_id ";
    sql += "INNER JOIN org_presentation_request_url_user c ON c.request_id = a.id ";

    // テンプレート名及びgroup_idが一致するVP定義を取得する
    sql += "LEFT JOIN vp_definitions d ";
    sql += "ON d.name = a.vp_definition_name ";
    sql += "AND d.group_id = a.group_id ";

    // 同一のgroup_idを持つVP定義が存在しない場合のみ、共通のVP定義を取得する
    sql += "LEFT JOIN vp_definitions e ";
    sql += "ON e.name = a.vp_definition_name ";
    sql += "AND e.group_id = 'all' ";
    sql += "AND d.id IS NULL ";

    sql += "WHERE a.group_id = $1 ";
    sql += "AND a.id = $2 ";

    const values = [groupId, requestId];

    const { rows } = await walletDBService.walletDBPool.query(sql, values);
    const datas = rows.map(mapRow);

    // Presentation Request URL詳細レスポンスを生成する
    result = createPresentationRequestUrlInfoResponse(datas, "orgWalletDid", [
      "issuedByUserId",
    ]);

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
