// レスポンス用の提示状態
const PRESENTATION_RESPONSE_STATUS = {
  NOT_PRESENTED: "NOT_PRESENTED",
  PRESENTED: "PRESENTED",
  EXPIRED: "EXPIRED",
};

// レスポンス用の検証結果
const PRESENTATION_RESPONSE_RESULT = {
  OK: "OK",
  NG: "NG",
};

// レスポンス用の検証結果理由
const PRESENTATION_RESPONSE_RESULT_REASON = {
  VP_COUNT_EXCEEDED: "VP_COUNT_EXCEEDED",
  SESSION_NOT_FOUND: "SESSION_NOT_FOUND",
  PROCESSING_TIMEOUT: "PROCESSING_TIMEOUT",
  VP_TOKEN_MISSING: "VP_TOKEN_MISSING",
};

// レスポンス用の検証項目の判定結果
const PRESENTATION_RESPONSE_CHECK_RESULT = {
  OK: "OK",
  NG: "NG",
  UNVERIFIABLE: "UNVERIFIABLE",
  LEGACY_UNVERIFIED: "LEGACY_UNVERIFIED",
  NOT_APPLICABLE: "NOT_APPLICABLE",
};

// 提示状態の変換定義
const PRESENTATION_STATUS_MAP = {
  [PRESENTATION_REQUEST_STATUS.UNPRESENTED]:
    PRESENTATION_RESPONSE_STATUS.NOT_PRESENTED,
  [PRESENTATION_REQUEST_STATUS.PRESENTING]:
    PRESENTATION_RESPONSE_STATUS.NOT_PRESENTED,
  [PRESENTATION_REQUEST_STATUS.PRESENTED]:
    PRESENTATION_RESPONSE_STATUS.PRESENTED,
  [PRESENTATION_REQUEST_STATUS.EXPIRED]:
    PRESENTATION_RESPONSE_STATUS.EXPIRED,
  [PRESENTATION_REQUEST_STATUS.LOST]:
    PRESENTATION_RESPONSE_STATUS.EXPIRED,
};

// 検証結果の変換定義
const PRESENTATION_RESULT_MAP = {
  SUCCESS: PRESENTATION_RESPONSE_RESULT.OK,
  FAILURE: PRESENTATION_RESPONSE_RESULT.NG,
};

// 検証結果理由の変換定義
const PRESENTATION_RESULT_REASON_MAP = {
  VP_COUNT_EXCEEDED:
    PRESENTATION_RESPONSE_RESULT_REASON.VP_COUNT_EXCEEDED,
  SESSION_NOT_FOUND:
    PRESENTATION_RESPONSE_RESULT_REASON.SESSION_NOT_FOUND,
  PROCESSING_TIMEOUT:
    PRESENTATION_RESPONSE_RESULT_REASON.PROCESSING_TIMEOUT,
  VP_TOKEN_MISSING:
    PRESENTATION_RESPONSE_RESULT_REASON.VP_TOKEN_MISSING,
};

/**
 * Verifier管理者のグループIDをチェックする
 *
 * @param {string} groupId パスパラメータのグループID
 * @param {Object} kcUser 認証情報
 */
const checkVerifierAdminGroup = (groupId, kcUser) => {
  // パスパラメータのgroupIdとアクセストークンのgroupが一致するか確認する
  // TODO: アクセストークンのgroupのデータ型を確認する
  const tokenGroup = kcUser?.group;

  const isMatched =
    typeof groupId === "string" &&
    groupId.trim() !== "" &&
    typeof tokenGroup === "string" &&
    groupId === tokenGroup;

  if (!isMatched) {
    const error = new Error("Forbidden group access.");

    error.code = "ForbiddenRequestError";

    throw error;
  }
};

/**
 * 提示フローに対応するPresentation Request URLテーブル名を取得する
 *
 * @param {string} flow 提示フロー
 * @returns {string} テーブル名
 */
const getPresentationRequestTableName = (flow) => {
  switch (flow) {
    case PRESENTATION_REQUEST_FLOW.INDIVIDUAL:
      return "presentation_request_url";

    case PRESENTATION_REQUEST_FLOW.ORGANIZATION:
      return "org_presentation_request_url";

    default:
      throw new Error("Invalid Presentation Request flow.");
  }
};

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
 * VP情報を取得する
 *
 * @param {string|Object|null} vpInfo VP情報
 * @returns {Object} VP情報
 */
const parsePresentationRequestVpInfo = (vpInfo) => {
  if (!vpInfo) {
    return {};
  }

  const data =
    typeof vpInfo === "string"
      ? JSON.parse(vpInfo)
      : vpInfo;

  if (!isObject(data)) {
    throw new Error("Invalid vp_info.");
  }

  return data;
};

/**
 * VP情報からテンプレート情報を取得する
 *
 * @param {Object} vpInfo VP情報
 * @returns {Object} テンプレート情報
 */
const getPresentationRequestTemplate = (vpInfo) => {
  // TODO: 既存のvp_infoにテンプレート情報が存在しない場合の対応方針について確認中
  return {
    name: vpInfo?.template?.name ?? null,
    description: vpInfo?.template?.description ?? null,
  };
};

/**
 * レスポンスに設定可能なPolicy定義を取得する
 *
 * @param {Object|string} policy Policy定義
 * @returns {Object|string} Policy情報
 */
const createPublicPolicyDefinition = (policy) => {
  if (typeof policy === "string") {
    return policy;
  }

  if (!isObject(policy)) {
    return {};
  }

  // Policyの引数及び認証情報をそのまま返却しない
  const result = {};

  if (typeof policy.policy === "string") {
    result.policy = policy.policy;
  }

  if (typeof policy.id === "string") {
    result.id = policy.id;
  }

  return result;
};

/**
 * 発行時のVC Policy情報を生成する
 *
 * @param {Object} policy VC Policy定義
 * @returns {Object} 機密情報を除外したVC Policy定義
 */
const createIssuedVcPolicy = (policy) => {
  const result = createPublicPolicyDefinition(policy);

  if (!isObject(policy) || !isObject(result)) {
    return result;
  }

  // 仕様書で返却することが確認できている引数のみ設定する
  if (
    policy.policy === "credential-status" &&
    isObject(policy.argument) &&
    policy.argument.discriminator === "w3c-list" &&
    Array.isArray(policy.argument.list) &&
    policy.argument.list.every(
      (item) =>
        isObject(item) &&
        Number.isSafeInteger(item.value) &&
        typeof item.purpose === "string" &&
        typeof item.type === "string",
    )
  ) {
    result.argument = {
      discriminator: "w3c-list",
      list: policy.argument.list.map(
        ({ value, purpose, type }) => ({
          value,
          purpose,
          type,
        }),
      ),
    };
  } else if (
    policy.policy === "allowed-issuer" &&
    Array.isArray(policy.argument) &&
    policy.argument.every(
      (issuer) =>
        typeof issuer === "string" &&
        issuer.startsWith("did:"),
    )
  ) {
    result.argument = [...policy.argument];
  }

  // TODO: その他のPolicy引数の返却範囲は仕様確定後に追加する

  return result;
};

/**
 * 発行時の検証ルールを生成する
 *
 * @param {Object|null} policies 検証ルール
 * @returns {Object|null} 機密情報を除外した検証ルール
 */
const createIssuedContentPolicies = (policies) => {
  if (!isObject(policies)) {
    return null;
  }

  return {
    vc_policies: (policies.vc_policies ?? []).map(
      createIssuedVcPolicy,
    ),

    specific_vc_policies: Object.fromEntries(
      Object.entries(
        policies.specific_vc_policies ?? {},
      ).map(([queryId, queryPolicies]) => [
        queryId,
        queryPolicies.map(createIssuedVcPolicy),
      ]),
    ),

    vp_policies: Object.fromEntries(
      Object.entries(
        policies.vp_policies ?? {},
      ).map(([format, formatPolicies]) => [
        format,
        formatPolicies.map(createPublicPolicyDefinition),
      ]),
    ),
  };
};

/**
 * Presentation Request発行時の内容を取得する
 *
 * @param {Object} vpInfo VP情報
 * @returns {Object} Presentation Request発行時の内容
 */
const getPresentationRequestIssuedContent = (vpInfo) => {
  const coreFlow =
    vpInfo?.verificationSessionParams?.core_flow ??
    vpInfo?.core_flow;

  return {
    dcqlQuery: coreFlow?.dcql_query ?? null,
    policies: createIssuedContentPolicies(coreFlow?.policies),
  };
};

/**
 * Presentation Requestの基本レスポンスを生成する
 *
 * @param {Object} data DB取得情報
 * @returns {Object} Presentation Request基本レスポンス
 */
const createVerifiablePresentationResponse = (data) => {
  const {
    sessionId,
    requestId,
    flow,
    issuedByUserId,
    presenterDid,
    status,
    result,
    resultReason,
    expiresAt,
    createDate,
  } = data;

  // 提示状態をレスポンス用の値に変換する
  if (
    !Object.prototype.hasOwnProperty.call(
      PRESENTATION_STATUS_MAP,
      status,
    )
  ) {
    throw new Error(
      `Invalid Presentation Request status: ${status}`,
    );
  }

  const responseStatus = PRESENTATION_STATUS_MAP[status];

  // 検証結果をレスポンス用の値に変換する
  // LEGACY_VCT_INTEGRITYの場合はポーリング処理でSUCCESSが設定される
  const responseResult =
    status === PRESENTATION_REQUEST_STATUS.PRESENTED &&
    Object.prototype.hasOwnProperty.call(
      PRESENTATION_RESULT_MAP,
      result,
    )
      ? PRESENTATION_RESULT_MAP[result]
      : null;

  // 検証結果理由をレスポンス用の値に変換する
  const responseResultReason =
    Object.prototype.hasOwnProperty.call(
      PRESENTATION_RESULT_REASON_MAP,
      resultReason,
    )
      ? PRESENTATION_RESULT_REASON_MAP[resultReason]
      : null;

  // Presentation Request有効期限を数値に変換する
  const expiresAtMilliseconds = Number(expiresAt);

  if (
    expiresAt === null ||
    expiresAt === undefined ||
    !Number.isSafeInteger(expiresAtMilliseconds) ||
    expiresAtMilliseconds <= 0
  ) {
    throw new Error(
      "Invalid Presentation Request expiration date.",
    );
  }

  // Presentation Request有効期限をUnixエポック秒に変換する
  const responseExpiresAt = Math.floor(
    expiresAtMilliseconds / 1000,
  );

  // Presentation Request発行日時をUnixエポック秒に変換する
  const issuedAt =
    createDate === null || createDate === undefined
      ? null
      : dateService.convertToUtcUnix(createDate);

  if (!Number.isSafeInteger(issuedAt)) {
    throw new Error(
      "Invalid Presentation Request issued date.",
    );
  }

  return {
    sessionId,
    requestId,
    flow,

    // TODO: issued_by_user_idの変更に伴う
    // 既存データの移行対応について確認中
    issuedBy: issuedByUserId ?? null,

    presenterDid: presenterDid ?? null,
    status: responseStatus,
    unconfirmed: status === PRESENTATION_REQUEST_STATUS.LOST,
    result: responseResult,
    resultReason: responseResultReason,
    expiresAt: responseExpiresAt,
    issuedAt,
  };
};

/**
 * リクエスト一覧レスポンスを生成する
 *
 * @param {Object} data DB取得情報
 * @returns {Object} リクエスト一覧レスポンス
 */
const createVerifiablePresentationListResponse = (data) => {
  return {
    ...createVerifiablePresentationResponse(data),
    templateName: data.vpDefinitionName ?? null,
  };
};

/**
 * 指定された提示フローに対応するリクエスト一覧を取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.flow 提示フロー
 * @returns {Promise<Object[]>} リクエスト一覧
 */
const getVerifiablePresentationList = async (params) => {
  const { groupId, flow } = params;

  // 提示フローに対応する検索対象テーブルを取得する
  const tableName = getPresentationRequestTableName(flow);

  // リクエスト一覧を取得する
  const sql = `
    SELECT
      prs.session_id,
      prs.request_id,
      prs.flow,
      prs.presenter_did,
      prs.status,
      prs.result,
      prs.result_reason,
      prs.expires_at,
      prs.create_date,
      (
        EXTRACT(EPOCH FROM prs.create_date) * 1000000
      )::bigint AS sort_date,
      pru.vp_definition_name,
      pru.issued_by_user_id
    FROM ${tableName} AS pru
    INNER JOIN presentation_request_status AS prs
      ON pru.id = prs.request_id
      AND pru.group_id = prs.group_id
    WHERE
      prs.group_id = $1
      AND prs.flow = $2
  `;

  const { rows } = await walletDBService.walletDBPool.query(
    sql,
    [groupId, flow],
  );

  return rows.map(mapRow);
};

/**
 * リクエスト一覧をソートする
 *
 * @param {Object[]} datas リクエスト一覧
 * @returns {Object[]} ソート後のリクエスト一覧
 */
const sortVerifiablePresentations = (datas) => {
  return [...datas].sort((a, b) => {
    const dateA = BigInt(a.sortDate);
    const dateB = BigInt(b.sortDate);

    // Presentation Request発行日時の降順でソートする
    if (dateA > dateB) {
      return -1;
    }

    if (dateA < dateB) {
      return 1;
    }

    // Presentation Request発行日時が同一の場合は
    // Verification Session IDの昇順でソートする
    if (a.sessionId < b.sessionId) {
      return -1;
    }

    if (a.sessionId > b.sessionId) {
      return 1;
    }

    return 0;
  });
};

/**
 * リクエスト一覧取得サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} リクエスト一覧取得結果
 */
const listVerifiablePresentations = async (params) => {
  logger.debug("*** listVerifiablePresentations start ***");

  const { groupId, kcUser } = params;

  let result = {};

  try {
    // Verifier管理者のグループIDをチェックする
    // TODO: Verifier管理者専用API認証処理で共通化する場合は移動する
    checkVerifierAdminGroup(groupId, kcUser);

    // Verifierが存在するか確認する
    await checkVerifierExists(groupId);

    // 個別リクエスト一覧を取得する
    const individualDatas =
      await getVerifiablePresentationList({
        groupId,
        flow: PRESENTATION_REQUEST_FLOW.INDIVIDUAL,
      });

    // 組織リクエスト一覧を取得する
    const orgDatas =
      await getVerifiablePresentationList({
        groupId,
        flow: PRESENTATION_REQUEST_FLOW.ORGANIZATION,
      });

    // 個別リクエスト一覧と組織リクエスト一覧を結合する
    const datas = [
      ...individualDatas,
      ...orgDatas,
    ];

    // リクエスト一覧をソートする
    const sortedDatas = sortVerifiablePresentations(datas);

    // リクエスト一覧レスポンスを生成する
    const list = sortedDatas.map(
      createVerifiablePresentationListResponse,
    );

    result = { list };

    logger.debug("list count: ", result.list.length);

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** listVerifiablePresentations end ***");
  }
};

/**
 * Presentation Requestの提示フローを取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.sessionId 検証セッションID
 * @returns {Promise<string>} 提示フロー
 */
const getPresentationRequestFlow = async (params) => {
  const { groupId, sessionId } = params;

  // 提示リクエスト状態テーブルから提示フローを取得する
  const sql = `
    SELECT
      flow
    FROM presentation_request_status
    WHERE
      group_id = $1
      AND session_id = $2
  `;

  const { rows } = await walletDBService.walletDBPool.query(
    sql,
    [groupId, sessionId],
  );

  // 対象のPresentation Requestが存在しない場合
  if (rows.length === 0) {
    const error = new Error(
      "Presentation Request not found.",
    );

    error.code = "ResourceNotFoundError";

    throw error;
  }

  return rows[0].flow;
};

/**
 * VP詳細情報を取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.sessionId 検証セッションID
 * @param {string} params.flow 提示フロー
 * @returns {Promise<Object>} VP詳細情報
 */
const getVerifiablePresentationInfo = async (params) => {
  const { groupId, sessionId, flow } = params;

  // 提示フローに対応する検索対象テーブルを取得する
  const tableName = getPresentationRequestTableName(flow);

  // VP詳細情報を取得する
  const sql = `
    SELECT
      prs.session_id,
      prs.request_id,
      prs.flow,
      prs.presenter_did,
      prs.status,
      prs.result,
      prs.result_reason,
      prs.expires_at,
      prs.create_date,
      pru.vp_info,
      pru.issued_by_user_id,
      vp.verify_result
    FROM ${tableName} AS pru
    INNER JOIN presentation_request_status AS prs
      ON pru.id = prs.request_id
      AND pru.group_id = prs.group_id
    LEFT JOIN vp
      ON prs.session_id = vp.session_id
      AND prs.group_id = vp.group_id
      AND prs.status = $4
    WHERE
      prs.group_id = $1
      AND prs.session_id = $2
      AND prs.flow = $3
  `;

  const values = [
    groupId,
    sessionId,
    flow,
    PRESENTATION_REQUEST_STATUS.PRESENTED,
  ];

  const { rows } = await walletDBService.walletDBPool.query(
    sql,
    values,
  );

  // 対象のVP詳細情報が存在しない場合
  if (rows.length === 0) {
    throw new Error(
      "Presentation Request issue information not found.",
    );
  }

  return mapRow(rows[0]);
};

/**
 * VP検証結果情報を取得する
 *
 * @param {string|Object} verifyResult VP検証結果情報
 * @returns {Object} VP検証結果情報
 */
const parseVerifiablePresentationResult = (verifyResult) => {
  if (!verifyResult) {
    throw new Error(
      "VP verification result is not available.",
    );
  }

  let data;

  try {
    data =
      typeof verifyResult === "string"
        ? JSON.parse(verifyResult)
        : verifyResult;
  } catch (error) {
    throw new Error(
      "VP verification result is not available.",
    );
  }

  // VP検証結果情報がJSONオブジェクトであることを確認する
  if (!isObject(data)) {
    throw new Error(
      "VP verification result is not available.",
    );
  }

  return data;
};

/**
 * 整形前の検証結果を生成する
 *
 * @param {Object} verifyResult VP検証結果情報
 * @returns {Object} 整形前の検証結果
 */
const createVerifiablePresentationRawResult = (verifyResult) => {
  // VP管理テーブルに保存する既知の項目のみ返却する。
  // 過去データに検証ルールの引数が残っている場合も返却しない。
  const policyResults = verifyResult.policy_results ?? {};

  const createVcPolicyResult = (policy) => ({
    policy: createPublicPolicyDefinition(policy.policy),
    success: policy.success,
    query_id: policy.query_id,
    credential_index: policy.credential_index,
  });

  // TODO: エラー理由の保存形式及び返却範囲を確定後に追加する
  return {
    status: verifyResult.status,

    policy_results: {
      vp_policies: Object.fromEntries(
        Object.entries(
          policyResults.vp_policies ?? {},
        ).map(([queryId, queryPolicies]) => [
          queryId,
          Object.fromEntries(
            Object.entries(queryPolicies).map(
              ([policyId, policy]) => [
                policyId,
                {
                  policy_executed:
                    createPublicPolicyDefinition(
                      policy.policy_executed,
                    ),
                  success: policy.success,
                  execution_time: policy.execution_time,
                },
              ],
            ),
          ),
        ]),
      ),

      vc_policies: (
        policyResults.vc_policies ?? []
      ).map(createVcPolicyResult),

      specific_vc_policies: Object.fromEntries(
        Object.entries(
          policyResults.specific_vc_policies ?? {},
        ).map(([queryId, policies]) => [
          queryId,
          policies.map(createVcPolicyResult),
        ]),
      ),

      overallSuccess: policyResults.overallSuccess,
    },

    presented_presentations:
      verifyResult.presented_presentations ?? {},

    presented_credentials:
      verifyResult.presented_credentials ?? {},

    failure: verifyResult.failure
      ? {
          type: verifyResult.failure.type,
        }
      : null,
  };
};

/**
 * 要求ごとの提示及び証明書情報を生成する
 *
 * @param {Object} params パラメータ
 * @param {Object} params.dcqlQuery 提示条件
 * @param {Object} params.policies 検証ルール
 * @param {Object} params.verifyResult VP検証結果情報
 * @param {string|null} params.resultReason レスポンス用の検証結果理由
 * @param {string|null} params.internalResultReason DBの検証結果理由
 * @param {boolean} params.unconfirmed 提示確認不可フラグ
 * @returns {Promise<Object[]>} 要求ごとの提示及び証明書情報
 */
const createVerifiablePresentationQueries = async (params) => {
  const {
    dcqlQuery,
    policies,
    verifyResult,
    resultReason,
    internalResultReason,
    unconfirmed,
  } = params;

  // 検証項目の判定結果を返却するか確認する
  const includeChecks =
    !unconfirmed &&
    resultReason !==
      PRESENTATION_RESPONSE_RESULT_REASON.VP_COUNT_EXCEEDED;

  // TODO: Verifier2の検証結果のJSONデータ構造を確認する

  // TODO: DCQLクエリID単位で提示情報を生成する
  // ・queryId
  // ・name
  // ・presentations

  // TODO: 要求する証明書の名称を取得する
  // ・SD-JWTの場合はType Metadataから取得する
  // ・JWT VCの場合は自システムのIssuerのメタデータから取得する
  // ・取得できない場合はDCQLクエリIDを使用する

  // TODO: 提示されたVPをデコードし、提示情報を生成する

  // TODO: 提示された証明書ごとに以下の情報を取得する
  // ・format
  // ・issuerName
  // ・claims

  // ・issuer（発行者DID。iss、JWT VCでissがない場合はissuer）

  // TODO: Cloud Wallet APIの既存証明書取得処理を確認し、
  // JWT VC及びSD-JWTのデコード処理を共通化する

  // TODO: Cloud Wallet DBのIssuer情報から発行者名を取得する
  // ・該当するIssuer情報が存在しない場合はnullを設定する

  // TODO: 証明書の項目名をCloud Wallet APIと同様の方法で取得する
  // ・SD-JWTの場合はType Metadataを使用する
  // ・JWT VCの場合は自システムのIssuerのメタデータを使用する
  // ・項目名が取得できない場合はキー名を使用する

  // Issuerのフィールド定義は使用しない

  // TODO: includeChecksがtrueの場合のみ、
  // VP及びVCの検証項目を設定する

  // TODO: VPの検証項目を生成する
  // ・audience
  // ・replay
  // ・holderSignature

  // TODO: VCの検証項目を生成する
  // ・signature
  // ・expired
  // ・notBefore
  // ・status
  // ・typeMetadata（SD-JWTのみ）
  // ・policies

  // TODO: Verifier2の検証結果と各検証項目の
  // 判定値の対応関係について確認中
  // ・OK
  // ・NG
  // ・UNVERIFIABLE
  // ・LEGACY_UNVERIFIED
  // ・NOT_APPLICABLE

  // TODO: テンプレートで指定した検証ルールごとの
  // policiesのJSONデータ構造について確認中

  // TODO: 標準の検証ルールとテンプレートで指定した
  // 検証ルールの識別方法について確認する

  // TODO: vct#integrityが存在しない旧形式のSD-JWTの場合、
  // typeMetadataにLEGACY_UNVERIFIEDを設定する

  // TODO: 外部情報の取得に失敗した場合、
  // 該当する検証項目にUNVERIFIABLEを設定する

  // TODO: resultReasonがVP_COUNT_EXCEEDEDの場合及び
  // 提示確認不可の場合はchecksを返却しない

  // 未実装のため、不完全な検証結果を返却しない
  throw new Error(
    "Presentation query processing is not implemented.",
  );
};

/**
 * リクエスト詳細レスポンスを生成する
 *
 * @param {Object} data DB取得情報
 * @returns {Promise<Object>} リクエスト詳細レスポンス
 */
const createVerifiablePresentationInfoResponse = async (
  data,
) => {
  // 基本レスポンス情報を生成する
  const baseInfo =
    createVerifiablePresentationResponse(data);

  // VP情報を取得する
  const vpInfo = parsePresentationRequestVpInfo(
    data.vpInfo,
  );

  // 発行・登録時のテンプレート情報を取得する
  const template =
    getPresentationRequestTemplate(vpInfo);

  // 発行・登録時の提示条件及び検証ルールを取得する
  const issuedContent =
    getPresentationRequestIssuedContent(vpInfo);

  const coreFlow =
    vpInfo?.verificationSessionParams?.core_flow ??
    vpInfo?.core_flow;

  let rawResult = null;
  let queries = [];

  // 提示済みの場合のみVP検証結果情報を取得する
  if (data.status === PRESENTATION_REQUEST_STATUS.PRESENTED) {
    const verifyResult =
      parseVerifiablePresentationResult(
        data.verifyResult,
      );

    // 整形前の検証結果を生成する
    rawResult =
      createVerifiablePresentationRawResult(
        verifyResult,
      );

    // 要求ごとの提示及び証明書情報を生成する
    // TODO: queriesの生成処理を実装する
    queries = await createVerifiablePresentationQueries({
      dcqlQuery: issuedContent.dcqlQuery,
      policies: coreFlow?.policies ?? null,
      verifyResult,
      resultReason: baseInfo.resultReason,
      internalResultReason: data.resultReason,
      unconfirmed: baseInfo.unconfirmed,
    });
  }

  // リクエスト詳細レスポンスを生成する
  return {
    ...baseInfo,
    template,
    issuedContent,
    rawResult,
    queries,
  };
};

/**
 * リクエスト詳細取得サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} リクエスト詳細取得結果
 */
const getVerifiablePresentation = async (params) => {
  logger.debug("*** getVerifiablePresentation start ***");

  const { groupId, sessionId, kcUser } = params;

  let result = {};

  try {
    // Verifier管理者のグループIDをチェックする
    // TODO: Verifier管理者専用API認証処理で共通化する場合は移動する
    checkVerifierAdminGroup(groupId, kcUser);

    // Verifierが存在するか確認する
    await checkVerifierExists(groupId);

    // Presentation Requestの提示フローを取得する
    const flow = await getPresentationRequestFlow({
      groupId,
      sessionId,
    });

    // VP詳細情報を取得する
    const data = await getVerifiablePresentationInfo({
      groupId,
      sessionId,
      flow,
    });

    // リクエスト詳細レスポンスを生成する
    result =
      await createVerifiablePresentationInfoResponse(
        data,
      );

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** getVerifiablePresentation end ***");
  }
};


