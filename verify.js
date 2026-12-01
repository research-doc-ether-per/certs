リクエストパラメータから情報を取得する。

・groupId：グループID

サービスパラメータからユーザID（userId）を取得する。

—————————————————

Cloud Wallet DBから、指定されたグループIDおよび発行者のユーザIDに対応する組織Presentation Request URL情報の一覧を取得する。

■検索対象テーブル
・組織Presentation Request URLテーブル（org_presentation_request_url）
・Verifier管理テーブル（verifier）
・組織Presentation Request URL対象者情報テーブル（org_presentation_request_url_user）

■結合条件
・org_presentation_request_url.group_id = verifier.group_id（INNER JOIN）
・org_presentation_request_url.id = org_presentation_request_url_user.request_id（INNER JOIN）

■検索条件
・org_presentation_request_url.group_id：リクエストパラメータのgroupId
・org_presentation_request_url.issued_by_user_id：取得したユーザID（userId）
・以下のいずれかの条件を満たすこと。
　・org_presentation_request_url.presentation_request_urlがNULLであること。
　・org_presentation_request_url.presentation_request_expires_atがNULLであること。
　・org_presentation_request_url.presentation_request_expires_atが現在日時（Unix Time、ミリ秒）より後であること。

■取得情報
・org_presentation_request_url.id：リクエストID
・org_presentation_request_url.group_id：グループID
・org_presentation_request_url.presentation_request_url：Presentation Request URL
・org_presentation_request_url.credential_types：証明書タイプ
・org_presentation_request_url.vp_definition_name：VP定義名
・org_presentation_request_url.issued_by_user_id：発行者のユーザID
・org_presentation_request_url.create_date：作成日時
・org_presentation_request_url.update_date：更新日時
・verifier.name：Verifier名
・org_presentation_request_url_user.org_wallet_did：組織ウォレットDID

■ソート条件
・org_presentation_request_url.create_date：降順（DESC）

—————————————————

取得した組織Presentation Request URL情報をリクエストID（id）単位で集約し、Presentation Request URL一覧のレスポンス情報を生成する。

■設定情報
・id：リクエストID
・groupId：グループID
・presentationRequestUrl：Presentation Request URL
・credentialTypes：証明書タイプ
・vpDefinitionName：VP定義名
・issuedByUserId：発行者のユーザID
・updateDate：更新日時
・createDate：作成日時
・name：Verifier名
・targets：対象者情報一覧

同一リクエストIDに紐づく組織ウォレットDIDを対象者情報一覧（targets）に設定する。

※集約処理では、DBから取得したデータの並び順を維持する。
※同一リクエストIDの基本情報は、最初に取得したデータを使用する。
※対象者情報一覧には、NULLや空文字等を除外し、重複しない組織ウォレットDIDを設定する。
※該当する組織Presentation Request URL情報が存在しない場合、空のリストを設定する。

—————————————————

レスポンス情報を整理し、返却する。

・list：組織Presentation Request URL情報一覧

※処理中にエラーが発生した場合、エラーログを出力し、発生したエラーをスローする。








リクエストパラメータから情報を取得する。

・groupId：グループID
・requestId：リクエストID

—————————————————

Cloud Wallet DBから、指定されたグループIDおよびリクエストIDに対応する組織Presentation Request URL情報を取得する。

■検索対象テーブル
・組織Presentation Request URLテーブル（org_presentation_request_url）
・Verifier管理テーブル（verifier）
・組織Presentation Request URL対象者情報テーブル（org_presentation_request_url_user）

■結合条件
・org_presentation_request_url.group_id = verifier.group_id（INNER JOIN）
・org_presentation_request_url.id = org_presentation_request_url_user.request_id（INNER JOIN）

■検索条件
・org_presentation_request_url.group_id：リクエストパラメータのgroupId
・org_presentation_request_url.id：リクエストパラメータのrequestId

■取得情報
・org_presentation_request_url.id：リクエストID
・org_presentation_request_url.group_id：グループID
・org_presentation_request_url.presentation_request_url：Presentation Request URL
・org_presentation_request_url.credential_types：証明書タイプ
・org_presentation_request_url.vp_definition_name：VP定義名
・org_presentation_request_url.issued_by_user_id：発行者のユーザID
・org_presentation_request_url.create_date：作成日時
・org_presentation_request_url.update_date：更新日時
・verifier.name：Verifier名
・org_presentation_request_url_user.org_wallet_did：組織ウォレットDID

—————————————————

取得した組織Presentation Request URL情報を基に、詳細レスポンス情報を生成する。

■設定情報
・id：リクエストID
・groupId：グループID
・presentationRequestUrl：Presentation Request URL
・credentialTypes：証明書タイプ
・vpDefinitionName：VP定義名
・issuedByUserId：発行者のユーザID
・updateDate：更新日時
・createDate：作成日時
・name：Verifier名
・targets：対象者情報一覧

取得した組織Presentation Request URL情報の先頭データから基本情報を設定する。

取得した全データの組織ウォレットDIDを対象者情報一覧（targets）に設定する。

※対象者情報一覧には、NULLや空文字等を除外し、重複しない組織ウォレットDIDを設定する。
※該当する組織Presentation Request URL情報が存在しない場合、空のオブジェクトを設定する。

—————————————————

生成した組織Presentation Request URL詳細レスポンス情報を返却する。

※処理中にエラーが発生した場合、エラーログを出力し、発生したエラーをスローする。


