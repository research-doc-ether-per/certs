リクエストパラメータから情報を取得する。

・groupId：グループID

認証情報からRealm名（realmName）およびユーザ名（preferred_username）を取得する。

—————————————————

Cloud Wallet DBから、指定されたグループIDに対応するPresentation Request URL情報の一覧を取得する。

■検索対象テーブル
・Presentation Request URLテーブル（presentation_request_url）
・Verifier管理テーブル（verifier）
・Presentation Request URL対象者情報テーブル（presentation_request_url_user）

■結合条件
・presentation_request_url.group_id = verifier.group_id（INNER JOIN）
・presentation_request_url.id = presentation_request_url_user.request_id（INNER JOIN）

■検索条件
・presentation_request_url.group_id：リクエストパラメータのgroupId
・以下のいずれかの条件を満たすこと。
　・presentation_request_url.presentation_request_urlがNULLであること。
　・presentation_request_url.presentation_request_expires_atがNULLであること。
　・presentation_request_url.presentation_request_expires_atが現在日時（Unix Time、ミリ秒）より後であること。

※個人Realmの場合、以下の検索条件を追加する。
・presentation_request_url_user.user_id：認証情報から取得したユーザ名（preferred_username）

■取得情報
・presentation_request_url.id：リクエストID
・presentation_request_url.group_id：グループID
・presentation_request_url.presentation_request_url：Presentation Request URL
・presentation_request_url.presentation_request_expires_at：Presentation Request URL有効期限
・presentation_request_url.credential_types：証明書タイプ
・presentation_request_url.vp_definition_name：VP定義名
・presentation_request_url.create_date：作成日時
・presentation_request_url.update_date：更新日時
・verifier.name：Verifier名
・presentation_request_url_user.user_id：ユーザID

■ソート条件
・presentation_request_url.create_date：降順（DESC）

—————————————————

取得したPresentation Request URL情報をリクエストID（id）単位で集約し、Presentation Request URL一覧のレスポンス情報を生成する。

■設定情報
・id：リクエストID
・groupId：グループID
・presentationRequestUrl：Presentation Request URL
・presentationRequestExpiresAt：Presentation Request URL有効期限
・credentialTypes：証明書タイプ
・vpDefinitionName：VP定義名
・updateDate：更新日時
・createDate：作成日時
・name：Verifier名
・targets：対象者情報一覧

同一リクエストIDに紐づくユーザIDを対象者情報一覧（targets）に設定する。

※同一リクエストIDの基本情報は、最初に取得したデータを使用する。
※対象者情報一覧には、有効な値（NULL、空文字等を除く）のみを設定し、重複するユーザIDを除外する。
※該当するPresentation Request URL情報が存在しない場合、空のリストを設定する。

—————————————————

レスポンス情報を整理し、返却する。

・list：Presentation Request URL情報一覧

※処理中にエラーが発生した場合、エラーログを出力し、発生したエラーをスローする。
