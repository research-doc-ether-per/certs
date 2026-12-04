リクエストパラメータから情報を取得する。

認証情報（Access Token）からユーザ情報（ユーザID、ユーザ名）を取得する。

・ユーザID：sub
・ユーザ名：preferred_username

—————————————————

ユーザの個人ウォレットの存在有無を確認する。

個人ウォレットが存在する場合、walt.id ウォレットIDを取得する。

個人ウォレットが存在しない場合、エラーを返却する。

—————————————————

組織ユーザの場合、walt.id Wallet2 APIを呼び出し、ウォレット情報を取得する。

■エンドポイント
GET /wallet/{walletId}

■リクエスト情報
・ウォレットID：取得したwalt.id ウォレットID

■取得情報
・デフォルトDID（defaultDidId）

デフォルトDIDが存在しない場合、エラーを返却する。

—————————————————

組織ユーザの場合、Cloud Wallet DBからデフォルトDIDのエイリアス情報を取得する。

■検索対象テーブル
・did_aliases

■検索条件
・waltid_wallet_id = 取得したwalt.id ウォレットID
・did = 取得したデフォルトDID

■取得情報
・alias

エイリアス情報が存在しない場合、aliasにnullを設定する。

組織ウォレットのDID情報（orgWalletDidInfo）を生成する。

・alias：取得したエイリアス
・did：取得したデフォルトDID
・default：true

—————————————————

個人ユーザの場合、リクエストパラメータの指定内容に応じて、Cloud Wallet DBからPresentation Request情報を取得する。

＜Presentation Request URL（url）が指定されている場合＞

指定されたPresentation Request URLからSession IDを取得する。

■検索対象テーブル
・presentation_request_url（a）
・presentation_request_url_user（b）

■結合条件
・a.id = b.request_id（INNER JOIN）

■検索条件
・a.presentation_request_session_id = 取得したSession ID
・b.user_id = 認証情報から取得したユーザ名

■取得情報
・presentation_request_urlの全項目

＜Presentation Request ID（id）が指定されている場合＞

■検索対象テーブル
・presentation_request_url（a）
・verifier（b）
・presentation_request_url_user（c）

■結合条件
・a.group_id = b.group_id（INNER JOIN）
・a.id = c.request_id（INNER JOIN）

■検索条件
・a.presentation_request_url IS NULL
・a.id = リクエストパラメータのid
・c.user_id = 認証情報から取得したユーザ名

■取得情報
・presentation_request_urlの全項目
・verifier.name
・presentation_request_url_user.user_id

—————————————————

組織ユーザの場合、リクエストパラメータの指定内容に応じて、Cloud Wallet DBからPresentation Request情報を取得する。

＜Presentation Request URL（url）が指定されている場合＞

指定されたPresentation Request URLからSession IDを取得する。

■検索対象テーブル
・org_presentation_request_url（a）
・org_presentation_request_url_user（b）

■結合条件
・a.id = b.request_id（INNER JOIN）

■検索条件
・a.presentation_request_session_id = 取得したSession ID
・b.org_wallet_did = 組織ウォレットのデフォルトDID

■取得情報
・org_presentation_request_urlの全項目

＜Presentation Request ID（id）が指定されている場合＞

■検索対象テーブル
・org_presentation_request_url（a）
・verifier（b）
・org_presentation_request_url_user（c）

■結合条件
・a.group_id = b.group_id（INNER JOIN）
・a.id = c.request_id（INNER JOIN）

■検索条件
・a.presentation_request_url IS NULL
・a.id = リクエストパラメータのid
・c.org_wallet_did = 組織ウォレットのデフォルトDID

■取得情報
・org_presentation_request_urlの全項目
・verifier.name
・org_presentation_request_url_user.org_wallet_did

—————————————————

該当するPresentation Request情報が存在しない場合、エラーを返却する。

■エラー情報
・エラーコード：ResourceNotFoundError
・エラーパラメータ：リクエストパラメータのurl又はid

—————————————————

取得したPresentation Request情報にPresentation Request URLが設定されていない場合、wallet-api用のPAT（Access Token）を取得する。

取得したPresentation Request情報のグループID（group_id）に対応するVerifierの設定情報を取得する。

Verifier APIの設定情報が存在しない場合、エラーを返却する。

■エラー情報
・エラーコード：InternalServerError

—————————————————

Presentation Request URLが設定されていない、かつ個人ユーザの場合、Cloud Verifier APIを呼び出し、Presentation Request IDを指定して個人ユーザ用のPresentation Request URLを発行する。

■エンドポイント
POST （設定項目：issuePresentationRequestURLById）

■リクエスト情報
・認証情報：取得したAccess Token
・groupId：取得したグループID
・id：取得したPresentation Request ID
・userName：認証情報から取得したユーザ名

■取得情報
・Presentation Request URL（url）

—————————————————

Presentation Request URLが設定されていない、かつ組織ユーザの場合、Cloud Verifier APIを呼び出し、Presentation Request IDを指定して組織ユーザ用のPresentation Request URLを発行する。

■エンドポイント
POST （設定項目：issueOrgPresentationRequestURLById）

■リクエスト情報
・認証情報：取得したAccess Token
・groupId：取得したグループID
・id：取得したPresentation Request ID
・walletDid：組織ウォレットのデフォルトDID

■取得情報
・Presentation Request URL（url）

—————————————————

Presentation Request URLを発行した場合、発行結果を確認する。

APIのレスポンスステータスが201以外の場合、又はPresentation Request URLが取得できない場合、エラーを返却する。

■エラー情報
・エラーコード：InternalServerError

発行されたPresentation Request URLからSession IDを取得する。

—————————————————

Session IDが取得できていない場合、Presentation Request URLからSession IDを取得する。

Session IDが取得できない場合、エラーを返却する。

Presentation Request URLからVerifierのエンドポイントを取得する。

—————————————————

取得したPresentation Request情報にPresentation Request URLが設定されている場合、walt.id Verifier2 APIを呼び出し、Presentation Requestの有効性を確認する。

■エンドポイント
GET /verification-session/{sessionId}/info
（validatePresentationRequestの内部実装要確認）

■リクエスト情報
・Session ID：取得したSession ID
・Verifierエンドポイント：取得したVerifierのエンドポイント

Presentation Requestが無効の場合、エラーを返却する。

—————————————————

walt.id Verifier2 APIを呼び出し、Authorization Requestを確認する。

■エンドポイント
GET /verification-session/{sessionId}/request

■リクエスト情報
・Session ID：取得したSession ID
・Verifierエンドポイント：取得したVerifierのエンドポイント

—————————————————

walt.id Wallet2 APIを呼び出し、Presentation Requestを解析する。

■エンドポイント
POST /wallet/{walletId}/credentials/present/resolve-request

■リクエスト情報
・ウォレットID：取得したwalt.id ウォレットID
・Presentation Request URL：取得した又は発行されたPresentation Request URL

■取得情報
・DCQL Query（dcqlQuery）

DCQL Queryが存在しない場合、エラーを返却する。

—————————————————

walt.id Wallet2 APIを呼び出し、DCQL Queryの条件に一致するCredentialを検索する。

■エンドポイント
POST /wallet/{walletId}/credentials/present/match-credentials-from-store

■リクエスト情報
・ウォレットID：取得したwalt.id ウォレットID
・dcqlQuery：取得したDCQL Query

■取得情報
・条件に一致するCredentialの件数（matchCount）
・Query IDごとのCredential ID一覧（matchedCredentialIds）

条件に一致するCredentialが存在しない場合、エラーを返却する。

—————————————————

取得したQuery IDごとのCredential ID一覧に対して、以下の処理を行う。

Credential ID一覧が空の場合、当該Query IDを処理対象外とする。

DCQL Queryのcredentialsから、Query IDに一致するCredential Queryを取得する。

■検索条件
・credentials[].id = 対象のQuery ID

該当するCredential Queryが存在しない場合、エラーを返却する。

—————————————————

対象のCredential IDごとに、walt.id Wallet2 APIを呼び出し、Credential詳細情報を取得する。

■エンドポイント
GET /wallet/{walletId}/credentials/{credentialId}

■リクエスト情報
・ウォレットID：取得したwalt.id ウォレットID
・Credential ID：対象のCredential ID

■取得情報
・Credentialデータ（credentialData）
・Credentialフォーマット（format）
・Disclosure情報（disclosures）
・発行者情報（credentialData.issuer）
・Credential Definition Type（credentialData.type）
・VCT（credentialData.vct）

Credentialのフォーマットに応じて、Credential Definition Type又はVCTからCredentialタイプを取得する。

—————————————————

提示対象Credential情報一覧（selectedCredentialOptions）に以下の情報を追加する。

・queryId：対象のQuery ID
・credentialId：対象のCredential ID

—————————————————

提示対象Credential詳細情報一覧（selectCredentialDetails）に以下の情報を追加する。

・credentialId：対象のCredential ID
・format：Credentialフォーマット
・type：Credentialタイプ
・disclosures：Disclosure情報（存在しない場合はnull）
・issuer：発行者情報
・credentialData：Credentialデータ

—————————————————

CredentialのフォーマットがSD-JWT（dc+sd-jwt）の場合、Credential Queryに基づき、選択開示対象項目を取得する。

Credential Queryのclaimsに定義されている項目ごとに、以下の処理を行う。

・pathが配列ではない場合、又は空配列の場合、処理対象外とする。
・pathに従ってCredentialデータから対象項目の値を取得する。
・対象項目が存在しない場合、処理対象外とする。
・valuesが配列として指定されている場合、取得した値がvaluesのいずれの値とも一致しない場合は処理対象外とする。

—————————————————

SD-JWTの選択開示対象項目について、必須開示項目であるかどうかを判定する。

＜claim_setsが指定されていない場合、又は空配列の場合＞

処理対象となったclaimsの項目を必須開示項目とする。

＜claim_setsが指定されている場合＞

Credentialデータが満たすことのできるClaim Setを取得する。

各Claim Setに含まれるClaim IDについて、以下の条件をすべて満たすことを確認する。

・Claim IDに対応するClaimがclaimsに存在すること。
・Claimのpathに対応する項目がCredentialデータに存在すること。
・Claimのvaluesが配列として指定されている場合、対象項目の値がvaluesのいずれかの値と一致すること。

上記の条件を満たすClaim Setが存在しない場合、エラーを返却する。

条件を満たすすべてのClaim Setに対象項目のClaim IDが含まれている場合、必須開示項目とする。

それ以外の場合、任意開示項目とする。

—————————————————

SD-JWTの選択開示情報一覧（selectedDisclosureOptions）に以下の情報を追加する。

・queryId：対象のQuery ID
・credentialId：対象のCredential ID
・path：対象項目のパス（配列形式）
・required：必須開示項目の場合はtrue、任意開示項目の場合はfalse

—————————————————

レスポンス情報を生成し、返却する。

■レスポンス情報
・selectedCredentialOptions：提示対象Credential情報一覧
・selectedDisclosureOptions：選択開示情報一覧
・selectCredentialDetails：提示対象Credential詳細情報一覧
・groupId：グループID（存在しない場合はnull）
・requestUrl：Presentation Request URL
・orgWalletDidInfo：組織ウォレットのDID情報（組織ユーザの場合のみ設定）




リクエストパラメータから情報を取得する。

認証情報（Access Token）からユーザ情報（ユーザID）を取得する。

・ユーザID：sub

—————————————————

ユーザの個人ウォレットの存在有無を確認する。

個人ウォレットが存在する場合、walt.id ウォレットIDを取得する。

個人ウォレットが存在しない場合、エラーを返却する。

—————————————————

リクエストパラメータの提示対象Credential情報一覧（selectedCredentialOptions）及び選択開示情報一覧（selectedDisclosureOptions）から、VP Token生成用の選択開示情報一覧を生成する。

selectedDisclosureOptionsが指定されていない場合、空配列として扱う。

選択開示情報一覧の各項目に対して、提示対象Credential情報一覧に以下の条件を満たすCredentialが存在するかどうかを確認する。

■検索条件
・selectedCredentialOptions[].queryId = 対象の選択開示情報のqueryId
・selectedCredentialOptions[].credentialId = 対象の選択開示情報のcredentialId

上記の条件を満たすCredentialが存在しない場合、当該選択開示情報を処理対象外とする。

選択開示情報のpathをwalt.id Wallet2 APIで使用する文字列形式に変換する。

＜pathが文字列形式の場合＞

空文字列でなければ、そのまま使用する。

＜pathが配列形式の場合＞

配列内の各要素に対して、以下の変換を行う。

・文字列の場合、ダブルクォーテーションで囲まれたJSON文字列形式に変換する。
・0以上の整数の場合、角括弧で囲まれた配列インデックス形式に変換する。

変換した各要素をドット（.）で連結する。

■変換例
・["name"] → "name"
・["address", "city"] → "address"."city"
・["addresses", 0, "city"] → "addresses".[0]."city"

pathが有効な文字列又は空でない配列ではない場合、又は配列内に文字列及び0以上の整数以外の要素が存在する場合、エラーを返却する。

VP Token生成用の選択開示情報一覧に以下の情報を設定する。

・queryId：対象のQuery ID
・credentialId：対象のCredential ID
・path：変換後の選択開示パス（文字列形式）

—————————————————

walt.id Wallet2 APIを呼び出し、VP Tokenを生成する。

■エンドポイント
POST /wallet/{walletId}/credentials/present/build-vp-token

■リクエスト情報
・walletId：取得したwalt.id ウォレットID
・requestUrl：リクエストパラメータのrequestUrl
・selectedCredentialOptions：リクエストパラメータのselectedCredentialOptions
・selectedDisclosureOptions：生成したVP Token生成用の選択開示情報一覧
・did：リクエストパラメータのholderDid

■取得情報
・vpToken：VP Token
・idToken：ID Token

VP Tokenが生成されなかった場合、エラーを返却する。

—————————————————

Presentation Response送信用のリクエスト情報を生成する。

・requestUrl：リクエストパラメータのrequestUrl
・vpToken：生成されたVP Token
・idToken：生成されたID Token

ID Tokenが生成されていない場合、idTokenは設定しない。

—————————————————

walt.id Wallet2 APIを呼び出し、Presentation Responseを送信する。

■エンドポイント
POST /wallet/{walletId}/credentials/present/send-response

■リクエスト情報
・walletId：取得したwalt.id ウォレットID
・requestUrl：リクエストパラメータのrequestUrl
・vpToken：生成されたVP Token
・idToken：生成されたID Token（存在する場合のみ設定）

—————————————————

処理が正常に終了した場合、空のオブジェクトを返却する。






