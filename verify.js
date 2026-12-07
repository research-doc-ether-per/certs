/**
 * JSON形式の情報を取得する
 *
 * @param {string|Object|Array|null} data JSON情報
 * @returns {Object|Array|null} JSON情報
 */
const parsePresentationJson = (data) => {
  if (data === null || data === undefined) {
    return null;
  }

  return typeof data === "string" ? JSON.parse(data) : data;
};

/**
 * Presentation Requestの提示フローを取得する
 *
 * @param {string} groupId グループID
 * @param {string} sessionId Verification Session ID
 * @returns {Promise<string>} 提示フロー
 */
const getPresentationRequestFlow = async (groupId, sessionId) => {
  const sql = `
    SELECT
      flow
    FROM presentation_request_status
    WHERE
      group_id = $1
      AND session_id = $2
  `;

  const { rows } = await walletDBService.query(sql, [
    groupId,
    sessionId,
  ]);

  // 対象のPresentation Requestが存在するか確認する
  if (rows.length === 0) {
    const error = new Error("Presentation Request not found.");
    error.code = "ResourceNotFoundError";
    throw error;
  }

  return rows[0].flow;
};

/**
 * 指定された提示フローに対応するVP詳細情報を取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.sessionId Verification Session ID
 * @param {string} params.flow 提示フロー
 * @returns {Promise<Object>} VP詳細情報
 */
const getVerifiablePresentationInfo = async (params) => {
  const { groupId, sessionId, flow } = params;

  let tableName;

  // 提示フローに応じて検索対象テーブルを設定する
  switch (flow) {
    case "individual":
      tableName = "presentation_request_url";
      break;

    case "org":
      tableName = "org_presentation_request_url";
      break;

    default:
      throw new Error("Invalid Presentation Request flow.");
  }

  // VP詳細情報を取得する
  // テンプレート名が一致するVP定義のうち、同一のgroup_idを持つVP定義を優先して取得する。
  // 同一のgroup_idを持つVP定義が存在しない場合のみ、group_idが「all」のVP定義を取得する。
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
      pru.vp_definition_name,
      pru.vp_info,
      pru.credential_types,
      COALESCE(
        vpd.description,
        common_vpd.description
      ) AS description,
      vp.verify_result
    FROM ${tableName} AS pru
    INNER JOIN presentation_request_status AS prs
      ON pru.id = prs.request_id
      AND pru.group_id = prs.group_id
    LEFT JOIN vp_definitions AS vpd
      ON pru.vp_definition_name = vpd.name
      AND pru.group_id = vpd.group_id
    LEFT JOIN vp_definitions AS common_vpd
      ON pru.vp_definition_name = common_vpd.name
      AND common_vpd.group_id = 'all'
      AND vpd.id IS NULL
    LEFT JOIN vp
      ON prs.session_id = vp.session_id
      AND prs.group_id = vp.group_id
      AND prs.status = $4
    WHERE
      prs.group_id = $1
      AND prs.session_id = $2
      AND prs.flow = $3
  `;

  const { rows } = await walletDBService.query(sql, [
    groupId,
    sessionId,
    flow,
    PRESENTATION_REQUEST_STATUS.PRESENTED,
  ]);

  // VP詳細情報が存在するか確認する
  if (rows.length === 0) {
    throw new Error("Presentation Request issue information not found.");
  }

  return rows[0];
};

/**
 * VP詳細レスポンス情報を生成する
 *
 * @param {Object} data DB取得情報
 * @returns {Object} VP詳細レスポンス情報
 */
const createVerifiablePresentationDetailResponse = (data) => {
  // Presentation Request発行時の情報をJSON形式に変換する
  const vpInfo = parsePresentationJson(data.vpInfo) ?? {};

  // Presentation Request発行時の提示条件及び検証ルールを取得する
  const {
    dcql_query: dcql = null,
    policies = null,
  } = vpInfo.core_flow ?? {};

  // VP詳細レスポンス情報を生成する
  const result = {
    ...createVerifiablePresentationResponse(data),
    description: data.description ?? null,
    credentialTypes:
      parsePresentationJson(data.credentialTypes) ?? [],
    dcql,
    policies,
  };

  // Presentation Request状態が提示済みの場合のみVP検証結果情報を設定する
  if (data.status === PRESENTATION_REQUEST_STATUS.PRESENTED) {
    // VP検証結果情報をJSON形式に変換する
    const verifyResult = parsePresentationJson(data.verifyResult);

    // VP検証結果情報が有効であるか確認する
    if (
      !verifyResult ||
      typeof verifyResult !== "object" ||
      Array.isArray(verifyResult)
    ) {
      throw new Error("VP verification result is not available.");
    }

    result.verifyResult = verifyResult;
  }

  return result;
};

/**
 * VP詳細情報を取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.state Verification Session ID（既存APIのパスパラメータ名を維持するため、パラメータ名はstateとする）
 * @returns {Promise<Object>} VP詳細情報
 */
const getVerifiablePresentation = async (params) => {
  logger.debug("*** getVerifiablePresentation start ***");

  const { groupId, state } = params;

  let result = {};

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId);

    // 既存APIのパスパラメータ名を維持するため、stateをVerification Session IDとして扱う
    const sessionId = state;

    // Presentation Requestの提示フローを取得する
    const flow = await getPresentationRequestFlow(
      groupId,
      sessionId,
    );

    // VP詳細情報を取得する
    const data = await getVerifiablePresentationInfo({
      groupId,
      sessionId,
      flow,
    });

    // VP詳細レスポンス情報を生成する
    result = createVerifiablePresentationDetailResponse(data);

    logger.debug("sessionId: ", sessionId);
    logger.debug("status: ", result.status);

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** getVerifiablePresentation end ***");
  }
};



指定されたVerification Session IDに対応するVP詳細情報を取得する。

既存APIのパスパラメータ名を維持するため、パスパラメータ名は「state」のままとするが、指定する値はVerification Session IDとする。

—————————————————

Verifierが存在するか確認する。

■検索対象テーブル
・verifier：Verifier情報テーブル

■検索条件
・group_id：リクエストパラメータのgroupId

対象のVerifierが存在しない場合は、Verifier未存在エラーを返却する。

—————————————————

リクエストパラメータのstateをVerification Session ID（sessionId）として取得する。

—————————————————

Presentation Request状態管理テーブルから対象のPresentation Requestの提示フローを取得する。

■検索対象テーブル
・presentation_request_status：Presentation Request状態管理テーブル

■検索条件
・group_id：リクエストパラメータのgroupId
・session_id：リクエストパラメータのstateから取得したVerification Session ID

■取得情報
・flow：提示フロー

対象のPresentation Requestが存在しない場合は、エラーを返却する。

■エラー情報
・エラーコード：ResourceNotFoundError
・エラーメッセージ：Presentation Request not found.

—————————————————

取得した提示フローに応じて、検索対象となるPresentation Request URLテーブルを決定する。

■検索対象テーブル
・individual：presentation_request_url（Presentation Request URLテーブル）
・org：org_presentation_request_url（組織Presentation Request URLテーブル）

提示フローが「individual」または「org」以外の場合は、システムエラーを返却する。

■エラー情報
・エラーメッセージ：Invalid Presentation Request flow.

—————————————————

提示フローに応じたPresentation Request URLテーブル及び関連テーブルからVP詳細情報を取得する。

■検索対象テーブル
・presentation_request_urlまたはorg_presentation_request_url：提示フローに対応するPresentation Request URLテーブル
・presentation_request_status：Presentation Request状態管理テーブル
・vp_definitions：VP定義管理テーブル（同一グループのVP定義）
・vp_definitions：VP定義管理テーブル（共通のVP定義）
・vp：VP管理テーブル

■結合条件（内部結合：Presentation Request状態管理テーブル）
・Presentation Request URLテーブル.id = presentation_request_status.request_id
・Presentation Request URLテーブル.group_id = presentation_request_status.group_id

■結合条件（左外部結合：同一グループのVP定義）
・Presentation Request URLテーブル.vp_definition_name = vp_definitions.name
・Presentation Request URLテーブル.group_id = vp_definitions.group_id

■結合条件（左外部結合：共通のVP定義）
・Presentation Request URLテーブル.vp_definition_name = vp_definitions.name
・vp_definitions.group_id = 「all」
・同一グループのVP定義が存在しないこと（同一グループのVP定義のidがNULLであること）

■結合条件（左外部結合：VP管理テーブル）
・presentation_request_status.session_id = vp.session_id
・presentation_request_status.group_id = vp.group_id
・presentation_request_status.status = 「PRESENTED」

■検索条件
・presentation_request_status.group_id：リクエストパラメータのgroupId
・presentation_request_status.session_id：リクエストパラメータのstateから取得したVerification Session ID
・presentation_request_status.flow：取得した提示フロー

■取得情報
・presentation_request_status.session_id：Verification Session ID
・presentation_request_status.request_id：Presentation Request ID
・presentation_request_status.flow：提示フロー
・presentation_request_status.presenter_did：提示者DID
・presentation_request_status.status：Presentation Request状態
・presentation_request_status.result：検証結果
・presentation_request_status.result_reason：検証結果理由
・presentation_request_status.expires_at：Presentation Request有効期限
・presentation_request_status.create_date：Presentation Request発行日時
・Presentation Request URLテーブル.vp_definition_name：テンプレート名
・Presentation Request URLテーブル.vp_info：Presentation Request発行時の情報
・Presentation Request URLテーブル.credential_types：証明書種別情報
・vp_definitions.description：テンプレート説明
・vp.verify_result：VP検証結果情報

VP定義管理テーブルからテンプレート説明を取得する際は、Presentation Request URLテーブルに保存されているテンプレート名と一致するVP定義を対象とし、以下の優先順位で取得する。
・Presentation Request URLテーブルのgroup_idと同一のgroup_idを持つVP定義が存在する場合は、該当するVP定義のdescriptionを取得する。
・Presentation Request URLテーブルのgroup_idと同一のgroup_idを持つVP定義が存在しない場合のみ、group_idが「all」のVP定義のdescriptionを取得する。
・いずれのVP定義も存在しない場合は、テンプレート説明としてnullを取得する。

同一のgroup_idを持つVP定義が存在する場合は、descriptionがNULLであっても、group_idが「all」のVP定義は取得しない。

Presentation Request状態が「PRESENTED」以外の場合は、VP検証結果情報としてnullを取得する。

対象のVP詳細情報が存在しない場合は、システムエラーを返却する。

■エラー情報
・エラーメッセージ：Presentation Request issue information not found.

—————————————————

Presentation Request発行時の提示条件及び検証ルールを取得する。

取得したvp_infoをJSON形式に変換する。

■取得情報
・vp_info.core_flow.dcql_query：Presentation Request発行時に使用した提示条件
・vp_info.core_flow.policies：Presentation Request発行時に使用した検証ルール

提示条件及び検証ルールは、VP定義管理テーブルの現在の設定内容ではなく、Presentation Request発行時に保存された情報を使用する。

提示条件または検証ルールが存在しない場合は、該当項目にnullを設定する。

—————————————————

取得したVP詳細情報からVP詳細レスポンス情報を生成する。

■レスポンス情報
・sessionId：Verification Session ID
・requestId：Presentation Request ID
・flow：提示フロー
・vpDefinitionName：テンプレート名
・issuedBy：発行者
・presenterDid：提示者DID
・status：Presentation Request状態
・result：検証結果
・resultReason：検証結果理由
・expiresAt：Presentation Request有効期限（Unixエポックミリ秒）
・createDate：Presentation Request発行日時（Unixエポック秒）
・description：テンプレート説明
・credentialTypes：証明書種別情報
・dcql：提示条件
・policies：検証ルール

テンプレート名、テンプレート説明、提示者DID、検証結果及び検証結果理由が存在しない場合は、該当項目にnullを設定する。

発行者情報については、Presentation Request URLテーブルには発行者情報が存在せず、組織Presentation Request URLテーブルには発行者ユーザIDのみが保存されているため、暫定的にnullを設定する。
※TODO：発行者情報の取得方法及び表示内容について顧客に確認する。

Presentation Request状態、検証結果及び検証結果理由は、Presentation Request状態管理テーブルに保存されている値をそのまま設定する。

Presentation Request有効期限は数値型に変換して設定する。

テンプレート説明には、VP定義管理テーブルから取得したdescriptionを設定する。

証明書種別情報には、Presentation Request URLテーブルから取得したcredential_typesを設定する。
証明書種別情報が存在しない場合は、credentialTypesに空配列を設定する。

提示条件には、vp_info.core_flow.dcql_queryから取得した情報を設定する。

検証ルールには、vp_info.core_flow.policiesから取得した情報を設定する。

—————————————————

Presentation Request状態が「PRESENTED」の場合は、取得したVP検証結果情報をJSON形式に変換する。

VP検証結果情報が存在しない場合、またはJSONオブジェクトではない場合は、システムエラーを返却する。

■エラー情報
・エラーメッセージ：VP verification result is not available.

■レスポンス情報
・verifyResult：VP検証結果情報

検証結果が「SUCCESS」または「FAILURE」のいずれの場合も、取得したVP検証結果情報をverifyResultに設定する。

検証結果理由が「VP_COUNT_EXCEEDED」または「LEGACY_VCT_INTEGRITY」の場合も、保存されているVP検証結果情報をverifyResultに設定する。

Presentation Request状態が「PRESENTED」以外の場合は、verifyResultをレスポンスに設定しない。

—————————————————

生成したVP詳細情報を返却する。






プロパティ,説明,型,必須
sessionId,"Verification Session ID
Presentation Request発行時に取得したVerification Session IDが指定される。",string,○
requestId,"Presentation Request ID
Presentation Request発行元のPresentation Request IDが指定される。",string,○
flow,"提示フロー
・individual：個別
・org：組織
Presentation Request発行時の提示フローに応じて、上記のいずれかの値が指定される。",string,○
vpDefinitionName,"テンプレート名
Presentation Request発行時に使用したテンプレート名が指定される。
テンプレート名が設定されていない場合は、nullが指定される。",string / null,○
issuedBy,"発行者
Presentation Requestの発行者情報が指定される。
現時点では発行者情報の取得方法及び表示内容が未確定のため、暫定的にnullが指定される。",string / null,○
presenterDid,"提示者DID
証明書を提示した提示者のDIDが指定される。
複数の異なるDIDが取得された場合は、重複を除いたカンマ区切りのDIDが指定される。
提示者DIDが取得できない場合は、nullが指定される。",string / null,○
status,"Presentation Request状態
・UNPRESENTED：未提示
・PRESENTING：提示中
・PRESENTED：提示済み
・EXPIRED：期限切れ
・LOST：確認不能
Presentation Requestの状態に応じて、上記のいずれかの値が指定される。",string,○
result,"検証結果
・SUCCESS：成功
・FAILURE：失敗
Presentation Requestの検証結果に応じて、上記のいずれかの値が指定される。
検証結果が確定していない場合、または検証結果を取得できなかった場合は、nullが指定される。",string / null,○
resultReason,"検証結果理由
・VP_COUNT_EXCEEDED：同一Query IDに対するVP提示数の超過
・LEGACY_VCT_INTEGRITY：旧形式SD-JWTのvct#integrity未設定
・POLICY_FAILED：検証ルールによる検証失敗
・SESSION_NOT_FOUND：Verification Session未存在
・PROCESSING_TIMEOUT：検証処理タイムアウト
Presentation Requestの検証結果または状態に応じて、上記のいずれかの値が指定される。
検証結果理由が存在しない場合は、nullが指定される。",string / null,○
expiresAt,"Presentation Request有効期限
Presentation Request発行時に設定された有効期限がUnixエポックミリ秒で指定される。",integer,○
createDate,"Presentation Request発行日時
対象のPresentation Requestの発行日時がUnixエポック秒で指定される。",integer,○
description,"テンプレート説明
Presentation Request発行時に使用したテンプレート名に対応するVP定義の説明が指定される。
Presentation Request URLテーブルのgroup_idと同一のgroup_idを持つVP定義が存在する場合は、該当するVP定義の説明が指定される。
同一のgroup_idを持つVP定義が存在しない場合のみ、group_idが「all」のVP定義の説明が指定される。
いずれのVP定義も存在しない場合、または取得対象のVP定義に説明が設定されていない場合は、nullが指定される。",string / null,○
credentialTypes,"証明書種別一覧
Presentation Request発行時に指定された証明書種別の一覧が指定される。
証明書種別情報が存在しない場合は、空配列が指定される。",Array<string>,○
dcql,"提示条件（DCQL）
Presentation Request発行時に保存されたvp_infoのcore_flow.dcql_queryに対応するJSON情報が指定される。
提示条件が存在しない場合は、nullが指定される。",object / null,○
policies,"検証ルール（Policies）
Presentation Request発行時に保存されたvp_infoのcore_flow.policiesに対応するJSON情報が指定される。
検証ルールが存在しない場合は、nullが指定される。",object / null,○
verifyResult,"VP検証結果情報
Presentation Request状態が「PRESENTED」の場合のみ設定される。
VP管理テーブルに保存されている提示情報、証明書情報及び検証ルールごとの検証結果を含むJSON情報が指定される。",object,－











