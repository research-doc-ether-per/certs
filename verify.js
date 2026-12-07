指定されたVerifierグループのVP一覧を取得する。

—————————————————

Verifierが存在するか確認する。

■検索対象テーブル
・verifier：Verifier管理テーブル

■検索条件
・group_id：リクエストパラメータのgroupId

対象のVerifierが存在しない場合は、Verifier未存在エラーを返却する。

—————————————————

Presentation Request状態管理テーブルからリクエスト一覧を取得する。

■検索対象テーブル
・presentation_request_status：Presentation Request状態管理テーブル
・presentation_request_url：個別Presentation Request URL管理テーブル
・org_presentation_request_url：組織Presentation Request URL管理テーブル

■結合条件
・presentation_request_status.flowが個別の場合、presentation_request_status.request_idとpresentation_request_url.idが一致し、presentation_request_status.group_idとpresentation_request_url.group_idが一致すること。
・presentation_request_status.flowが組織の場合、presentation_request_status.request_idとorg_presentation_request_url.idが一致し、presentation_request_status.group_idとorg_presentation_request_url.group_idが一致すること。

■検索条件
・presentation_request_status.group_id：リクエストパラメータのgroupId

リクエストパラメータのstatusが指定されていない場合は「ALL」とする。
リクエストパラメータのstatusに応じて、以下の状態検索条件を追加する。
・ALL：状態による絞り込みを行わない。
・UNPRESENTED：presentation_request_status.statusが「UNPRESENTED」または「PRESENTING」であること。
・PRESENTED：presentation_request_status.statusが「PRESENTED」であること。
・EXPIRED：presentation_request_status.statusが「EXPIRED」または「LOST」であること。

リクエストパラメータのkeywordが指定されている場合は、以下のいずれかの項目に検索キーワードが含まれるリクエストを取得する。
・テンプレート名
・発行者
・提示者DID

キーワード検索は大文字と小文字を区別しない部分一致検索とする。
検索キーワードの前後の空白を除去し、空文字の場合はキーワードによる絞り込みを行わない。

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
・presentation_request_url.vp_definition_nameまたはorg_presentation_request_url.vp_definition_name：テンプレート名
・presentation_request_url.vp_infoまたはorg_presentation_request_url.vp_info：リクエスト発行時の情報
・org_presentation_request_url.issued_by_user_id：発行者ユーザID

■ソート条件
・presentation_request_status.create_date：降順
・presentation_request_status.session_id：昇順

リクエスト発行日時の降順で取得する。
リクエスト発行日時が同一の場合は、Verification Session IDの昇順で取得する。
同一のPresentation Request IDに複数のVerification Sessionが存在する場合は、Verification Session単位で取得する。

—————————————————

取得したリクエスト情報からVP一覧レスポンスを生成する。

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
・expiresAt：リクエスト有効期限（Unix Time：ミリ秒）
・createDate：リクエスト発行日時（Unix Time：秒）

発行者情報、提示者DID、検証結果及び検証結果理由が存在しない場合は、該当項目にNULLを設定する。
リクエスト状態はDBに保存されている値をそのまま設定する。
取得したリクエスト情報が存在しない場合は、listに空配列を設定する。

生成したVP一覧情報を返却する。











指定されたVerification Session IDに対応するVP詳細情報を取得する。

—————————————————

Verifierが存在するか確認する。

■検索対象テーブル
・verifier：Verifier管理テーブル

■検索条件
・group_id：リクエストパラメータのgroupId

対象のVerifierが存在しない場合は、Verifier未存在エラーを返却する。

—————————————————

Presentation Request状態管理テーブルから指定されたリクエストの詳細情報を取得する。

■検索対象テーブル
・presentation_request_status：Presentation Request状態管理テーブル
・presentation_request_url：個別Presentation Request URL管理テーブル
・org_presentation_request_url：組織Presentation Request URL管理テーブル
・vp：VP管理テーブル

■結合条件
・presentation_request_status.flowが個別の場合、presentation_request_status.request_idとpresentation_request_url.idが一致し、presentation_request_status.group_idとpresentation_request_url.group_idが一致すること。
・presentation_request_status.flowが組織の場合、presentation_request_status.request_idとorg_presentation_request_url.idが一致し、presentation_request_status.group_idとorg_presentation_request_url.group_idが一致すること。
・presentation_request_status.statusが「PRESENTED」の場合、presentation_request_status.session_idとvp.session_idが一致し、presentation_request_status.group_idとvp.group_idが一致すること。

■検索条件
・presentation_request_status.group_id：リクエストパラメータのgroupId
・presentation_request_status.session_id：リクエストパラメータのsessionId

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
・presentation_request_url.vp_definition_nameまたはorg_presentation_request_url.vp_definition_name：テンプレート名
・presentation_request_url.vp_infoまたはorg_presentation_request_url.vp_info：リクエスト発行時の情報
・presentation_request_url.credential_typesまたはorg_presentation_request_url.credential_types：証明書種別情報
・org_presentation_request_url.issued_by_user_id：発行者ユーザID
・vp.verify_result：検証結果情報

対象のリクエストが存在しない場合は、リクエスト未存在エラーを返却する。

■エラー情報
・エラーコード：PRESENTATION_REQUEST_NOT_FOUND
・エラーメッセージ：Presentation Request not found.

—————————————————

取得したリクエスト情報からVP詳細レスポンスの基本情報を生成する。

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
・expiresAt：リクエスト有効期限（Unix Time：ミリ秒）
・createDate：リクエスト発行日時（Unix Time：秒）
・description：テンプレート説明
・credentialTypes：証明書種別情報
・dcql：リクエスト発行時に使用した提示条件
・policies：リクエスト発行時に使用した検証ルール

テンプレート説明、発行者情報、提示者DID、検証結果及び検証結果理由が存在しない場合は、該当項目にNULLを設定する。
証明書種別情報が存在しない場合は、credentialTypesに空配列を設定する。
リクエスト状態はDBに保存されている値をそのまま設定する。
リクエスト発行時に保存された提示条件及び検証ルールをJSON形式に変換して設定する。

—————————————————

リクエスト状態が「PRESENTED」の場合は、VP管理テーブルから取得した検証結果情報をレスポンスに設定する。

■レスポンス情報
・verifyResult：検証結果情報

検証結果情報はJSON形式に変換して設定する。
提示情報、証明書情報及び検証ルールごとの検証結果を含む検証結果情報を設定する。
検証結果理由が「VP_COUNT_EXCEEDED」の場合も、保存されている検証結果情報を設定する。
リクエスト状態が「PRESENTED」であるにもかかわらず、検証結果情報が存在しない場合、または検証結果情報が不正な場合は、システムエラーを返却する。
リクエスト状態が「PRESENTED」以外の場合は、verifyResultを設定しない。

■エラー情報
・エラーメッセージ：VP verification result is not available.

—————————————————

生成したVP詳細情報を返却する。




