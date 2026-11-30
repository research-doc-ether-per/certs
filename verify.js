リクエストパラメータのチェックを実施する。

■チェック内容
・必須パラメータが指定されていること。
・各パラメータが規定のデータ型に準拠していること。
・credentialTypesが1件以上指定されていること。
・vpDefinitionsにdcqlQueryおよびpoliciesが指定されていること。
・dcqlQueryにcredentialsが1件以上指定されていること。
・policiesにvc_policiesおよびvp_policiesが指定されていること。
・expirationDateが規定の日時フォーマット（YYYY-MM-DDTHH:mm:ssZ）に準拠し、実在する日時であること。
・targetsが1件以上指定されていること。

リクエストパラメータに不備がある場合、InvalidParamsErrorを返却する。

—————————————————

リクエストパラメータから情報を取得する。

・groupId：グループID
・credentialTypes：証明書タイプ一覧
・vpDefinitions：VP定義情報
・expirationDate：有効期限日時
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

有効期限日時（expirationDate）が現在日時より後であることを確認する。

有効期限日時が現在日時以前の場合、InvalidParamsErrorを返却する。

—————————————————

有効期限日時（expirationDate）をUnix Time（ミリ秒）に変換する。

—————————————————

Verification Session作成用のリクエストデータを生成する。

■設定情報
・flow_type：共通定数に定義されたフロータイプ（cross_device）
・core_flow
　・dcql_query：vpDefinitions.dcqlQuery
　・policies：vpDefinitions.policies
　・expiration_date：リクエストパラメータのexpirationDate

—————————————————

walt.id Verifier2 APIを呼び出し、Verification Sessionを作成する。

■エンドポイント
POST /verification-session/create

■リクエスト情報
・生成したVerification Session作成用リクエストデータ

■取得情報
・Verification Session作成結果
・sessionId：Verification Session ID
・bootstrapAuthorizationRequestUrl：Presentation Request URL

sessionIdまたはbootstrapAuthorizationRequestUrlが取得できなかった場合、InternalServerErrorを返却する。

—————————————————

Cloud Wallet DBへの登録処理を開始する。

以下の登録処理は同一トランザクション内で実施する。

—————————————————

Cloud Wallet DBの組織Presentation Request URLテーブル（org_presentation_request_url）に情報を登録する。

■登録情報
・id：新規生成したUUID
・group_id：リクエストパラメータのgroupId
・vp_info：取得したVerification Session作成結果（JSON文字列）
・presentation_request_session_id：取得したsessionId
・presentation_request_expires_at：Unix Time（ミリ秒）に変換したexpirationDate
・presentation_request_url：取得したbootstrapAuthorizationRequestUrl
・credential_types：リクエストパラメータのcredentialTypes（JSONB）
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

・url：取得したbootstrapAuthorizationRequestUrl
・requestId：組織Presentation Request URLテーブルに登録したid

※処理中に上記記載以外のエラーが発生した場合、InternalServerErrorを返却する。
