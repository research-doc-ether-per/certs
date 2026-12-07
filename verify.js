/**
 * VP基本情報を生成する
 *
 * @param {Object} data DB取得情報
 * @returns {Object} VP基本情報
 */
const createVerifiablePresentationResponse = (data) => {
  return {
    sessionId: data.sessionId,
    requestId: data.requestId,
    flow: data.flow,
    vpDefinitionName: data.vpDefinitionName ?? null,

    // TODO: 発行者情報の取得方法及び表示内容について顧客に確認する。
    // 個別Presentation Request URL管理テーブルには発行者情報が存在せず、
    // 組織Presentation Request URL管理テーブルには発行者ユーザIDのみが保存されているため、暫定的にnullを設定する。
    issuedBy: null,

    presenterDid: data.presenterDid ?? null,
    status: data.status,
    result: data.result ?? null,
    resultReason: data.resultReason ?? null,
    expiresAt: Number(data.expiresAt),
    createDate: data.createDate,
  };
};

/**
 * VP一覧取得用の検索条件を生成する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.flow 提示フロー
 * @param {string} [params.status] リクエスト状態
 * @returns {Object} 検索条件及びパラメータ
 */
const createVerifiablePresentationSearchCondition = ({
  groupId,
  flow,
  status = PRESENTATION_REQUEST_SEARCH_STATUS.ALL,
}) => {
  const conditions = ["prs.group_id = $1", "prs.flow = $2"];

  const values = [groupId, flow];

  // リクエスト状態の検索条件を設定する
  if (status !== PRESENTATION_REQUEST_SEARCH_STATUS.ALL) {
    const statuses = PRESENTATION_REQUEST_SEARCH_STATUS_MAP[status];

    // 指定されたリクエスト状態が有効であるか確認する
    if (!Array.isArray(statuses)) {
      throw new Error("Invalid Presentation Request status.");
    }

    values.push(statuses);

    conditions.push(`prs.status = ANY($${values.length}::varchar[])`);
  }

  return {
    conditions,
    values,
  };
};

/**
 * 指定された提示フローに対応するVP一覧を取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.flow 提示フロー
 * @param {string} [params.status] リクエスト状態
 * @returns {Promise<Object[]>} VP一覧
 */
const getVerifiablePresentationList = async (params) => {
  const { flow } = params;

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

  // 検索条件を生成する
  const { conditions, values } =
    createVerifiablePresentationSearchCondition(params);

  // VP一覧を取得する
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
      pru.vp_definition_name
    FROM ${tableName} AS pru
    INNER JOIN presentation_request_status AS prs
      ON pru.id = prs.request_id
      AND pru.group_id = prs.group_id
    WHERE
      ${conditions.join(" AND ")}
  `;

  const { rows } = await walletDBService.query(sql, values);

  return rows;
};

/**
 * VP一覧をソートする
 *
 * @param {Object[]} datas VP一覧
 * @returns {Object[]} ソート後のVP一覧
 */
const sortVerifiablePresentations = (datas) => {
  return [...datas].sort((a, b) => {
    const dateA = BigInt(a.sortDate);
    const dateB = BigInt(b.sortDate);

    // リクエスト発行日時の降順でソートする
    if (dateA > dateB) {
      return -1;
    }

    if (dateA < dateB) {
      return 1;
    }

    // リクエスト発行日時が同一の場合はVerification Session IDの昇順でソートする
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
 * VP一覧を取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} [params.status] リクエスト状態
 * @param {string} [params.keyword] 検索キーワード
 * @returns {Promise<Object>} VP一覧
 */
const listVerifiablePresentations = async (params) => {
  logger.debug("*** listVerifiablePresentations start ***");

  const { groupId, status, keyword } = params;

  let result = {};

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId);

    // 個別VP一覧を取得する
    const individualDatas = await getVerifiablePresentationList({
      groupId,
      flow: "individual",
      status,
    });

    // 組織VP一覧を取得する
    const orgDatas = await getVerifiablePresentationList({
      groupId,
      flow: "org",
      status,
    });

    // 個別VP一覧と組織VP一覧を結合する
    let datas = [...individualDatas, ...orgDatas];

    // リクエスト発行日時の降順でソートする
    datas = sortVerifiablePresentations(datas);

    // VP一覧レスポンス情報を生成する
    datas = datas.map(createVerifiablePresentationResponse);

    result = {
      list: datas,
    };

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



指定されたVerifierグループに対応するリクエスト情報一覧を取得する。

—————————————————

Verifierが存在するか確認する。

■検索対象テーブル
・verifier：Verifier管理テーブル

■検索条件
・group_id：リクエストパラメータのgroupId

対象のVerifierが存在しない場合は、Verifier未存在エラーを返却する。

—————————————————

個別Presentation Request URL管理テーブル及びPresentation Request状態管理テーブルから個別リクエスト情報一覧を取得する。

■検索対象テーブル
・presentation_request_url：個別Presentation Request URL管理テーブル
・presentation_request_status：Presentation Request状態管理テーブル

■結合条件
・presentation_request_url.id = presentation_request_status.request_id
・presentation_request_url.group_id = presentation_request_status.group_id

■検索条件
・presentation_request_status.group_id：リクエストパラメータのgroupId
・presentation_request_status.flow：「individual」

リクエストパラメータのstatusが指定されていない場合は「ALL」とする。
リクエストパラメータのstatusに応じて、以下の状態検索条件を追加する。
・ALL：リクエスト状態による絞り込みを行わない。
・UNPRESENTED：presentation_request_status.statusが「UNPRESENTED」または「PRESENTING」であること。
・PRESENTED：presentation_request_status.statusが「PRESENTED」であること。
・EXPIRED：presentation_request_status.statusが「EXPIRED」または「LOST」であること。

指定されたstatusが上記以外の場合は、エラーを返却する。

■エラー情報
・エラーメッセージ：Invalid Presentation Request status.

■取得情報
・presentation_request_status.session_id：Verification Session ID
・presentation_request_status.request_id：Presentation Request ID
・presentation_request_status.flow：提示フロー
・presentation_request_status.presenter_did：提示者DID
・presentation_request_status.status：リクエスト状態
・presentation_request_status.result：検証結果
・presentation_request_status.result_reason：検証結果理由
・presentation_request_status.expires_at：リクエスト有効期限
・presentation_request_status.create_date：リクエスト発行日時
・presentation_request_url.vp_definition_name：テンプレート名

同一のPresentation Request IDに複数のVerification Sessionが存在する場合は、Verification Session単位でリクエスト情報を取得する。

リクエスト発行日時は、ソート処理用としてUnixエポックマイクロ秒に変換した値も取得する。

—————————————————

組織Presentation Request URL管理テーブル及びPresentation Request状態管理テーブルから組織リクエスト情報一覧を取得する。

■検索対象テーブル
・org_presentation_request_url：組織Presentation Request URL管理テーブル
・presentation_request_status：Presentation Request状態管理テーブル

■結合条件
・org_presentation_request_url.id = presentation_request_status.request_id
・org_presentation_request_url.group_id = presentation_request_status.group_id

■検索条件
・presentation_request_status.group_id：リクエストパラメータのgroupId
・presentation_request_status.flow：「org」

個別リクエスト情報一覧取得処理と同様に、リクエストパラメータのstatusに応じて状態検索条件を追加する。

■取得情報
・presentation_request_status.session_id：Verification Session ID
・presentation_request_status.request_id：Presentation Request ID
・presentation_request_status.flow：提示フロー
・presentation_request_status.presenter_did：提示者DID
・presentation_request_status.status：リクエスト状態
・presentation_request_status.result：検証結果
・presentation_request_status.result_reason：検証結果理由
・presentation_request_status.expires_at：リクエスト有効期限
・presentation_request_status.create_date：リクエスト発行日時
・org_presentation_request_url.vp_definition_name：テンプレート名

同一のPresentation Request IDに複数のVerification Sessionが存在する場合は、Verification Session単位でリクエスト情報を取得する。

リクエスト発行日時は、ソート処理用としてUnixエポックマイクロ秒に変換した値も取得する。

—————————————————

取得した個別リクエスト情報一覧と組織リクエスト情報一覧を結合する。

—————————————————

結合したリクエスト情報一覧をソートする。

■ソート条件
・presentation_request_status.create_date：降順
・presentation_request_status.session_id：昇順

リクエスト発行日時の降順でソートする。
リクエスト発行日時が同一の場合は、Verification Session IDの昇順でソートする。

ソート処理には、Unixエポックマイクロ秒に変換したリクエスト発行日時を使用する。

—————————————————

取得したリクエスト情報一覧からVP一覧レスポンス情報を生成する。

■レスポンス情報
・sessionId：Verification Session ID
・requestId：Presentation Request ID
・flow：提示フロー
・vpDefinitionName：テンプレート名
・issuedBy：発行者
・presenterDid：提示者DID
・status：リクエスト状態
・result：検証結果
・resultReason：検証結果理由
・expiresAt：リクエスト有効期限（Unixエポックミリ秒）
・createDate：リクエスト発行日時（Unixエポック秒）

テンプレート名、提示者DID、検証結果及び検証結果理由が存在しない場合は、該当項目にnullを設定する。

発行者情報については、個別Presentation Request URL管理テーブルには発行者情報が存在せず、組織Presentation Request URL管理テーブルには発行者ユーザIDのみが保存されているため、暫定的にnullを設定する。
※TODO：発行者情報の取得方法及び表示内容について顧客に確認する。

リクエスト状態、検証結果及び検証結果理由は、Presentation Request状態管理テーブルに保存されている値をそのまま設定する。

リクエスト有効期限は数値型に変換して設定する。

ソート処理用のリクエスト発行日時はレスポンスに設定しない。

対象データが存在しない場合は、listに空配列を設定する。

—————————————————

生成したVP一覧情報を返却する。



プロパティ,説明,型,必須
list,"リクエスト情報一覧
指定されたグループIDに対応する個別及び組織のリクエスト情報一覧が指定される。
一覧はリクエスト発行日時の降順でソートされ、リクエスト発行日時が同一の場合はVerification Session IDの昇順でソートされる。
対象データが存在しない場合は、空配列が指定される。",Array<object>,○
sessionId,"Verification Session ID
リクエスト発行時に取得したVerification Session IDが指定される。",string,○
requestId,"Presentation Request ID
リクエスト発行元のPresentation Request IDが指定される。",string,○
flow,"提示フロー
リクエスト発行時の提示フローに応じて、以下のいずれかの値が指定される。
・individual：個別
・org：組織",string,○
vpDefinitionName,"テンプレート名
リクエスト発行時に使用したテンプレート名が指定される。
テンプレート名が設定されていない場合は、nullが指定される。",string / null,○
issuedBy,"発行者
リクエストの発行者情報が指定される。
現時点では発行者情報の取得方法及び表示内容が未確定のため、暫定的にnullが指定される。",string / null,○
presenterDid,"提示者DID
証明書を提示した提示者のDIDが指定される。
複数の異なるDIDが取得された場合は、重複を除いたカンマ区切りのDIDが指定される。
提示者DIDが取得できない場合は、nullが指定される。",string / null,○
status,"リクエスト状態
リクエストの状態に応じて、以下のいずれかの値が指定される。
・UNPRESENTED：未提示
・PRESENTING：提示中
・PRESENTED：提示済み
・EXPIRED：期限切れ
・LOST：確認不能",string,○
result,"検証結果
リクエストの検証結果に応じて、以下のいずれかの値が指定される。
・SUCCESS：成功
・FAILURE：失敗
検証結果が確定していない場合、または検証結果を取得できなかった場合は、nullが指定される。",string / null,○
resultReason,"検証結果理由
リクエストの検証結果または状態に応じて、以下のいずれかの値が指定される。
・VP_COUNT_EXCEEDED：同一Query IDに対するVP提示数の超過
・LEGACY_VCT_INTEGRITY：旧形式SD-JWTのvct#integrity未設定
・POLICY_FAILED：検証ルールによる検証失敗
・SESSION_NOT_FOUND：Verification Session未存在
・PROCESSING_TIMEOUT：検証処理タイムアウト
検証結果理由が存在しない場合は、nullが指定される。",string / null,○
expiresAt,"リクエスト有効期限
リクエスト発行時に設定された有効期限がUnixエポックミリ秒で指定される。",integer,○
createDate,"リクエスト発行日時
対象リクエストの発行日時がUnixエポック秒で指定される。",integer,○
