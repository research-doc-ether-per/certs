/**
 * テンプレート一覧取得サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} テンプレート一覧
 */
const listTemplates = async (params) => {
  logger.debug("*** listTemplates start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { realmName, groupId, kcUser } = params;

  try {
    // ユーザ種別を確認する
    const isAdmin = realmName === keycloak.allowedRealms.admin;

    if (
      !isAdmin &&
      realmName !== keycloak.allowedRealms.individual &&
      realmName !== keycloak.allowedRealms.organization
    ) {
      const error = new Error("Invalid realm.");
      error.code = "ForbiddenRequestError";
      throw error;
    }

    // Verifier管理者の場合、所属グループを確認する
    if (isAdmin && groupId !== kcUser?.groupId) {
      const error = new Error("Invalid groupId.");
      error.code = "ForbiddenRequestError";
      throw error;
    }

    // 指定されたグループ及び共通設定のテンプレート情報を取得する
    let sql = "SELECT * ";
    sql += "FROM vp_definitions ";
    sql += "WHERE group_id IN ($1, $2) ";

    // 個人・組織ユーザの場合、公開テンプレートのみ取得する
    if (!isAdmin) {
      sql += "AND is_public = TRUE ";
    }

    // テンプレート名の昇順で取得する
    sql += "ORDER BY name ASC ";

    const { rows } = await walletDBService.walletDBPool.query(
      sql,
      [groupId, ALL_SETTING],
    );

    const datas = rows.map(mapRow);

    // レスポンス情報を整理する
    const list = datas.map((data) => {
      const {
        id,
        name,
        description,
        isPublic,
        vcPolicies,
        specificVcPolicies,
        dcql,
      } = data;

      // 共通レスポンス情報を設定する
      const template = {
        id,
        name,
        description: description ?? null,
      };

      // Verifier管理者の場合のみ、公開フラグ、
      // DCQL及び検証ルールを設定する
      if (isAdmin) {
        template.isPublic = isPublic;
        template.dcqlQuery = dcql;
        template.policies = {
          vc_policies: vcPolicies ?? {},
          specific_vc_policies: specificVcPolicies ?? {},
        };
      }

      return template;
    });

    const result = { list };

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** listTemplates end ***");
  }
};
