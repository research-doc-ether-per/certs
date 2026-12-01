リクエストパラメータから情報を取得する。
・groupId：グループID
・requestId：リクエストID

—————————————————

Cloud Wallet DBから、指定されたグループIDおよびリクエストIDに対応するPresentation Request URL情報を取得する。

■検索対象テーブル
・Presentation Request URLテーブル（presentation_request_url）
・Verifier管理テーブル（verifier）
・Presentation Request URL対象者情報テーブル（presentation_request_url_user）

■結合条件
・presentation_request_url.group_id = verifier.group_id（INNER JOIN）
・presentation_request_url.id = presentation_request_url_user.request_id（INNER JOIN）

■検索条件
・presentation_request_url.group_id：リクエストパラメータのgroupId
・presentation_request_url.id：リクエストパラメータのrequestId

■取得情報
・presentation_request_url.id：リクエストID
・presentation_request_url.group_id：グループID
・presentation_request_url.presentation_request_url：Presentation Request URL
・presentation_request_url.credential_types：証明書タイプ
・presentation_request_url.vp_definition_name：VP定義名
・presentation_request_url.create_date：作成日時
・presentation_request_url.update_date：更新日時
・verifier.name：Verifier名
・presentation_request_url_user.user_id：ユーザID

—————————————————

取得したPresentation Request URL情報を基に、詳細レスポンス情報を生成する。

■設定情報
・id：リクエストID
・groupId：グループID
・presentationRequestUrl：Presentation Request URL
・credentialTypes：証明書タイプ
・vpDefinitionName：VP定義名
・updateDate：更新日時
・createDate：作成日時
・name：Verifier名
・targets：対象者情報一覧

取得したPresentation Request URL情報の先頭データから基本情報を設定する。

取得した全データのユーザIDを対象者情報一覧（targets）に設定する。

※対象者情報一覧には、NULLや空文字等を除外し、重複しないユーザIDを設定する。
※該当するPresentation Request URL情報が存在しない場合、空のオブジェクトを設定する。

—————————————————

生成したPresentation Request URL詳細レスポンス情報を返却する。

※処理中にエラーが発生した場合、エラーログを出力し、発生したエラーをスローする。
