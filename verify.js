リクエストパラメータから情報を取得する。

認証情報（Access Token）からユーザ情報を取得する。
■取得情報
- sub：ユーザID
- preferred_username：ユーザ名

—————————————————

ユーザIDを使用して、個人ウォレットが存在するかどうかを確認する。

個人ウォレットが存在する場合、walt.id Wallet IDを取得する。

—————————————————

個人ユーザの場合、対象ユーザに紐づくPresentation Request URL情報一覧を取得する。

■検索対象テーブル
- presentation_request_url（a）
- verifier（b）
- presentation_request_url_user（c）

■結合条件
- b.group_id = a.group_id（INNER JOIN）
- c.request_id = a.id（INNER JOIN）

■検索条件
- c.user_id = 取得したユーザ名
- 以下のいずれかの条件を満たすこと。
  - a.presentation_request_url IS NULL
  - a.presentation_request_expires_at IS NULL
  - a.presentation_request_expires_at > 現在日時（Unix Time、ミリ秒）

■取得情報
- a.id
- a.group_id
- a.presentation_request_url
- a.presentation_request_expires_at
- a.credential_types
- a.vp_definition_name
- a.create_date
- a.update_date
- b.name

■ソート条件
- a.create_date DESC（作成日時の降順）

—————————————————

組織ユーザの場合、walt.id Wallet2 APIを呼び出し、対象ウォレットのデフォルトDIDを取得する。

デフォルトDIDが設定されていない場合は、NULLとする。

—————————————————

組織ユーザの場合、取得したデフォルトDIDに紐づくPresentation Request URL情報一覧を取得する。

■検索対象テーブル
- org_presentation_request_url（a）
- verifier（b）
- org_presentation_request_url_user（c）

■結合条件
- b.group_id = a.group_id（INNER JOIN）
- c.request_id = a.id（INNER JOIN）

■検索条件
- c.org_wallet_did = 取得したデフォルトDID
- 以下のいずれかの条件を満たすこと。
  - a.presentation_request_url IS NULL
  - a.presentation_request_expires_at IS NULL
  - a.presentation_request_expires_at > 現在日時（Unix Time、ミリ秒）

■取得情報
- a.id
- a.group_id
- a.presentation_request_url
- a.presentation_request_expires_at
- a.credential_types
- a.vp_definition_name
- a.create_date
- a.update_date
- b.name

■ソート条件
- a.create_date DESC（作成日時の降順）

—————————————————

取得したPresentation Request URL情報ごとに、以下の処理を行い、レスポンス情報を生成する。

グループIDに対応するVerifierサイトのURL（clientUrl）を設定情報（verifiers）から取得し、verifierSiteUrlに設定する。

対応するVerifierサイトのURLが存在しない場合は、NULLを設定する。

■レスポンス情報
- id：Presentation Request URL管理ID
- groupId：グループID
- presentationRequestUrl：Presentation Request URL
- credentialTypes：証明書種別一覧
- vpDefinitionName：VP定義名
- name：Verifier名
- verifierSiteUrl：VerifierサイトのURL
- createDate：作成日時（UTCのUnix Time）
- updateDate：更新日時（UTCのUnix Time）

—————————————————

生成したPresentation Request URL情報一覧をlistに設定し、レスポンスとして返却する。

対象となるPresentation Request URL情報が存在しない場合は、空配列を返却する。
