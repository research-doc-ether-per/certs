# Cloud Wallet DB Migration Tool

Cloud Wallet の PostgreSQL に保存されているデータを、walt.id v1.0.0 に対応した形式へ移行するためのツールです。

## 1. 構成

```text
cloud-wallet-db-migration/
├── config/
│   ├── config.json
│   ├── db.json
│   └── waltid.json
├── services/
│   ├── json_migration_service.js
│   ├── postgres_service.js
│   └── waltid/
│       ├── fetch-service.js
│       └── issuer2-service.js
├── migrate_format.js
├── migrate_authType.js
├── migrate_vc_info.js
├── migrate_vp_info.js
├── migrate_fields.js
├── migrate_wallet_data.js
└── README.md
```

| ファイル | 内容 |
| --- | --- |
| `config/config.json` | 移行対象のテーブル名、列名、変換ルール、参照テーブルおよび更新条件を定義します。 |
| `config/db.json` | PostgreSQL の接続情報を定義します。 |
| `config/waltid.json` | walt.id v1.0.0 の接続先情報を定義します。 |
| `services/postgres_service.js` | DB 接続、SQL 実行、トランザクション管理、通常列の値の更新・件数集計、JSON/TEXT 列の取得および単一列・複数列の更新を行います。 |
| `services/json_migration_service.js` | JSON/TEXT 列の値の解析、参照テーブルのデータ取得、更新条件の確認、変換前後の比較および変更がある場合の更新処理を行います。 |
| `services/waltid/fetch-service.js` | walt.id API への HTTP リクエストを共通化します。リクエスト送信、レスポンス取得、およびエラー処理を行います。 |
| `services/waltid/issuer2-service.js` | walt.id Issuer2 API を利用するための処理を提供します。Credential Profile の取得など、`vc_info` 移行時に必要な Issuer2 関連処理を行います。 |
| `migrate_format.js` | `format` 列の値を移行します。 |
| `migrate_authType.js` | `auth_type` 列の値を移行します。 |
| `migrate_vc_info.js` | Credential Offer URL が未発行のレコードを対象に、walt.id Issuer2 の Credential Profile を参照し、`vc_info` 列の値を移行します。 |
| `migrate_vp_info.js` | Presentation Request URL が未発行のレコードを対象に、`vp_definitions` を参照し、`vp_info`、`credential_types` および `vp_definition_name` 列の値を移行します。 |
| `migrate_fields.js` | `credential_formats.fields` などの値を取得・解析し、必要に応じて移行します。 |
| `migrate_wallet_data.js` | Account・Wallet・DID 関連情報を walt.id から Cloud Wallet へ移行し、`priv_wallets` の構造変更および関連データの移行を行います。 |
| `README.md` | 本 Migration ツールの構成、設定、実行方法、および各 Migration 処理の仕様を記載します。 |

## 2. 設定

### 2.1 `config/db.json`

PostgreSQL の接続情報を設定します。

```json
{
  "cloudWallet": {
    "host": "localhost",
    "port": 5433,
    "user": "wallet",
    "password": "wallet",
    "database": "wallet",
    "schema": "public",
    "ssl": false
  },
  "waltId_0151": {
    "host": "localhost",
    "port": 5432,
    "user": "waltid",
    "password": "waltid",
    "database": "waltid_v0151_source",
    "schema": "public",
    "ssl": false
  }
}
```

- `cloudWallet`：Cloud Wallet のデータベース接続情報
- `waltId_0151`：walt.id v0.15.1 のデータベース接続情報

接続情報は実行環境に合わせて設定してください。

### 2.2 `config/config.json` の共通設定

各移行処理の `tables` に、対象のテーブル名と列名を指定します。

必要に応じて、変換ルール、参照テーブル、更新対象列および更新条件を指定します。

```json
{
  "tables": [
    {
      "name": "add_cert",
      "column": "format"
    }
  ]
}
```

| 項目 | 説明 |
| --- | --- |
| `tables` | 移行対象のテーブルと列を定義します。複数指定した場合は、定義順に処理します。 |
| `name` | 対象テーブル名を指定します。 |
| `column` | 移行対象列を指定します。複数列更新時は、JSON/TEXT の解析対象列を指定します。 |
| `values` | 移行処理で使用する変換ルールおよび設定値を定義します。 |
| `reference` | 参照テーブルを指定します。指定した場合は、移行処理の開始時に参照テーブルの全レコードを取得します。 |
| `reference.name` | 参照テーブル名を指定します。 |
| `updateColumns` | 複数列更新時の更新対象列を指定します。指定しない場合は、`column` に指定された列のみを更新します。 |
| `whereNull` | 更新条件として、値が NULL である必要がある列を指定します。複数指定した場合は、すべての条件を満たすレコードを更新対象とします。 |

`format` および `authType` の `values` には、変換が必要な値のみを定義します。すでに移行後の形式になっている値を定義する必要はありません。

通常列の移行処理では、指定したテーブルまたは列が存在しない場合、エラーとします。

JSON/TEXT 列の移行処理では、対象テーブルまたは `column` に指定された列が存在しない場合、`SKIP` を表示して処理を継続します。

複数列更新時に、`updateColumns` または `whereNull` に指定された列が存在しない場合は、エラーとします。

`reference`、`updateColumns` および `whereNull` は、JSON/TEXT 列の移行処理で使用する任意の設定項目です。

複数列更新時は、変更された列のみを同一の UPDATE 文で更新します。

### 2.3 `config/waltid.json` の設定

walt.id v1.0.0 の接続先情報を設定します。

```json
{
  "issuer2": "http://10.0.2.15:7005",
  "verifier2": "http://10.0.2.15:7004",
  "wallet2": "http://127.0.0.1:7006"
}
```

## 3. マイグレーション対象

### 3.1 Account / Wallet / DID Migration

walt.id v0.15.1 の Wallet 情報および DID エイリアス情報を Cloud Wallet DB に移行します。

#### 3.1.1 移行対象

| 移行元（walt.id DB） | 移行先（Cloud Wallet DB） | 移行内容 |
| --- | --- | --- |
| `wallets` | `wallet_aliases` | Wallet ID、Wallet 名、作成日時 |
| `wallet_dids` | `did_aliases` | Wallet ID、DID、エイリアス、作成日時 |

##### 3.1.1.1 wallet_aliases

| カラム | データ型 | 説明 |
| --- | --- | --- |
| `waltid_wallet_id` | VARCHAR(128) NOT NULL | walt.id の Wallet ID（主キー） |
| `wallet_name` | VARCHAR(128) | Wallet 名 |
| `created_on` | TIMESTAMP | 作成日時 |

##### 3.1.1.2 did_aliases

| カラム | データ型 | 説明 |
| --- | --- | --- |
| `waltid_wallet_id` | VARCHAR(128) NOT NULL | walt.id の Wallet ID（複合主キー） |
| `did` | VARCHAR(1024) NOT NULL | DID（複合主キー） |
| `alias` | VARCHAR(1024) NOT NULL | DID エイリアス |
| `key_id` | VARCHAR(512) NOT NULL | DID に関連付けられた Key ID |
| `created_on` | TIMESTAMP | 作成日時 |

既存の `priv_wallets` テーブルは移行対象外です。`waltid_wallet` カラムを使用して、walt.id DB の Wallet ID との整合性を確認します。

#### 3.1.2 確認内容

移行処理では、以下を確認します。

1. 移行元テーブルの必須カラムが存在すること。
2. Wallet ID および Wallet と DID の組み合わせに重複がないこと。
3. `wallet_dids` の Wallet ID が `wallets` に存在すること。
4. `priv_wallets.waltid_wallet` が移行元の Wallet ID に存在すること。
5. 移行先テーブルのカラム定義と主キーが正しいこと。
6. 移行元と移行先の Wallet 名、DID エイリアスおよび日時が一致すること。

#### 3.1.3 注意事項

- 実行前に Cloud Wallet DB のバックアップを取得してください。
- `priv_wallets.waltid_wallet` は `VARCHAR(128) NOT NULL` としてください。
- `wallet_aliases` と `did_aliases` の Wallet ID カラム名は `waltid_wallet_id` を使用します。
- 移行先テーブルが存在しない場合は自動作成します。
- 既存テーブルのカラム名やデータ型は自動変更しません。
- 移行先に存在するデータのうち、移行元に存在しないレコードは削除しません。

### 3.2 `format`

`format.tables` に、Format の移行対象となるテーブルと列を指定します。

```json
"format": {
  "tables": [
    { "name": "credential_formats", "column": "format" },
    { "name": "add_cert", "column": "format" },
    { "name": "org_add_cert", "column": "format" }
  ],
  "values": {
    "vc+sd-jwt": "dc+sd-jwt"
  }
}
```

#### 3.2.1 変換ルール

- `vc+sd-jwt` を `dc+sd-jwt` に変換します。
- `format` の変換では大文字・小文字を区別し、`values` に定義された値と完全一致する場合のみ変換します。
- `jwt_vc_json`、`dc+sd-jwt` など、変換対象に該当しない値は変更しません。
- `null`、空文字、`all`（大文字・小文字の違いを含む）は変更しません。
- 本処理では列に保存されているデータのみを更新し、DB の `DEFAULT` 定義は変更しません。

#### 3.2.2 注意事項

`credential_formats` テーブルでは、PRIMARY KEY に `format` が含まれています。

変換後の値が既存レコードの PRIMARY KEY と重複する場合、PostgreSQL でエラーが発生し、実行中のトランザクションを ROLLBACK します。

### 3.3 `authType`

`authType.tables` に、認証方式の移行対象となるテーブルと列を指定します。

```json
"authType": {
  "tables": [
    { "name": "credential_formats", "column": "auth_type" },
    { "name": "add_cert", "column": "auth_type" },
    { "name": "org_add_cert", "column": "auth_type" }
  ],
  "values": {
    "pre_authorized": "PRE_AUTHORIZED",
    "pre_authorize": "PRE_AUTHORIZED",
    "pwd": "AUTHORIZED"
  }
}
```

#### 3.3.1 変換ルール

`authType` の変換では大文字・小文字を区別せず、対象の値を指定された形式に統一します。

| 変換前の値 | 変換後の値 |
| --- | --- |
| `pre_authorized` / `PRE_AUTHORIZED` / `Pre_Authorized` | `PRE_AUTHORIZED` |
| `pre_authorize` / `PRE_AUTHORIZE` / `Pre_Authorize` | `PRE_AUTHORIZED` |
| `pwd` / `PWD` / `Pwd` | `AUTHORIZED` |
| `authorized` / `AUTHORIZED` / `Authorized` | `AUTHORIZED` |

- `null`、空文字、`all`（大文字・小文字の違いを含む）は変更しません。
- 変換ルールおよび変換後の認証方式のいずれにも一致しない値は変更しません。
- 変換対象外の値は、実行結果の `other` に集計します。
- DB の `DEFAULT` 定義は変更しません。

#### 3.3.2 注意事項

旧バージョンの `PWD` と、walt.id v1.0.0 の `AUTHORIZED` は認証方式として必ずしも同等ではありません。

実行前に、対象となる発行フローが新しい認証方式に対応していることを確認してください。

### 3.4 `fields`

`fields.tables` に、証明書フィールド定義の移行対象となるテーブルと列を指定します。

```json
"fields": {
  "tables": [
    { "name": "credential_formats", "column": "fields" }
  ],
  "values": {
    "credentialSubject": {
      "credentialInformation": {
        "showInDetail": true,
        "showInIssue": true
      }
    },
    "issuanceDate": {
      "type": "datetime",
      "required": false,
      "showInDetail": true,
      "showInIssue": false,
      "issueFormat": "YYYY/MM/DD",
      "format": "YYYY/MM/DD HH:mm:ss"
    },
    "expirationDate": {
      "type": "datetime",
      "required": false,
      "showInDetail": true,
      "showInIssue": true,
      "issueFormat": "YYYY/MM/DD",
      "format": "YYYY/MM/DD HH:mm:ss"
    }
  }
}
```

#### 3.4.1 変換ルール

- 取得した JSON データの `fields` 配列を、オブジェクト形式に変換します。
- `fields` 配列の各項目について、`key` をフィールド名として使用し、`key` 以外の属性を保持します。
- `fields.values.credentialSubject` の設定に応じて、以下の処理を行います。
  - 子項目（例：`credentialInformation`）が定義されている場合は、その子項目の配下にすべてのフィールドを設定します。
  - 子項目が定義されていない場合は、`credentialSubject` の直下にすべてのフィールドを設定します。
- 各フィールドに、設定ファイルで指定された `showInDetail` と `showInIssue` を追加します。
- `credentialSubject` と同じ階層に、`fields.values` で定義された `issuanceDate` と `expirationDate` を追加します。
- 変換後のデータを `fields` に設定します。
- 変換前後の JSON データに変更がある場合のみ DB を更新します。変更がない場合は更新しません。

#### 3.4.2 変換後の構造例

```json
{
  "fields": {
    "credentialSubject": {
      "credentialInformation": {
        "certExplanation": {
          "type": "text",
          "required": false,
          "length": {
            "min": 0,
            "max": 100
          },
          "isDisclosure": true,
          "showInDetail": true,
          "showInIssue": true
        },
        "organization": {
          "type": "text",
          "required": true,
          "length": {
            "min": 1,
            "max": 100
          },
          "isDisclosure": true,
          "showInDetail": true,
          "showInIssue": true
        },
        "issuedAt": {
          "type": "datetime",
          "required": true,
          "format": "YYYY/MM/DD",
          "isDisclosure": true,
          "showInDetail": true,
          "showInIssue": true
        }
      }
    },
    "issuanceDate": {
      "type": "datetime",
      "required": false,
      "showInDetail": true,
      "showInIssue": false,
      "issueFormat": "YYYY/MM/DD",
      "format": "YYYY/MM/DD HH:mm:ss"
    },
    "expirationDate": {
      "type": "datetime",
      "required": false,
      "showInDetail": true,
      "showInIssue": true,
      "issueFormat": "YYYY/MM/DD",
      "format": "YYYY/MM/DD HH:mm:ss"
    }
  }
}
```

`credentialSubject` に子項目が定義されていない場合は、`name` や `address` などのフィールドを `credentialSubject` の直下に設定します。

#### 3.4.3 注意事項

- `showInDetail` と `showInIssue` は、`credentialSubject` や `credentialInformation` 自体ではなく、各フィールドに設定します。
- 各フィールドに同名の属性が存在する場合は、設定ファイルの値で上書きします。
- 子項目が複数定義されている場合は、最初の子項目を変換対象とします。
- `fields` が既にオブジェクト形式に変換されている場合は、再変換せずに元のデータを返却します。

### 3.5 `vc_info`

`vc_info.tables` に、Credential Offer 情報の移行対象となるテーブルと列を指定します。

`vc_info` に保存されている旧バージョン（walt.id v0.15.1）のデータを、walt.id v1.0.0 の Credential Offer 作成用データ形式に変換します。

```json
"vc_info": {
  "tables": [
    { "name": "add_cert", "column": "vc_info" },
    { "name": "org_add_cert", "column": "vc_info" }
  ],
  "whereNull": [
    "credential_offer_url"
  ]
}
```

#### 3.5.1 移行対象

以下のテーブルを移行対象とします。

| 対象テーブル | 更新対象列 | 更新条件 |
| --- | --- | --- |
| `add_cert` | `vc_info` | `credential_offer_url IS NULL` |
| `org_add_cert` | `vc_info` | `credential_offer_url IS NULL` |

Credential Offer URL が未発行のレコードのみを移行対象とします。

以下のレコードは移行対象外とします。

- `credential_offer_url` が NULL 以外のレコード
- `vc_info` が NULL、空文字、または JSON として解析できないレコード
- `vc_info` に `credentialConfigurationId` が存在しないレコード

#### 3.5.2 変換ルール

対象テーブルから `vc_info` を含むレコードの全カラムを取得します。

`vc_info` の JSON データを解析し、取得したレコード情報および Credential Profile を参照して変換します。

1. Credential Configuration ID の変換
   - 移行元データの `credentialConfigurationId` を取得します。
   - 変換前の Credential Configuration ID の末尾が `_vc+sd-jwt` の場合は、SD-JWT の証明書として判定します。
   - Credential Configuration ID の末尾が `_vc+sd-jwt` の場合は、`_dc+sd-jwt` に変換します。
   - その他の Credential Configuration ID は変更しません。

2. Credential Profile の取得
   - 変換後の `credentialConfigurationId` を使用して、walt.id Issuer2 から対応する Credential Profile を取得します。
   - 対応する Credential Profile が存在しない場合は、エラーとします。

3. Mapping の変換
   - 取得した Credential Profile の `mapping` を複製します。
   - 複製した `mapping` から `issuanceDate` および `expirationDate` を削除します。
   - その他の Mapping 情報は保持します。

4. Credential Offer 作成用データの生成
   - 以下の情報を使用して、Credential Offer 作成用データを生成します。

   | 項目 | 設定内容 |
   | --- | --- |
   | `profileId` | 取得した Credential Profile の `profileId` |
   | `authMethod` | 旧認可方式を walt.id v1.0.0 形式に変換した値 |
   | `valueMode` | `BY_REFERENCE` |
   | `mapping` | 変換後の Mapping 情報 |
   | `credentialData` | Credential Profile および移行元データから生成した証明書情報 |
   | `selectiveDisclosure` | SD-JWT の場合のみ、移行元データの値を設定 |

   認可方式は以下のルールに従って変換します。

   | 変換前の値 | 変換後の値 |
   | --- | --- |
   | `PRE_AUTHORIZED` | `PRE_AUTHORIZED` |
   | `PWD` | `AUTHORIZED` |

   - 認可方式の大文字・小文字は区別しません。
   - 上記以外の認可方式が指定されている場合は、エラーとします。
   - Credential Offer URL が未発行のレコードのみを対象とするため、`expiresInSeconds` は設定しません。

5. Credential Data の変換
   - `issuer` には、Credential Profile の `credentialData.issuer` を設定します。
   - 移行元の `credentialData.type` に値が設定されている場合は、`type` を設定します。
   - 移行元の `credentialData.@context` に値が設定されている場合は、`@context` を設定します。
   - `credentialSubject` を以下の形式に変換します。
     - `id` には、Credential Profile の `credentialData.id` を設定します。
     - 移行元の `credentialData.credentialSubject` が存在する場合は、その項目を `credentialSubject` 内に展開します。
     - 移行元の `credentialSubject` に `id` が存在する場合は、移行元の値を優先します。
   - 移行元の `credentialData.issuanceDate` に値が設定されている場合は、`issuanceDate` を設定します。
   - 移行元の `credentialData.expirationDate` に値が設定されている場合は、`expirationDate` を設定します。

6. Selective Disclosure の設定
   - 変換前の Credential Configuration ID の末尾が `_vc+sd-jwt` の場合は、移行元の `selectiveDisclosure` を設定します。
   - その他の証明書フォーマットでは、`selectiveDisclosure` を設定しません。

#### 3.5.3 DB 更新

- 変換後のデータを `vc_info` に設定します。
- 変換前後の JSON データに変更がある場合のみ、DB を更新します。
- 更新対象レコードの特定には、DB の PRIMARY KEY を使用します。
- UPDATE 文の更新条件に `credential_offer_url IS NULL` を指定します。
- UPDATE 実行時に Credential Offer URL が発行済みとなっている場合は、更新しません。
- `vc_info` 以外の列は、本移行処理では更新しません。
- DRY RUN では変換結果を確認し、トランザクションを ROLLBACK します。
- `--apply` を指定した場合は、変更対象のレコードを更新し、正常終了時に COMMIT します。

#### 3.5.4 注意事項

- Credential Profile の取得には、walt.id Issuer2 への接続が必要です。
- 移行処理の実行前に、対応する Credential Profile を walt.id Issuer2 に登録してください。
- Credential Offer URL が発行済みのレコードは移行対象外とします。
- `credentialConfigurationId` が存在しない場合は、元のデータを返却し、変換しません。
- 対応する Credential Profile が取得できない場合はエラーとし、実行中のトランザクションを ROLLBACK します。
- 旧バージョンの `PWD` は、新バージョンの `AUTHORIZED` に変換します。いずれも本システムでは認可コードフローとして扱います。
- Issuer DID および Issuer Key は Credential Profile の設定を使用するため、移行時には上書きしません。
- Credential Status は Data Function Webhook を使用して設定するため、移行時には設定しません。
- Credential Offer の有効期間は移行時には設定せず、Wallet API で Credential Offer を発行する際に設定します。
- 既に新形式へ変換済みのデータは、`credentialConfigurationId` が存在しないため再変換しません。
- 変換前後の JSON データに変更がない場合は、DB を更新しません。

### 3.6 `vp_info`

`vp_info.tables` に、Presentation Request 情報の移行対象となるテーブルと列を指定します。

`vp_definitions` に登録されている VP 定義を参照し、旧バージョン（walt.id v0.15.1）の Presentation Request 情報を、walt.id v1.0.0 に対応したデータ形式に変換します。

```json
"vp_info": {
  "tables": [
    {
      "name": "presentation_request_url",
      "column": "vp_info"
    },
    {
      "name": "org_presentation_request_url",
      "column": "vp_info"
    }
  ],
  "reference": {
    "name": "vp_definitions"
  },
  "updateColumns": [
    "vp_info",
    "credential_types",
    "vp_definition_name"
  ],
  "whereNull": [
    "presentation_request_url"
  ]
}
```

#### 3.6.1 移行対象

以下のテーブルを移行対象とします。

| 対象テーブル | 更新対象列 | 更新条件 |
| --- | --- | --- |
| `presentation_request_url` | `vp_info`、`credential_types`、`vp_definition_name` | `presentation_request_url IS NULL` |
| `org_presentation_request_url` | `vp_info`、`credential_types`、`vp_definition_name` | `presentation_request_url IS NULL` |

Presentation Request URL が未発行のレコードのみを移行対象とします。

Presentation Request URL が発行済みのレコードは移行対象外とします。

#### 3.6.2 参照テーブル

移行処理の開始時に、`reference.name` に指定された参照テーブルの全レコードを取得します。

取得した VP 定義一覧は、各対象テーブルの移行処理で共通して使用します。

| 参照テーブル | 取得情報 |
| --- | --- |
| `vp_definitions` | 全カラム、全レコード |

#### 3.6.3 変換ルール

1. 移行対象レコードの取得
   - 対象テーブルから `vp_info` を含むレコードの全カラムを取得します。
   - `presentation_request_url` が NULL のレコードのみを処理対象とします。
   - `presentation_request_url` が NULL 以外の場合は、処理をスキップします。

2. VP 定義の取得
   - 移行対象レコードの `group_id` および `type` を取得します。
   - 取得済みの `vp_definitions` のデータから、以下の条件に一致する VP 定義を検索します。

   | 移行対象レコード | `vp_definitions` |
   | --- | --- |
   | `group_id` | `group_id` |
   | `type` | `id` |

   - 上記の条件に一致する VP 定義が存在しない場合は、以下の条件で共通 VP 定義を検索します。

   | `vp_definitions` の検索対象列 | 検索条件 |
   | --- | --- |
   | `group_id` | `all` |
   | `id` | 移行対象レコードの `type` |

   - グループ固有の VP 定義が存在する場合は、グループ固有の VP 定義を優先します。
   - グループ固有の VP 定義が存在しない場合は、共通 VP 定義を使用します。
   - グループ固有の VP 定義および共通 VP 定義のいずれも存在しない場合は、WARN ログを出力し、対象レコードの処理をスキップします。
   - 同一優先順位の検索条件に一致する VP 定義が複数存在する場合は、エラーとします。

3. VP 情報の生成
   - 取得した VP 定義の以下の情報を使用して、新しい `vp_info` を生成します。

   | `vp_info` の項目 | 設定内容 |
   | --- | --- |
   | `credential_types` | `vp_definitions.credential_types` |
   | `vc_policies` | `vp_definitions.vc_policies` |
   | `vp_policies` | `vp_definitions.vp_policies` |
   | `specific_vc_policies` | `vp_definitions.specific_vc_policies` |
   | `dcql` | `vp_definitions.dcql` |

   - 旧バージョンの `vp_info` は使用せず、取得した VP 定義の情報から再生成します。
   - 旧バージョンの `request_credentials` など、新形式で使用しない項目は引き継ぎません。

4. 更新対象データの生成
   - 取得した VP 定義および生成した VP 情報を使用して、以下の更新対象データを生成します。

   | 更新対象列 | 設定内容 |
   | --- | --- |
   | `vp_info` | 生成した VP 情報 |
   | `credential_types` | `vp_definitions.credential_types` |
   | `vp_definition_name` | `vp_definitions.name` |

#### 3.6.4 DB 更新

- `updateColumns` に指定された列を更新対象とします。
- 各更新対象列について、変換前後のデータを比較します。
- 変更がある列のみを更新対象とします。
- 複数の列に変更がある場合は、同一の UPDATE 文で更新します。
- 更新対象レコードの特定には、DB の PRIMARY KEY を使用します。
- UPDATE 文の更新条件に `presentation_request_url IS NULL` を指定します。
- UPDATE 実行時に Presentation Request URL が発行済みとなっている場合は、更新しません。
- すべての更新対象列に変更がない場合は、DB を更新しません。
- DRY RUN では変換結果を確認し、トランザクションを ROLLBACK します。
- `--apply` を指定した場合は、変更対象のレコードを更新し、正常終了時に COMMIT します。

#### 3.6.5 注意事項

- 移行処理の実行前に、Cloud Wallet DB の `vp_definitions` に必要な VP 定義を登録してください。
- Presentation Request URL が発行済みのレコードは移行対象外とします。
- VP 定義の検索では、移行対象レコードの `type` と `vp_definitions.id` を比較します。
- グループ固有の VP 定義を優先し、対応する定義が存在しない場合は、`group_id` が `all` の共通 VP 定義を使用します。
- 対応する VP 定義が存在しない場合は、対象レコードを更新しません。
- 同一優先順位の VP 定義が複数存在する場合はエラーとし、実行中のトランザクションを ROLLBACK します。
- 旧バージョンの `vp_info` の内容には依存しないため、NULL、空文字、または JSON として解析できない場合でも、対応する VP 定義が存在すれば変換対象とします。
- `updateColumns` に指定されていない列は、本移行処理では更新しません。
- 複合 PRIMARY KEY にも対応します。
- PRIMARY KEY が定義されていないテーブルは、安全性を確保するため更新処理をエラーとします。
- 変換前後のデータに変更がない場合は、DB を更新しません。

## 4. 実行

### 4.1 マイグレーション前、既存テーブルの構造変更（カラム追加・NOT NULL 制約の解除など）

```bash
docker exec -i -e PGPASSWORD=wallet wallet-db \
  psql -U wallet -d wallet -v ON_ERROR_STOP=1 \
  < ~/workspace/cloudcredentialservice/docker/wallet-db/initdb/03-alter.sql
```

マイグレーションの実行前に、以下を確認してください。

- Cloud Wallet DB のバックアップが取得されていること。
- マイグレーションに必要なカラムの追加およびテーブル構造の変更が完了していること。
- walt.id Issuer2 に、`vc_info` の移行に必要な Credential Profile が登録されていること。
- Cloud Wallet DB の `vp_definitions` に、`vp_info` の移行に必要な VP 定義が登録されていること。

### 4.2 内容確認（DRY RUN）

`--apply` を指定しない場合は DRY RUN として実行します。

変更後の結果を確認できますが、処理終了時に ROLLBACK するため、DB への変更は保存されません。

```bash
cd ~/workspace/cloudcredentialservice/tools/cloud-wallet-db-migration

node migrate_wallet_data.js migrate --dry-run --print-data
node migrate_format.js
node migrate_authType.js
node migrate_fields.js
node migrate_vc_info.js
node migrate_vp_info.js
```

### 4.3 更新（APPLY）

`--apply` を指定すると、データの更新を実行し、正常終了時に COMMIT します。

```bash
cd ~/workspace/cloudcredentialservice/tools/cloud-wallet-db-migration

node migrate_wallet_data.js migrate --apply
node migrate_format.js --apply
node migrate_authType.js --apply
node migrate_fields.js --apply
node migrate_vc_info.js --apply
node migrate_vp_info.js --apply

# 移行結果の確認（Verify）
node migrate_wallet_data.js verify
```

各スクリプトは個別に実行できます。

エラーが発生した場合は、該当スクリプトのトランザクションを ROLLBACK します。

ただし、別のスクリプトですでに COMMIT された更新は取り消されません。

### 4.4 マイグレーション後、既存テーブルの構造変更（カラム追加・NOT NULL 制約の解除など）

```bash
docker exec -i -e PGPASSWORD=wallet wallet-db \
  psql -U wallet -d wallet -v ON_ERROR_STOP=1 \
  < ~/workspace/cloudcredentialservice/docker/wallet-db/initdb/04-alter.sql
```
