プロパティ,説明,型,必須
id,"Presentation Request ID
Presentation Request URLテーブルのIDが指定される。",string,○
groupId,"グループID
Presentation Requestを発行したVerifierのグループIDが指定される。",string,○
presentationRequestUrl,"Presentation Request URL
発行されたPresentation Request URLが指定される。
Presentation Request URLが設定されていない場合は、nullが指定される。",string / null,○
credentialTypes,"証明書種別
提示対象となる証明書種別の一覧が指定される。",Array<string>,○
vpDefinitionName,"VP定義名
Presentation Request発行時に使用したVP定義名が指定される。
VP定義名が設定されていない場合は、nullが指定される。",string / null,○
vpDefinitionDescription,"VP定義説明
VP定義名が一致し、かつ同一のgroup_idを持つVP定義が存在する場合は、該当するVP定義の説明が指定される。
同一のgroup_idを持つVP定義が存在しない場合のみ、group_idが「all」のVP定義の説明が指定される。
対象のVP定義が存在しない場合、または取得対象のVP定義に説明が設定されていない場合は、nullが指定される。",string / null,○
updateDate,"更新日時
Presentation Request URL情報の最終更新日時がUnixエポック秒で指定される。",integer,○
createDate,"作成日時
Presentation Request URL情報の作成日時がUnixエポック秒で指定される。",integer,○
name,"Verifier名
Presentation Requestを発行したVerifierの名称が指定される。",string,○
targets,"対象者一覧
Presentation Requestの対象者のユーザID一覧が指定される。
重複するユーザIDを除外した一覧が指定される。",Array<string>,○
  

指定されたグループID及びPresentation Request IDに対応するPresentation Request URL情報を取得する。

—————————————————

Presentation Request URLテーブル及び関連テーブルからPresentation Request URL情報を取得する。

■検索対象テーブル
・presentation_request_url：Presentation Request URLテーブル
・verifier：Verifier情報テーブル
・presentation_request_url_user：Presentation Request URL対象者テーブル
・vp_definitions：VP定義管理テーブル

■結合条件（内部結合：Verifier情報テーブル）
・presentation_request_url.group_id = verifier.group_id

■結合条件（内部結合：Presentation Request URL対象者テーブル）
・presentation_request_url.id = presentation_request_url_user.request_id

■結合条件（左外部結合：同一グループのVP定義）
・presentation_request_url.vp_definition_name = vp_definitions.name
・presentation_request_url.group_id = vp_definitions.group_id

■結合条件（左外部結合：共通のVP定義）
・presentation_request_url.vp_definition_name = vp_definitions.name
・vp_definitions.group_id = 「all」
・同一グループのVP定義が存在しないこと（同一グループのVP定義のidがNULLであること）

■検索条件
・presentation_request_url.group_id：リクエストパラメータのgroupId
・presentation_request_url.id：リクエストパラメータのrequestId

■取得情報
・presentation_request_url.id：Presentation Request ID
・presentation_request_url.group_id：グループID
・presentation_request_url.presentation_request_url：Presentation Request URL
・presentation_request_url.credential_types：証明書種別
・presentation_request_url.vp_definition_name：VP定義名
・presentation_request_url.create_date：作成日時
・presentation_request_url.update_date：更新日時
・verifier.name：Verifier名
・presentation_request_url_user.user_id：対象者のユーザID
・vp_definitions.description：VP定義説明

VP定義説明を取得する際は、Presentation Request URLテーブルのvp_definition_nameと一致するnameを持つVP定義を対象とし、以下の優先順位で取得する。
・Presentation Request URLテーブルのgroup_idと同一のgroup_idを持つVP定義が存在する場合は、該当するVP定義のdescriptionを取得する。
・同一のgroup_idを持つVP定義が存在しない場合のみ、group_idが「all」のVP定義のdescriptionを取得する。
・いずれのVP定義も存在しない場合は、VP定義説明としてnullを取得する。

同一のgroup_idを持つVP定義が存在する場合は、descriptionがNULLであっても、group_idが「all」のVP定義は取得しない。

—————————————————

取得した情報からPresentation Request URL詳細レスポンス情報を生成する。

取得した先頭データからPresentation Request URLの基本情報を生成する。

■レスポンス情報
・id：Presentation Request ID
・groupId：グループID
・presentationRequestUrl：Presentation Request URL
・credentialTypes：証明書種別
・vpDefinitionName：VP定義名
・vpDefinitionDescription：VP定義説明
・updateDate：更新日時
・createDate：作成日時
・name：Verifier名
・targets：対象者のユーザID一覧

取得したVP定義説明をvpDefinitionDescriptionに設定する。

取得した全データから対象者のユーザIDを取得し、重複を除外してtargetsに設定する。

対象者のユーザIDが存在しない場合は、該当するデータをtargetsに設定しない。

取得したデータが存在しない場合は、空のオブジェクトを設定する。

—————————————————

生成したPresentation Request URL詳細レスポンス情報を返却する。






プロパティ,説明,型,必須
id,"Presentation Request ID
組織Presentation Request URLテーブルのIDが指定される。",string,○
groupId,"グループID
Presentation Requestを発行したVerifierのグループIDが指定される。",string,○
presentationRequestUrl,"Presentation Request URL
発行されたPresentation Request URLが指定される。
Presentation Request URLが設定されていない場合は、nullが指定される。",string / null,○
credentialTypes,"証明書種別
提示対象となる証明書種別の一覧が指定される。",Array<string>,○
vpDefinitionName,"VP定義名
Presentation Request発行時に使用したVP定義名が指定される。
VP定義名が設定されていない場合は、nullが指定される。",string / null,○
vpDefinitionDescription,"VP定義説明
VP定義名が一致し、かつ同一のgroup_idを持つVP定義が存在する場合は、該当するVP定義の説明が指定される。
同一のgroup_idを持つVP定義が存在しない場合のみ、group_idが「all」のVP定義の説明が指定される。
対象のVP定義が存在しない場合、または取得対象のVP定義に説明が設定されていない場合は、nullが指定される。",string / null,○
issuedByUserId,"発行者のユーザID
Presentation Requestを発行したユーザのIDが指定される。
発行者のユーザIDが設定されていない場合は、nullが指定される。",string / null,○
updateDate,"更新日時
組織Presentation Request URL情報の最終更新日時がUnixエポック秒で指定される。",integer,○
createDate,"作成日時
組織Presentation Request URL情報の作成日時がUnixエポック秒で指定される。",integer,○
name,"Verifier名
Presentation Requestを発行したVerifierの名称が指定される。",string,○
targets,"対象組織一覧
Presentation Requestの対象組織のWallet DID一覧が指定される。
重複するWallet DIDを除外した一覧が指定される。",Array<string>,○




指定されたグループID及びPresentation Request IDに対応する組織Presentation Request URL情報を取得する。

—————————————————

組織Presentation Request URLテーブル及び関連テーブルから組織Presentation Request URL情報を取得する。

■検索対象テーブル
・org_presentation_request_url：組織Presentation Request URLテーブル
・verifier：Verifier情報テーブル
・org_presentation_request_url_user：組織Presentation Request URL対象者テーブル
・vp_definitions：VP定義管理テーブル

■結合条件（内部結合：Verifier情報テーブル）
・org_presentation_request_url.group_id = verifier.group_id

■結合条件（内部結合：組織Presentation Request URL対象者テーブル）
・org_presentation_request_url.id = org_presentation_request_url_user.request_id

■結合条件（左外部結合：同一グループのVP定義）
・org_presentation_request_url.vp_definition_name = vp_definitions.name
・org_presentation_request_url.group_id = vp_definitions.group_id

■結合条件（左外部結合：共通のVP定義）
・org_presentation_request_url.vp_definition_name = vp_definitions.name
・vp_definitions.group_id = 「all」
・同一グループのVP定義が存在しないこと（同一グループのVP定義のidがNULLであること）

■検索条件
・org_presentation_request_url.group_id：リクエストパラメータのgroupId
・org_presentation_request_url.id：リクエストパラメータのrequestId

■取得情報
・org_presentation_request_url.id：Presentation Request ID
・org_presentation_request_url.group_id：グループID
・org_presentation_request_url.presentation_request_url：Presentation Request URL
・org_presentation_request_url.credential_types：証明書種別
・org_presentation_request_url.vp_definition_name：VP定義名
・org_presentation_request_url.issued_by_user_id：発行者のユーザID
・org_presentation_request_url.create_date：作成日時
・org_presentation_request_url.update_date：更新日時
・verifier.name：Verifier名
・org_presentation_request_url_user.org_wallet_did：対象組織のWallet DID
・vp_definitions.description：VP定義説明

VP定義説明を取得する際は、組織Presentation Request URLテーブルのvp_definition_nameと一致するnameを持つVP定義を対象とし、以下の優先順位で取得する。
・組織Presentation Request URLテーブルのgroup_idと同一のgroup_idを持つVP定義が存在する場合は、該当するVP定義のdescriptionを取得する。
・同一のgroup_idを持つVP定義が存在しない場合のみ、group_idが「all」のVP定義のdescriptionを取得する。
・いずれのVP定義も存在しない場合は、VP定義説明としてnullを取得する。

同一のgroup_idを持つVP定義が存在する場合は、descriptionがNULLであっても、group_idが「all」のVP定義は取得しない。

—————————————————

取得した情報から組織Presentation Request URL詳細レスポンス情報を生成する。

取得した先頭データから組織Presentation Request URLの基本情報を生成する。

■レスポンス情報
・id：Presentation Request ID
・groupId：グループID
・presentationRequestUrl：Presentation Request URL
・credentialTypes：証明書種別
・vpDefinitionName：VP定義名
・vpDefinitionDescription：VP定義説明
・issuedByUserId：発行者のユーザID
・updateDate：更新日時
・createDate：作成日時
・name：Verifier名
・targets：対象組織のWallet DID一覧

取得したVP定義説明をvpDefinitionDescriptionに設定する。

取得した発行者のユーザIDをissuedByUserIdに設定する。

取得した全データから対象組織のWallet DIDを取得し、重複を除外してtargetsに設定する。

対象組織のWallet DIDが存在しない場合は、該当するデータをtargetsに設定しない。

取得したデータが存在しない場合は、空のオブジェクトを設定する。

—————————————————

生成した組織Presentation Request URL詳細レスポンス情報を返却する。




