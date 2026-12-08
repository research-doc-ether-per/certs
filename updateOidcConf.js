取得したVerification Session IDを使用して、Verifier2からVerification Session情報を取得する。

■エンドポイント
GET /verification-session/{sessionId}/info

■リクエスト情報
・sessionId：Verification Session作成時に取得したVerification Session ID

■取得情報
・expirationDate：Verification Sessionの有効期限

Verification Sessionの有効期限が取得できない場合は、システムエラーを返却する。

■エラー情報
・エラーメッセージ：Verification Session の expirationDate が取得できません。

取得したVerification Sessionの有効期限をUnixエポックミリ秒に変換する。

変換後の有効期限が有効な値ではない場合は、システムエラーを返却する。

■エラー情報
・エラーメッセージ：Verification Session の expirationDate が不正です。






—————————————————

取得したVerification Session情報をPresentation Request状態管理テーブルに登録する。

■登録対象テーブル
・presentation_request_status：Presentation Request状態管理テーブル

■登録情報
・session_id：Verification Session作成時に取得したVerification Session ID
・flow：「individual」
・request_id：リクエストパラメータのid
・group_id：リクエストパラメータのgroupId
・status：「UNPRESENTED」
・expires_at：Verification Session情報から取得した有効期限（Unixエポックミリ秒）

上記以外の項目には、テーブル定義のデフォルト値を設定する。

—————————————————

