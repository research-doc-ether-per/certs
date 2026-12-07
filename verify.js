プロパティ,説明,型,必須
sessionId,"Verification Session ID
リクエスト発行時に取得したVerification Session IDが指定される。",string,○
requestId,"Presentation Request ID
リクエスト発行元のPresentation Request IDが指定される。",string,○
flow,"提示フロー
リクエスト発行時の提示フローに応じて、以下のいずれかの値が指定される。
・individual：個別
・org：組織",string,○
vpDefinitionName,"テンプレート名
リクエスト発行時に使用したテンプレート名が指定される。",string,○
issuedBy,"発行者
リクエストの発行者が指定される。
発行者情報が存在しない場合は、nullが指定される。",string / null,○
presenterDid,"提示者DID
証明書を提示した提示者のDIDが指定される。
複数の異なるDIDが取得された場合は、重複を除いたカンマ区切りのDIDが指定される。
提示者DIDが取得できない場合は、nullが指定される。",string / null,○
status,"リクエスト状態
リクエストの状態に応じて、以下のいずれかの値が指定される。
・UNPRESENTED：未提示
・PRESENTING：提示中
・PRESENTED：提示済み
・EXPIRED：期限切れ
・LOST：確認不能",string,○
result,"検証結果
リクエストの検証結果に応じて、以下のいずれかの値が指定される。
・SUCCESS：成功
・FAILURE：失敗
検証結果が確定していない場合、または検証結果を取得できなかった場合は、nullが指定される。",string / null,○
resultReason,"検証結果理由
リクエストの検証結果または状態に応じて、以下のいずれかの値が指定される。
・VP_COUNT_EXCEEDED：1つの要求に対する提示数の超過
・LEGACY_VCT_INTEGRITY：旧形式SD-JWTのvct#integrity未設定
・POLICY_FAILED：検証ルールによる検証失敗
・SESSION_NOT_FOUND：Verification Session取得不能
・PROCESSING_TIMEOUT：検証処理タイムアウト
検証結果理由が存在しない場合は、nullが指定される。",string / null,○
expiresAt,"リクエスト有効期限（Unixエポックミリ秒）
リクエスト発行時に設定された有効期限が指定される。",integer,○
createDate,"リクエスト発行日時（Unixエポック秒）
対象リクエストの発行日時が指定される。",integer,○
description,"テンプレート説明
リクエスト発行時に使用したテンプレートの説明が指定される。
テンプレートの説明が設定されていない場合は、nullが指定される。",string / null,○
credentialTypes,"証明書種別一覧
リクエスト発行時に指定された証明書種別の一覧が指定される。
証明書種別情報が存在しない場合は、空配列が指定される。",Array<string>,○
dcql,"提示条件（DCQL）
リクエスト発行時に使用した提示条件のJSON情報が指定される。
提示条件が存在しない場合は、nullが指定される。",object / null,○
policies,"検証ルール（Policies）
リクエスト発行時に使用した検証ルールのJSON情報が指定される。
検証ルールが存在しない場合は、nullが指定される。",object / null,○
verifyResult,"検証結果詳細情報
リクエスト状態が「PRESENTED」の場合のみ設定される。
検証ルールに含まれる認証情報を除いた、提示情報、証明書情報及び検証ルールごとの検証結果を含むJSON情報が指定される。",object,－
