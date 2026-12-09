① Credential Offer URLの有効期間について

画面の式様書に有効期間の入力項目がないため、以下の2点を確認したいです。

・発行画面に有効期間（秒）の入力項目を追加する想定でしょうか。
・有効期間の指定は任意とし、未指定の場合はwalt.id Issuer2側のデフォルト値を使用する認識でよろしいでしょうか。

② 状態リスト作成APIのエラー処理について

式様書のエラー情報を以下の内容に修正する必要があります。

・400：VdrBadRequestError
・401：VdrAuthenticationError
・403：VdrForbiddenError
・404：VdrNotFoundError
・409：BslIndexAlreadyExistsError
・500：VdrInternalServerError
・502：VdrExternalServiceError
・503：VdrUnavailableError
・上記以外：InternalServerError
