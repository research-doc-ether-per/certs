取得したPresentation Request情報にPresentation Request URLが設定されており、Session IDが存在する場合、検証セッション情報を取得し、Presentation Requestの有効期限を確認する。

■エンドポイント
GET /verification-session/{sessionId}/info

■リクエスト情報
・sessionId：取得したSession ID

■接続先
・Presentation Request URLから取得したVerifierのエンドポイント

■取得情報
・検証セッションのステータス（status）

以下のいずれかの条件に該当する場合、エラーを返却する。

■チェック内容
・APIのレスポンスステータスが404の場合
・検証セッションのstatusがEXPIREDの場合

■エラー情報
・エラーコード：PresentationRequestUrlExpiredError
