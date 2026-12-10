const log4js = require('log4js')
const { v4 } = require('uuid')
const walletDBService = require('../postgres/walletDBService')
const verifier2Service = require('../waltid/verifier2Service')
const dateService = require('../dateService')
const {
  checkVerifierExists,
  getVerificationTemplate,
  createVerificationSessionParams,
  createPresentationRequestVpInfo,
  insertPresentationRequestStatus,
} = require('./commonVerifierService')

const {
  PRESENTATION_REQUEST_FLOW,
} = require('../../constants')

const logger = log4js.getLogger('orgVerifierService')

/**
 * 組織Presentation Request URL発行サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL発行結果
 */
const issueOrgPresentationRequestURL = async (params) => {
  logger.debug('*** issueOrgPresentationRequestURL start ***')

  const { groupId, templateId, targets, kcUser } = params

  let result = {}

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId)

    // テンプレート情報を取得する
    const template = await getVerificationTemplate({
      groupId,
      templateId,
      isPublicOnly: true,
    })

    // テンプレートの有効期間から有効期限日時を取得する
    const {
      expirationDate,
      expiresAt: presentationRequestExpiresAt,
    } = dateService.prepareExpirationDate(
      template.expiresInSeconds
    )

    // Verification Session作成用リクエストデータを生成する
    const createSessionParams = createVerificationSessionParams({
      template,
      expirationDate,
    })

    // 発行時のVP情報を生成する
    const vpInfo = createPresentationRequestVpInfo(
      template,
      createSessionParams,
    )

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
      // 組織Presentation Request URLテーブル
      const insertResult = await walletDBService._insert(
        client,
        'org_presentation_request_url',
        {
          id: v4(),
          group_id: groupId,
          vp_info: JSON.stringify(vpInfo),
          presentation_request_session_id: sessionId,
          presentation_request_expires_at:
            presentationRequestExpiresAt,
          presentation_request_url: requestUrl,
          vp_definition_name: template.name,
          template_id: template.id,
          // TODO: issued_by_user_idの変更に伴う既存データの移行対応について確認中
          issued_by_user_id: kcUser.preferred_username,
        }
      )

      requestId = insertResult?.id

      if (!requestId) {
        throw new Error(
          'Failed to register Presentation Request information.'
        )
      }

      // 組織Presentation Request URL対象者情報テーブル
      if (targets && Array.isArray(targets)) {
        for (const target of targets) {
          await walletDBService._insert(
            client,
            'org_presentation_request_url_user',
            {
              request_id: requestId,
              group_id: groupId,
              org_wallet_did: target,
            }
          )
        }
      }

      // 提示リクエスト状態テーブル
      await insertPresentationRequestStatus(client, {
        sessionId,
        flow: PRESENTATION_REQUEST_FLOW.ORG,
        requestId,
        groupId,
        expiresAt: presentationRequestExpiresAt,
      })
    })

    // レスポンス情報を設定する
    result = {
      url: requestUrl,
      requestId,
    }

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** issueOrgPresentationRequestURL end ***')
  }
}

module.exports = {
  issueOrgPresentationRequestURL,
}


/**
 * 組織Presentation Request URL情報登録サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} 組織Presentation Request URL情報登録結果
 */
const registOrgPresentationRequestInfo = async (params) => {
  logger.debug("*** registOrgPresentationRequestInfo start ***");

  const { groupId, templateId, targets, kcUser } = params;

  let result = {};

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId);

    // テンプレート情報を取得する
    const template = await getVerificationTemplate({
      groupId,
      templateId,
      isPublicOnly: false,
    });

    // Verification Session作成用リクエストデータを生成する
    const createSessionParams = createVerificationSessionParams({
      template,
    });

    // 登録時のVP情報を生成する
    const vpInfo = createPresentationRequestVpInfo(
      template,
      createSessionParams,
    );

    let requestId;

    // DBへデータ登録
    await walletDBService.withTransaction(async (client) => {
      // 組織Presentation Request URLテーブル
      const insertResult = await walletDBService._insert(
        client,
        "org_presentation_request_url",
        {
          id: v4(),
          group_id: groupId,
          vp_info: JSON.stringify(vpInfo),
          vp_definition_name: template.name,
          template_id: template.id,
          // TODO: issued_by_user_idの変更に伴う既存データの移行対応について確認中
          issued_by_user_id: kcUser.preferred_username,
        },
      );

      requestId = insertResult?.id;

      if (!requestId) {
        throw new Error(
          "Failed to register Presentation Request information.",
        );
      }

      // 組織Presentation Request URL対象者情報テーブル
      if (targets && Array.isArray(targets)) {
        for (const target of targets) {
          await walletDBService._insert(
            client,
            "org_presentation_request_url_user",
            {
              request_id: requestId,
              group_id: groupId,
              org_wallet_did: target,
            },
          );
        }
      }
    });

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** registOrgPresentationRequestInfo end ***");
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

  const {
    groupId,
    id,
    walletDid,
    purpose,
    previewSessionId,
  } = params;

  let result = {};

  try {
    // セッションの用途を確認する
    if (
      ![
        PRESENTATION_REQUEST_PURPOSE.PRESENTATION,
        PRESENTATION_REQUEST_PURPOSE.PREVIEW,
      ].includes(purpose)
    ) {
      const error = new Error(
        `Invalid Presentation Request purpose: ${purpose}`,
      );

      error.code = "InvalidParamsError";
      error.params = ["purpose"];

      throw error;
    }

    // 本番セッションの場合、使い捨てのセッションIDの必須チェックを行う
    if (
      purpose === PRESENTATION_REQUEST_PURPOSE.PRESENTATION &&
      !previewSessionId
    ) {
      const error = new Error("previewSessionId is required.");

      error.code = "RequireParamsNotFoundError";
      error.params = ["previewSessionId"];

      throw error;
    }

    // Verifierが存在するか確認する
    await checkVerifierExists(groupId);

    // 組織Presentation Request URL情報を取得する
    let sql = "SELECT a.*, ";
    sql += "b.name, ";
    sql += "c.org_wallet_did ";
    sql += "FROM org_presentation_request_url a ";
    sql += "INNER JOIN verifier b ON b.group_id = a.group_id ";
    sql += "INNER JOIN org_presentation_request_url_user c ";
    sql += "ON c.request_id = a.id AND c.group_id = a.group_id ";
    sql += "WHERE a.group_id = $1 ";
    sql += "AND a.presentation_request_url IS NULL ";
    sql += "AND a.id = $2 ";
    sql += "AND c.org_wallet_did = $3 ";

    const { rows } = await walletDBService.walletDBPool.query(
      sql,
      [groupId, id, walletDid],
    );

    if (rows.length === 0) {
      const error = new Error(
        `Does not exist. groupId: ${groupId} id: ${id}`,
      );

      error.code = "InvalidParamsError";
      error.params = [id];

      throw error;
    }

    const datas = rows.map(mapRow);
    const data = datas[0];

    // 登録時のVP情報を取得する
    // TODO: vp_infoのJSONデータの構造及び
    // 既存データの移行対応について確認中
    const vpInfo = JSON.parse(data.vpInfo);

    // VP情報の妥当性をチェックする
    if (
      !vpInfo?.template ||
      !vpInfo?.verificationSessionParams?.core_flow
    ) {
      throw new Error("Invalid vp_info.");
    }

    // 本番セッションの場合、使い捨てのセッションIDの重複を確認する
    if (purpose === PRESENTATION_REQUEST_PURPOSE.PRESENTATION) {
      const exists =
        await checkPreviewSessionExists(previewSessionId);

      if (exists) {
        const error = new Error(
          `Presentation is already in progress. previewSessionId: ${previewSessionId}`,
        );

        error.code = "PresentationAlreadyInProgressError";

        throw error;
      }
    }

    // 登録時の有効期間から有効期限日時を取得する
    const {
      expirationDate,
      expiresAt: presentationRequestExpiresAt,
    } = dateService.prepareExpirationDate(
      vpInfo.template.expiresInSeconds,
    );

    // Verification Session作成用リクエストデータを生成する
    const createSessionParams = {
      ...vpInfo.verificationSessionParams,
      core_flow: {
        ...vpInfo.verificationSessionParams.core_flow,
        expiration_date: expirationDate,
      },
    };

    // Verification Sessionを作成する
    const verificationSession =
      await verifier2Service.createVerificationSession(
        createSessionParams,
      );

    // Verification Session IDを取得する
    const sessionId = verificationSession.sessionId;

    if (!sessionId) {
      throw new Error(
        "Verification Session の sessionId が取得できません。",
      );
    }

    // Presentation Request URLを取得する
    const requestUrl =
      verificationSession.bootstrapAuthorizationRequestUrl;

    if (!requestUrl) {
      throw new Error(
        "bootstrapAuthorizationRequestUrl が取得できません。",
      );
    }

    // 本番セッションの場合のみDBへデータ登録する
    if (purpose === PRESENTATION_REQUEST_PURPOSE.PRESENTATION) {
      await walletDBService.withTransaction(async (client) => {
        // 提示リクエスト状態テーブル
        await insertPresentationRequestStatus(client, {
          sessionId,
          flow: PRESENTATION_REQUEST_FLOW.ORG,
          requestId: id,
          groupId,
          expiresAt: presentationRequestExpiresAt,
          targetId: walletDid,
          previewSessionId,
        });
      });
    }

    // レスポンス情報を設定する
    result = {
      url: requestUrl,
      requestId: id,
      sessionId,
    };

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** issueOrgPresentationRequestURLById end ***");
  }
};














