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
・targets：提示対象者一覧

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

■エラー情報
・code：InvalidParamsError
・params：[expirationDate]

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

Verifier2 APIを呼び出し、Verification Sessionを作成する。

■リクエスト情報
・生成したVerification Session作成用リクエストデータ

■取得情報
・Verification Session情報
・sessionId：Verification Session ID
・bootstrapAuthorizationRequestUrl：Presentation Request URL

sessionIdまたはbootstrapAuthorizationRequestUrlが取得できなかった場合、InternalServerErrorを返却する。

—————————————————

Cloud Wallet DBへの登録処理を開始する。

以下の登録処理は同一トランザクション内で実施する。

—————————————————

Cloud Wallet DBのPresentation Request URLテーブル（presentation_request_url）に情報を登録する。

■登録情報
・id：新規生成したUUID
・group_id：リクエストパラメータのgroupId
・vp_info：取得したVerification Session情報（JSON文字列）
・presentation_request_session_id：取得したsessionId
・presentation_request_expires_at：Unix Time（ミリ秒）に変換したexpirationDate
・presentation_request_url：取得したbootstrapAuthorizationRequestUrl
・credential_types：リクエストパラメータのcredentialTypes（JSONB）
・state：NULL（デフォルト値）
・type：NULL（デフォルト値）
・format：NULL（デフォルト値）
・create_date：現在日時（デフォルト値）
・update_date：現在日時（デフォルト値）

■取得情報
・id：リクエストID

—————————————————

リクエストパラメータのtargetsに指定されたユーザごとに、Cloud Wallet DBのPresentation Request URL対象者情報テーブル（presentation_request_url_user）に情報を登録する。

■登録情報
・request_id：Presentation Request URLテーブルに登録したid
・group_id：リクエストパラメータのgroupId
・user_id：targetsに指定されたユーザID
・create_date：現在日時（デフォルト値）
・update_date：現在日時（デフォルト値）

—————————————————

Cloud Wallet DBへの登録処理が正常に終了した場合、コミットを実施する。

登録処理中にエラーが発生した場合、ロールバックを実施する。

—————————————————

レスポンス情報を整理し、返却する。

・url：取得したbootstrapAuthorizationRequestUrl
・requestId：Presentation Request URLテーブルに登録したid

※処理中に上記記載以外のエラーが発生した場合、InternalServerErrorを返却する。






プロパティ,説明,型,必須
groupId,"グループID
Presentation Request URLを発行するVerifierのグループIDを指定する。
※パスパラメータ",string,○
credentialTypes,"証明書タイプ一覧
提示対象となる証明書タイプを1件以上指定する。",array,○
vpDefinitions,"VP定義情報
証明書提示要求の作成に使用するDCQLクエリおよびPolicy情報を指定する。",object,○
├ dcqlQuery,"DCQLクエリ
提示対象となる証明書の種類、属性および組み合わせ条件等を定義したDCQLクエリを指定する。",object,○
│　├ credentials,"証明書クエリ一覧
提示対象となる証明書のクエリ情報を1件以上指定する。",array,○
│　└ credential_sets,"証明書の組み合わせ条件
複数の証明書クエリの組み合わせ条件を指定する。",array,―
└ policies,"Policy情報
提示されたVCおよびVPの検証に使用するPolicy情報を指定する。",object,○
　　├ vc_policies,"VC共通Policy一覧
提示されたVCに共通して適用する検証Policy（署名、有効期限、失効状態等）を指定する。",array,○
　　├ vp_policies,"VP検証Policy情報
VPのフォーマットごとに適用する検証Policyを指定する。",object,○
　　└ specific_vc_policies,"VC個別Policy情報
DCQLクエリ内の証明書識別IDごとに個別に適用する検証Policyを指定する。",object,―
expirationDate,"有効期限日時
Presentation Request URLの有効期限日時を指定する。
フォーマット：YYYY-MM-DDTHH:mm:ssZ
指定例：2027-01-01T23:59:59+09:00
※現在日時より後の日時を指定する。",string,○
targets,"提示対象者一覧
証明書の提示対象となるユーザIDを1件以上指定する。",array,○
