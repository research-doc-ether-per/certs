リクエストパラメータのチェックを実施する。

■チェック内容
・必須パラメータが指定されていること。
・各パラメータが規定のデータ型に準拠していること。
・credentialTypesが1件以上指定されていること。
・vpDefinitionsにdcqlQueryおよびpoliciesが指定されていること。
・dcqlQueryにcredentialsが1件以上指定されていること。
・policiesにvc_policiesおよびvp_policiesが指定されていること。
・targetsが1件以上指定されていること。

リクエストパラメータに不備がある場合、InvalidParamsErrorを返却する。

—————————————————

リクエストパラメータから情報を取得する。

・groupId：グループID
・credentialTypes：証明書タイプ一覧
・vpDefinitions：VP定義情報
・targets：提示対象組織Wallet DID一覧

認証情報から発行者のユーザID（userId）を取得する。

—————————————————

Cloud Wallet DBのVerifier管理テーブル（verifier）から、指定されたグループIDに対応するVerifierが存在するか確認する。

■検索条件
・group_id：リクエストパラメータのgroupId

該当するVerifierが存在しない場合、InvalidParamsErrorを返却する。

■エラー情報
・code：InvalidParamsError
・params：[groupId]

—————————————————

Verification Session作成用のリクエストデータを生成する。

■設定情報
・flow_type：共通定数に定義されたフロータイプ（cross_device）
・core_flow
　・dcql_query：vpDefinitions.dcqlQuery
　・policies：vpDefinitions.policies

※本処理では有効期限日時（expiration_date）を設定しない。
※Verification Sessionの作成およびPresentation Request URLの発行は行わない。

—————————————————

Cloud Wallet DBへの登録処理を開始する。

以下の登録処理は同一トランザクション内で実施する。

—————————————————

Cloud Wallet DBの組織Presentation Request URLテーブル（org_presentation_request_url）に情報を登録する。

■登録情報
・id：新規生成したUUID
・group_id：リクエストパラメータのgroupId
・vp_info：生成したVerification Session作成用リクエストデータ（JSON文字列）
・credential_types：リクエストパラメータのcredentialTypes（JSONB）
・presentation_request_session_id：NULL（デフォルト値）
・presentation_request_expires_at：NULL（デフォルト値）
・presentation_request_url：NULL
・state：NULL（デフォルト値）
・type：NULL（デフォルト値）
・format：NULL（デフォルト値）
・issued_by_user_id：発行者のユーザID（userId）
・create_date：現在日時（デフォルト値）
・update_date：現在日時（デフォルト値）

■取得情報
・id：リクエストID

—————————————————

リクエストパラメータのtargetsに指定された組織Wallet DIDごとに、Cloud Wallet DBの組織Presentation Request URL対象者情報テーブル（org_presentation_request_url_user）に情報を登録する。

■登録情報
・request_id：組織Presentation Request URLテーブルに登録したid
・group_id：リクエストパラメータのgroupId
・org_wallet_did：targetsに指定された組織Wallet DID
・create_date：現在日時（デフォルト値）
・update_date：現在日時（デフォルト値）

—————————————————

Cloud Wallet DBへの登録処理が正常に終了した場合、コミットを実施する。

登録処理中にエラーが発生した場合、ロールバックを実施する。

—————————————————

レスポンス情報を整理し、返却する。

※レスポンスには空オブジェクトを設定する。
※処理中に上記記載以外のエラーが発生した場合、InternalServerErrorを返却する。












リクエストパラメータのチェックを実施する。

■チェック内容
・必須パラメータが指定されていること。
・各パラメータが規定のデータ型に準拠していること。

リクエストパラメータに不備がある場合、InvalidParamsErrorを返却する。

—————————————————

リクエストパラメータから情報を取得する。

・groupId：グループID
・id：リクエストID
・walletDid：組織Wallet DID

—————————————————

Cloud Wallet DBのVerifier管理テーブル（verifier）から、指定されたグループIDに対応するVerifierが存在するか確認する。

■検索条件
・group_id：リクエストパラメータのgroupId

該当するVerifierが存在しない場合、InvalidParamsErrorを返却する。

■エラー情報
・code：InvalidParamsError
・params：[groupId]

—————————————————

Cloud Wallet DBから、指定されたリクエストIDおよび組織Wallet DIDに対応する組織Presentation Request URL情報を取得する。

■検索対象テーブル
・組織Presentation Request URLテーブル（org_presentation_request_url）
・Verifier管理テーブル（verifier）
・組織Presentation Request URL対象者情報テーブル（org_presentation_request_url_user）

■結合条件
・org_presentation_request_url.group_id = verifier.group_id（INNER JOIN）
・org_presentation_request_url.id = org_presentation_request_url_user.request_id（INNER JOIN）

■検索条件
・org_presentation_request_url.group_id：リクエストパラメータのgroupId
・org_presentation_request_url.presentation_request_url：NULL
・org_presentation_request_url.id：リクエストパラメータのid
・org_presentation_request_url_user.org_wallet_did：リクエストパラメータのwalletDid

■取得情報
・org_presentation_request_url：全カラム
・verifier.name：Verifier名
・org_presentation_request_url_user.org_wallet_did：組織Wallet DID

該当する組織Presentation Request URL情報が取得できなかった場合、InvalidParamsErrorを返却する。

■エラー情報
・code：InvalidParamsError
・params：[id]

—————————————————

取得した組織Presentation Request URL情報の先頭データから、VP情報（vp_info）を取得する。

VP情報（JSON文字列）をJSONオブジェクトに変換し、Verification Session作成用リクエストデータとして使用する。

—————————————————

walt.id Verifier2 APIを呼び出し、Verification Sessionを作成する。

■エンドポイント
POST /verification-session/create

■リクエスト情報
・VP情報（vp_info）から取得したVerification Session作成用リクエストデータ

■取得情報
・Verification Session作成結果
・sessionId：Verification Session ID
・bootstrapAuthorizationRequestUrl：Presentation Request URL

sessionIdまたはbootstrapAuthorizationRequestUrlが取得できなかった場合、InternalServerErrorを返却する。

—————————————————

Cloud Wallet DBの組織Presentation Request URLテーブル（org_presentation_request_url）を更新する。

■更新条件
・id：リクエストパラメータのid

■更新情報
・presentation_request_session_id：取得したsessionId

※更新処理はトランザクション内で実施する。
※更新処理中にエラーが発生した場合、ロールバックを実施する。

—————————————————

レスポンス情報を整理し、返却する。

・url：取得したbootstrapAuthorizationRequestUrl
・requestId：リクエストパラメータのid

※処理中に上記記載以外のエラーが発生した場合、InternalServerErrorを返却する。



