// verificationPolicies.json
{
  "vc_policies": [
    {
      "policy": "signature"
    },
    {
      "policy": "expiration"
    },
    {
      "policy": "not-before"
    },
    {
      "policy": "credential-status",
      "argument": {
        "discriminator": "w3c-list",
        "list": [
          {
            "value": 0,
            "purpose": "revocation",
            "type": "BitstringStatusList"
          }
        ]
      }
    }
  ],
  "specific_vc_policies": {
    "dc+sd-jwt": [
      {
        "policy": "vct-integrity"
      }
    ]
  },
  "vp_policies": {
    "jwt_vc_json": [
      "jwt_vc_json/audience-check",
      "jwt_vc_json/nonce-check",
      "jwt_vc_json/envelope_signature"
    ],
    "dc+sd-jwt": [
      "dc+sd-jwt/audience-check",
      "dc+sd-jwt/nonce-check",
      "dc+sd-jwt/kb-jwt_signature",
      "dc+sd-jwt/sd_hash-check"
    ]
  }
}



// Presentation Requestの提示フロー
const PRESENTATION_REQUEST_FLOW = {
  INDIVIDUAL: "individual",
  ORGANIZATION: "org",
};

// Presentation Requestのセッション用途
const PRESENTATION_REQUEST_PURPOSE = {
  PREVIEW: "preview",
  PRESENTATION: "presentation",
};

module.exports = {
  PRESENTATION_REQUEST_FLOW,
  PRESENTATION_REQUEST_PURPOSE,
};



// verificationPolicyService.js

const log4js = require("log4js");

const logger = log4js.getLogger("verificationPolicyService");

/**
 * Object型であるかチェックする
 *
 * @param {*} value チェック対象
 * @returns {boolean} チェック結果
 */
const isObject = (value) => {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
};

/**
 * credential-statusの引数をチェックする
 *
 * @param {Object} argument Policy引数
 * @returns {boolean} チェック結果
 */
const validateCredentialStatusArgument = (argument) => {
  if (!isObject(argument)) {
    return false;
  }

  // TODO: Verifier2がサポートするdiscriminator及び
  // credential-statusの引数仕様について確認中
  if (
    argument.discriminator !== "w3c-list" ||
    !Array.isArray(argument.list) ||
    argument.list.length === 0
  ) {
    return false;
  }

  return argument.list.every((item) => {
    return (
      isObject(item) &&
      Number.isSafeInteger(item.value) &&
      item.value >= 0 &&
      typeof item.purpose === "string" &&
      item.purpose.trim() !== "" &&
      typeof item.type === "string" &&
      item.type.trim() !== ""
    );
  });
};

// VC Policyの引数チェック定義
// TODO: Verifier2がサポートする全VC Policy名及び引数仕様について確認中
const VC_POLICY_VALIDATORS = {
  signature: (argument) => argument === undefined,
  expiration: (argument) => argument === undefined,
  "not-before": (argument) => argument === undefined,
  "credential-status": validateCredentialStatusArgument,
  "vct-integrity": (argument) => argument === undefined,
};

// VP Policyのチェック定義
// TODO: Verifier2がサポートする全VP Policy名について確認中
const SUPPORTED_VP_POLICIES = {
  jwt_vc_json: [
    "jwt_vc_json/audience-check",
    "jwt_vc_json/nonce-check",
    "jwt_vc_json/envelope_signature",
  ],
  "dc+sd-jwt": [
    "dc+sd-jwt/audience-check",
    "dc+sd-jwt/nonce-check",
    "dc+sd-jwt/kb-jwt_signature",
    "dc+sd-jwt/sd_hash-check",
  ],
};

/**
 * VC Policy一覧の妥当性をチェックする
 *
 * @param {Object[]} policies Policy一覧
 * @param {string} path 設定項目名
 */
const validateVcPolicies = (policies, path) => {
  if (!Array.isArray(policies)) {
    throw new Error(
      `Invalid policy configuration: ${path}`,
    );
  }

  for (const policy of policies) {
    // Policyのデータ構造をチェックする
    if (
      !isObject(policy) ||
      typeof policy.policy !== "string"
    ) {
      throw new Error(
        `Invalid policy configuration: ${path}`,
      );
    }

    // Policy名をチェックする
    if (
      !Object.prototype.hasOwnProperty.call(
        VC_POLICY_VALIDATORS,
        policy.policy,
      )
    ) {
      throw new Error(
        `Unsupported policy: ${path}.${policy.policy}`,
      );
    }

    // Policyの引数をチェックする
    const validator = VC_POLICY_VALIDATORS[policy.policy];

    if (!validator(policy.argument)) {
      throw new Error(
        `Invalid policy argument: ${path}.${policy.policy}`,
      );
    }
  }
};

/**
 * 標準の検証ルール設定の妥当性をチェックする
 *
 * @param {Object} config 標準の検証ルール設定
 */
const validateStandardVerificationPolicies = (config) => {
  logger.debug(
    "*** validateStandardVerificationPolicies start ***",
  );

  try {
    if (!isObject(config)) {
      throw new Error(
        "Invalid verificationPolicies configuration.",
      );
    }

    const {
      vc_policies: vcPolicies,
      specific_vc_policies: specificVcPolicies,
      vp_policies: vpPolicies,
    } = config;

    // 標準VC Policyをチェックする
    validateVcPolicies(vcPolicies, "vc_policies");

    // 標準VC個別Policyをチェックする
    if (!isObject(specificVcPolicies)) {
      throw new Error(
        "Invalid specific_vc_policies configuration.",
      );
    }

    for (const [format, policies] of Object.entries(
      specificVcPolicies,
    )) {
      // 証明書フォーマットをチェックする
      if (
        !Object.prototype.hasOwnProperty.call(
          SUPPORTED_VP_POLICIES,
          format,
        )
      ) {
        throw new Error(
          `Unsupported credential format: ${format}`,
        );
      }

      validateVcPolicies(
        policies,
        `specific_vc_policies.${format}`,
      );
    }

    // 標準VP Policyをチェックする
    if (!isObject(vpPolicies)) {
      throw new Error(
        "Invalid vp_policies configuration.",
      );
    }

    for (const [format, policies] of Object.entries(vpPolicies)) {
      // 証明書フォーマットをチェックする
      if (
        !Object.prototype.hasOwnProperty.call(
          SUPPORTED_VP_POLICIES,
          format,
        )
      ) {
        throw new Error(
          `Unsupported credential format: ${format}`,
        );
      }

      // Policy一覧のデータ構造をチェックする
      if (!Array.isArray(policies)) {
        throw new Error(
          `Invalid vp_policies configuration: ${format}`,
        );
      }

      // VP Policy名をチェックする
      for (const policy of policies) {
        if (!SUPPORTED_VP_POLICIES[format].includes(policy)) {
          throw new Error(
            `Unsupported VP policy: ${format}.${policy}`,
          );
        }
      }
    }

    logger.info(
      "Standard verification policy configuration is valid.",
    );
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug(
      "*** validateStandardVerificationPolicies end ***",
    );
  }
};

module.exports = {
  validateStandardVerificationPolicies,
};



const {
  validateStandardVerificationPolicies,
} = require("./src/services/verificationPolicyService");
const standardVerificationPolicies = require("./config/verificationPolicies.json");

// 標準の検証ルール設定の妥当性をチェックする
validateStandardVerificationPolicies(standardVerificationPolicies);


const standardVerificationPolicies = require(
  "../../../config/verificationPolicies.json"
);

/**
 * 現在日時から指定された秒数後の有効期限日時を取得する
 *
 * @param {number} expiresInSeconds 有効期間（秒）
 * @returns {Object} 有効期限情報
 */
const prepareExpirationDate = (expiresInSeconds) => {
  logger.debug("*** prepareExpirationDate start ***");

  try {
    // 有効期間の妥当性をチェックする
    if (
      !Number.isInteger(expiresInSeconds) ||
      expiresInSeconds <= 0
    ) {
      throw new Error(
        `Invalid expiresInSeconds: ${expiresInSeconds}`,
      );
    }

    // 現在日時から有効期限日時を算出する
    const expirationDate = dayjs()
      .utc()
      .add(expiresInSeconds, "second")
      .format(EXPIRATION_DATE_FORMAT);

    // 有効期限日時をUnix Time（ミリ秒）に変換する
    const expiresAt = convertToUnixMilliseconds(expirationDate);

    // 有効期限の妥当性をチェックする
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= 0) {
      throw new Error("Invalid expiration date.");
    }

    const result = {
      expirationDate,
      expiresAt,
    };

    logger.debug("result: ", result);

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** prepareExpirationDate end ***");
  }
};




/**
 * テンプレート情報を取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.templateId テンプレートID
 * @param {boolean} [params.isPublicOnly] 公開テンプレートのみ取得するか
 * @returns {Promise<Object>} テンプレート情報
 */
const getVerificationTemplate = async ({
  groupId,
  templateId,
  isPublicOnly = true,
}) => {
  logger.debug("*** getVerificationTemplate start ***");

  try {
    let sql = "SELECT * ";
    sql += "FROM vp_definitions ";
    sql += "WHERE id = $1 ";
    sql += "AND group_id IN ($2, $3) ";

    // 公開テンプレートのみ取得する場合
    if (isPublicOnly) {
      sql += "AND is_public = TRUE ";
    }

    // グループ固有のテンプレートを優先する
    sql += "ORDER BY CASE WHEN group_id = $2 THEN 0 ELSE 1 END ";
    sql += "LIMIT 1 ";

    const { rows } = await walletDBService.walletDBPool.query(
      sql,
      [
        templateId,
        groupId,
        ALL_SETTING,
      ],
    );

    // 該当するテンプレートが存在しない場合
    if (rows.length === 0) {
      const error = new Error(
        `Does not exist. templateId: ${templateId}`,
      );

      error.code = "ResourceNotFoundError";
      error.params = [templateId];

      throw error;
    }

    return mapRow(rows[0]);
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** getVerificationTemplate end ***");
  }
};


/**
 * Verification Session作成用のDCQLクエリを準備する
 *
 * @param {Object} dcql DCQL定義情報
 * @returns {Object} DCQLクエリ
 */
const prepareDcqlQuery = (dcql) => {
  // 各Credential Queryにmultipleを設定する
  return {
    ...dcql,
    credentials: dcql.credentials.map((credential) => ({
      ...credential,
      multiple: true,
    })),
  };
};

/**
 * Verification Session作成用のPolicy情報を準備する
 *
 * @param {Object} template テンプレート情報
 * @param {Object} dcqlQuery DCQLクエリ
 * @returns {Object} Policy情報
 */
const prepareVerificationPolicies = (template, dcqlQuery) => {
  logger.debug("*** prepareVerificationPolicies start ***");

  try {
    // TODO: vc_policies及びspecific_vc_policiesの内部データ構造、
    // Query IDとの対応及び統合方法について確認中
    const {
      vcPolicies = {},
      specificVcPolicies = {},
    } = template;

    // 設定ファイルから標準の検証ルールを取得する
    const {
      vc_policies: standardVcPolicies,
      specific_vc_policies: standardSpecificVcPolicies,
      vp_policies: standardVpPolicies,
    } = standardVerificationPolicies;

    // テンプレートのPolicy情報の妥当性をチェックする
    if (
      !vcPolicies ||
      typeof vcPolicies !== "object" ||
      Array.isArray(vcPolicies) ||
      !specificVcPolicies ||
      typeof specificVcPolicies !== "object" ||
      Array.isArray(specificVcPolicies)
    ) {
      throw new Error("Invalid template policy configuration.");
    }

    // Policy情報を初期化する
    const policies = {
      vc_policies: [...standardVcPolicies],
      specific_vc_policies: {},
      vp_policies: {},
    };

    // TODO: PolicyのキーとQuery IDの対応関係について確認中
    const queryIds = new Set(
      dcqlQuery.credentials.map((credential) => credential.id),
    );

    // テンプレートのPolicyに対応するQuery IDが存在するか確認する
    for (const key of [
      ...Object.keys(vcPolicies),
      ...Object.keys(specificVcPolicies),
    ]) {
      if (!queryIds.has(key)) {
        throw new Error(
          `Policy configuration does not match Query ID: ${key}`,
        );
      }
    }

    // Credential QueryごとにPolicyを設定する
    for (const credential of dcqlQuery.credentials) {
      const { id, format } = credential;

      // 証明書フォーマットに対応する標準VP Policyを設定する
      if (
        Object.prototype.hasOwnProperty.call(
          standardVpPolicies,
          format,
        )
      ) {
        policies.vp_policies[format] = [
          ...standardVpPolicies[format],
        ];
      }

      // テンプレートのVC Policy及びVC個別Policyを取得する
      const templateVcPolicies = vcPolicies[id] || [];
      const templateSpecificVcPolicies =
        specificVcPolicies[id] || [];

      if (
        !Array.isArray(templateVcPolicies) ||
        !Array.isArray(templateSpecificVcPolicies)
      ) {
        throw new Error(
          `Invalid template policy configuration: ${id}`,
        );
      }

      // テンプレートのVC Policy及びVC個別Policyを統合する
      let specificPolicies = [
        ...templateVcPolicies,
        ...templateSpecificVcPolicies,
      ];

      // 証明書フォーマットに対応する標準VC個別Policyを取得する
      const standardPolicies =
        standardSpecificVcPolicies[format] || [];

      // TODO: 同一Policy名の検証ルールが存在する場合の
      // 引数及び優先順位について確認中
      for (const standardPolicy of standardPolicies) {
        // 同一Policy名の場合は標準の検証ルールを優先する
        specificPolicies = specificPolicies.filter(
          (policy) => policy.policy !== standardPolicy.policy,
        );

        specificPolicies.push(standardPolicy);
      }

      // VC個別Policyが存在する場合のみ設定する
      if (specificPolicies.length > 0) {
        policies.specific_vc_policies[id] = specificPolicies;
      }
    }

    logger.debug(
      "policies: ",
      JSON.stringify(policies, null, 2),
    );

    return policies;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** prepareVerificationPolicies end ***");
  }
};


/**
 * Verification Session作成用リクエストデータを生成する
 *
 * @param {Object} params パラメータ
 * @param {Object} params.template テンプレート情報
 * @param {string} [params.expirationDate] 有効期限日時
 * @returns {Object} Verification Session作成用リクエストデータ
 */
const createVerificationSessionParams = ({
  template,
  expirationDate,
}) => {
  logger.debug("*** createVerificationSessionParams start ***");

  try {
    // DCQLクエリを準備する
    const dcqlQuery = prepareDcqlQuery(template.dcql);

    // Policy情報を準備する
    const policies = prepareVerificationPolicies(
      template,
      dcqlQuery,
    );

    // Verification Session作成用リクエストデータを生成する
    const result = {
      flow_type: VERIFICATION_FLOW_TYPES.CROSS_DEVICE,
      core_flow: {
        dcql_query: dcqlQuery,
        policies,
      },
    };

    // 有効期限日時が指定されている場合のみ設定する
    if (expirationDate) {
      result.core_flow.expiration_date = expirationDate;
    }

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** createVerificationSessionParams end ***");
  }
};

/**
 * 発行・登録時のVP情報を生成する
 *
 * @param {Object} template テンプレート情報
 * @param {Object} createSessionParams Verification Session作成用リクエストデータ
 * @returns {Object} VP情報
 */
const createPresentationRequestVpInfo = (
  template,
  createSessionParams,
) => {
  // TODO: vp_infoに保存するJSONデータの構造について確認中
  return {
    template: {
      id: template.id,
      name: template.name,
      description: template.description,
      expiresInSeconds: template.expiresInSeconds,
    },
    verificationSessionParams: createSessionParams,
  };
};

/**
 * 使い捨てのセッションIDが登録済みであるか確認する
 *
 * @param {string} previewSessionId 使い捨てのセッションID
 * @returns {Promise<boolean>} 登録済みの場合はtrue
 */
const checkPreviewSessionExists = async (previewSessionId) => {
  logger.debug("*** checkPreviewSessionExists start ***");

  try {
    let sql = "SELECT session_id ";
    sql += "FROM presentation_request_status ";
    sql += "WHERE preview_session_id = $1 ";
    sql += "LIMIT 1 ";

    const { rows } = await walletDBService.walletDBPool.query(
      sql,
      [previewSessionId],
    );

    return rows.length > 0;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** checkPreviewSessionExists end ***");
  }
};

/**
 * 提示リクエスト状態情報を登録する
 *
 * @param {Object} client DBクライアント
 * @param {Object} params パラメータ
 * @param {string} params.sessionId 検証セッションID
 * @param {string} params.flow 種別
 * @param {string} params.requestId リクエストID
 * @param {string} params.groupId グループID
 * @param {number} params.expiresAt 有効期限（Unixエポックミリ秒）
 * @param {string} [params.targetId] 対象者
 * @param {string} [params.previewSessionId] 使い捨てのセッションID
 * @returns {Promise<Object>} 登録結果
 */
const insertPresentationRequestStatus = async (client, params) => {
  const {
    sessionId,
    flow,
    requestId,
    groupId,
    expiresAt,
    targetId,
    previewSessionId,
  } = params;

  try {
    // 登録情報を生成する
    const insertData = {
      session_id: sessionId,
      flow,
      request_id: requestId,
      group_id: groupId,
      expires_at: expiresAt,
    };

    // 対象者が指定されている場合のみ設定する
    if (targetId !== undefined && targetId !== null) {
      insertData.target_id = targetId;
    }

    // 使い捨てのセッションIDが指定されている場合のみ設定する
    if (
      previewSessionId !== undefined &&
      previewSessionId !== null
    ) {
      insertData.preview_session_id = previewSessionId;
    }

    // 提示リクエスト状態テーブルに登録する
    return await walletDBService._insert(
      client,
      "presentation_request_status",
      insertData,
    );
  } catch (error) {
    // 使い捨てのセッションIDの一意制約に違反した場合
    if (
      error.code === "23505" &&
      error.constraint === "uq_prs_preview_session"
    ) {
      const customError = new Error(
        `Presentation is already in progress. previewSessionId: ${previewSessionId}`,
      );

      customError.code = "PresentationAlreadyInProgressError";

      throw customError;
    }

    throw error;
  }
};

const {
  checkVerifierExists,
  getVerificationTemplate,
  createVerificationSessionParams,
  createPresentationRequestVpInfo,
  insertPresentationRequestStatus,
} = require("./commonVerifierService");


/**
 * Presentation Request URL発行サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL発行結果
 */
const issuePresentationRequestURL = async (params) => {
  logger.debug("*** issuePresentationRequestURL start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { groupId, templateId, targets, kcUser } = params;

  let result = {};

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId);

    // テンプレート情報を取得する
    const template = await getVerificationTemplate({
      groupId,
      templateId,
      isPublicOnly: true,
    });

    // テンプレートの有効期間から有効期限日時を取得する
    const {
      expirationDate,
      expiresAt: presentationRequestExpiresAt,
    } = dateService.prepareExpirationDate(
      template.expiresInSeconds,
    );

    // Verification Session作成用リクエストデータを生成する
    const createSessionParams = createVerificationSessionParams({
      template,
      expirationDate,
    });

    // 発行時のVP情報を生成する
    const vpInfo = createPresentationRequestVpInfo(
      template,
      createSessionParams,
    );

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

    let requestId;

    // DBへデータ登録
    await walletDBService.withTransaction(async (client) => {
      // Presentation Request URLテーブル
      const insertResult = await walletDBService._insert(
        client,
        "presentation_request_url",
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
          // TODO: issued_by_user_idに設定する値
          // （ユーザID／ログインID）及び既存データへの影響について確認中
          issued_by_user_id: kcUser.preferred_username,
        },
      );

      logger.debug(
        "insertResult: ",
        JSON.stringify(insertResult, null, 2),
      );

      requestId = insertResult?.id;

      // Presentation Request URL対象者情報テーブル
      if (targets && Array.isArray(targets)) {
        for (const target of targets) {
          await walletDBService._insert(
            client,
            "presentation_request_url_user",
            {
              request_id: requestId,
              group_id: groupId,
              user_id: target,
            },
          );
        }
      }

      // 提示リクエスト状態テーブル
      await insertPresentationRequestStatus(client, {
        sessionId,
        flow: PRESENTATION_REQUEST_FLOW.INDIVIDUAL,
        requestId,
        groupId,
        expiresAt: presentationRequestExpiresAt,
      });
    });

    result = {
      url: requestUrl,
      requestId,
    };

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** issuePresentationRequestURL end ***");
  }
};

const {
  checkVerifierExists,
  getVerificationTemplate,
  createVerificationSessionParams,
  createPresentationRequestVpInfo,
  checkPreviewSessionExists,
  insertPresentationRequestStatus,
} = require("./commonVerifierService");

/**
 * Presentation Request URL情報登録サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL情報登録結果
 */
const registPresentationRequestInfo = async (params) => {
  logger.debug("*** registPresentationRequestInfo start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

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
      // Presentation Request URLテーブル
      const insertResult = await walletDBService._insert(
        client,
        "presentation_request_url",
        {
          id: v4(),
          group_id: groupId,
          vp_info: JSON.stringify(vpInfo),
          vp_definition_name: template.name,
          template_id: template.id,
          // TODO: issued_by_user_idに設定する値
          // （ユーザID／ログインID）及び既存データへの影響について確認中
          issued_by_user_id: kcUser.preferred_username,
        },
      );

      logger.debug(
        "insertResult: ",
        JSON.stringify(insertResult, null, 2),
      );

      requestId = insertResult?.id;

      // Presentation Request URL対象者情報テーブル
      if (targets && Array.isArray(targets)) {
        for (const target of targets) {
          await walletDBService._insert(
            client,
            "presentation_request_url_user",
            {
              request_id: requestId,
              group_id: groupId,
              user_id: target,
            },
          );
        }
      }
    });

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** registPresentationRequestInfo end ***");
  }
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

  const {
    groupId,
    id,
    userName,
    purpose,
    previewSessionId,
  } = params;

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

    const { rows } = await walletDBService.walletDBPool.query(
      sql,
      [
        groupId,
        id,
        userName,
      ],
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
          flow: PRESENTATION_REQUEST_FLOW.INDIVIDUAL,
          requestId: id,
          groupId,
          expiresAt: presentationRequestExpiresAt,
          targetId: userName,
          previewSessionId,
        });
      });
    }

    result = {
      url: requestUrl,
      requestId: id,
      sessionId,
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



既存仕様では、issued_by_user_idにユーザID（sub）を登録し、組織Presentation Request URL一覧取得時の検索条件として使用しています。
ログインID（preferred_username）に変更すると、既存データが取得できなくなりますが、データの移行対応も必要でしょうか。

vp_infoには、Verification Session作成用リクエストデータに加え、テンプレートID、名称、説明及び有効期間（秒）を保存する認識でよろしいでしょうか。
保存形式として、以下のJSON形式を想定しています。
なお、管理者による登録時はexpiration_dateを保存せず、ID指定発行時に有効期間（秒）から算出し、Verification Session作成用リクエストデータにのみ設定する想定です。
例：
{
  "template": {
    "id": "Awards-and-b4d",
    "name": "表彰＋基本4情報",
    "description": "テンプレートの説明",
    "expiresInSeconds": 300
  },
  "verificationSessionParams": {
    "flow_type": "cross_device",
    "core_flow": {
      "dcql_query": {},
      "policies": {},
      "expiration_date": "2026-12-10T04:05:00+00:00"
    }
  }
}
