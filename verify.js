既存のレスポンスにはrequestIdを含めていないため、記載を削除する必要があります。

vc_policies及びspecific_vc_policiesのデータ形式は、以下の認識でよろしいでしょうか。
{
  "vc_policies": {
    "Awards": [
      {
        "policy": "allowed-issuer",
        "argument": [
          "did:example:issuer"
        ]
      }
    ]
  },
  "specific_vc_policies": {
    "b4d": [
      {
        "policy": "vct-integrity"
      }
    ]
  }
}

/**
 * 現在日時から指定された秒数後の有効期限日時を取得する
 *
 * @param {number} expiresInSeconds 有効期間（秒）
 * @returns {Object} 有効期限情報
 */
const prepareExpirationDate = (expiresInSeconds) => {
  logger.debug('*** prepareExpirationDate start ***')

  try {
    // 有効期間の妥当性をチェックする
    if (!Number.isInteger(expiresInSeconds) || expiresInSeconds <= 0) {
      throw new Error(`Invalid expiresInSeconds: ${expiresInSeconds}`)
    }

    // 現在日時から有効期限日時を算出する
    const expirationDate = dayjs()
      .utc()
      .add(expiresInSeconds, 'second')
      .format(EXPIRATION_DATE_FORMAT)

    // 有効期限日時をUnix Time（ミリ秒）に変換する
    const expiresAt = convertToUnixMilliseconds(expirationDate)

    const result = {
      expirationDate,
      expiresAt,
    }

    logger.debug('result: ', result)

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** prepareExpirationDate end ***')
  }
}

module.exports = {
  convertToUtcUnix,
  validateDatetime,
  isFutureDate,
  convertToUnixMilliseconds,
  isValidExpirationDate,
  isFutureUnixMilliseconds,
  prepareExpirationDate,
}

-- * 提示リクエスト状態テーブル
CREATE TABLE presentation_request_status (
    session_id VARCHAR(128) NOT NULL,
    flow VARCHAR(16) NOT NULL,
    request_id UUID NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    presenter_did TEXT DEFAULT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'UNPRESENTED',
    waltid_status VARCHAR(32) DEFAULT NULL,
    result VARCHAR(16) DEFAULT NULL,
    result_reason VARCHAR(32) DEFAULT NULL,
    expires_at BIGINT NOT NULL,
    last_checked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    last_successful_checked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    processing_since TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    error_count INTEGER NOT NULL DEFAULT 0,
    finished_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    polling_token UUID DEFAULT NULL,
    polling_locked_until TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    target_id VARCHAR(1024) DEFAULT NULL,
    preview_session_id VARCHAR(128) DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id)
);

-- * 提示リクエスト状態テーブルのインデックス
CREATE INDEX idx_prs_polling
    ON presentation_request_status (status, last_checked_at)
    WHERE status IN ('UNPRESENTED', 'PRESENTING');

CREATE INDEX idx_prs_request
    ON presentation_request_status (flow, request_id);

CREATE INDEX idx_prs_group
    ON presentation_request_status (group_id, create_date DESC);

CREATE UNIQUE INDEX uq_prs_preview_session
    ON presentation_request_status (preview_session_id);



-- * 提示リクエスト状態テーブルを追加
CREATE TABLE IF NOT EXISTS presentation_request_status (
    session_id VARCHAR(128) NOT NULL,
    flow VARCHAR(16) NOT NULL,
    request_id UUID NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    presenter_did TEXT DEFAULT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'UNPRESENTED',
    waltid_status VARCHAR(32) DEFAULT NULL,
    result VARCHAR(16) DEFAULT NULL,
    result_reason VARCHAR(32) DEFAULT NULL,
    expires_at BIGINT NOT NULL,
    last_checked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    last_successful_checked_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    processing_since TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    error_count INTEGER NOT NULL DEFAULT 0,
    finished_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    polling_token UUID DEFAULT NULL,
    polling_locked_until TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    target_id VARCHAR(1024) DEFAULT NULL,
    preview_session_id VARCHAR(128) DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id)
);

-- * 提示リクエスト状態テーブルのインデックスを追加
CREATE INDEX IF NOT EXISTS idx_prs_polling
    ON presentation_request_status (status, last_checked_at)
    WHERE status IN ('UNPRESENTED', 'PRESENTING');

CREATE INDEX IF NOT EXISTS idx_prs_request
    ON presentation_request_status (flow, request_id);

CREATE INDEX IF NOT EXISTS idx_prs_group
    ON presentation_request_status (group_id, create_date DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_prs_preview_session
    ON presentation_request_status (preview_session_id);

const {
  keycloak,
  standardVerificationPolicies,
} = require('../../../config/server.json')

/**
 * テンプレート情報を取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.templateId テンプレートID
 * @param {boolean} params.isPublicOnly 公開テンプレートのみ取得するか
 * @returns {Promise<Object>} テンプレート情報
 */
const getVerificationTemplate = async ({
  groupId,
  templateId,
  isPublicOnly = true,
}) => {
  logger.debug('*** getVerificationTemplate start ***')

  try {
    const conditions = {
      id: templateId,
    }

    // 公開テンプレートのみ取得する場合
    if (isPublicOnly) {
      conditions.is_public = true
    }

    // 指定されたグループのテンプレート情報を取得する
    let datas = await walletDBService.select('vp_definitions', {
      ...conditions,
      group_id: groupId,
    })

    // 該当するテンプレートが存在しない場合、
    // 共通テンプレート情報を取得する
    if (datas.length === 0 && groupId !== ALL_SETTING) {
      datas = await walletDBService.select('vp_definitions', {
        ...conditions,
        group_id: ALL_SETTING,
      })
    }

    // 該当するテンプレートが存在しない場合
    if (datas.length === 0) {
      const error = new Error(
        `Template does not exist. templateId: ${templateId}`
      )
      error.code = 'ResourceNotFoundError'
      error.params = [templateId]

      throw error
    }

    return datas[0]
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** getVerificationTemplate end ***')
  }
}

/**
 * Verification Session作成用のDCQLクエリを準備する
 *
 * @param {Object} dcql DCQL定義情報
 * @returns {Object} DCQLクエリ
 */
const prepareDcqlQuery = (dcql = {}) => {
  // 各Credential Queryにmultipleを設定する
  return {
    ...dcql,
    credentials: (dcql.credentials || []).map((credential) => ({
      ...credential,
      multiple: true,
    })),
  }
}

/**
 * Verification Session作成用リクエストデータを生成する
 *
 * @param {Object} params パラメータ
 * @param {Object} params.template テンプレート情報
 * @param {string} params.expirationDate 有効期限日時
 * @returns {Object} Verification Session作成用リクエストデータ
 */
const createVerificationSessionParams = ({
  template,
  expirationDate,
}) => {
  logger.debug('*** createVerificationSessionParams start ***')

  try {
    // DCQLクエリを準備する
    const dcqlQuery = prepareDcqlQuery(template.dcql)

    // Policy情報を準備する
    const policies = prepareVerificationPolicies(
      template,
      dcqlQuery
    )

    // Verification Session作成用リクエストデータを生成する
    const result = {
      flow_type: VERIFICATION_FLOW_TYPES.CROSS_DEVICE,
      core_flow: {
        dcql_query: dcqlQuery,
        policies,
        expiration_date: expirationDate,
      },
    }

    logger.debug('result: ', JSON.stringify(result, null, 2))

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** createVerificationSessionParams end ***')
  }
}

/**
 * Verification Session作成用のPolicy情報を準備する
 *
 * @param {Object} template テンプレート情報
 * @param {Object} dcqlQuery DCQLクエリ
 * @returns {Object} Policy情報
 */
const prepareVerificationPolicies = (template, dcqlQuery) => {
  logger.debug('*** prepareVerificationPolicies start ***')

  try {
    // テンプレートのPolicy情報を取得する
    const {
      vcPolicies = {},
      specificVcPolicies = {},
    } = template

    // 設定ファイルから標準Policy情報を取得する
    const {
      vc_policies: standardVcPolicies,
      vp_policies: standardVpPolicies,
    } = standardVerificationPolicies

    // Policy情報を初期化する
    const policies = {
      vc_policies: [...standardVcPolicies],
      vp_policies: {},
      specific_vc_policies: {},
    }

    // Credential QueryごとにPolicyを設定する
    for (const credential of dcqlQuery.credentials || []) {
      const { id, format } = credential

      // 証明書フォーマットに対応する標準VP Policyを設定する
      if (standardVpPolicies[format]) {
        policies.vp_policies[format] = [
          ...standardVpPolicies[format],
        ]
      }

      // テンプレートのVC Policy及びVC個別Policyを統合する
      const specificPolicies = [
        ...(vcPolicies[id] || []),
        ...(specificVcPolicies[id] || []),
      ]

      // SD-JWTの場合、vct-integrityを追加する
      if (format === WALTID_FORMAT_TYPES.SD_JWT_VC) {
        if (
          !specificPolicies.some(
            (item) => item.policy === 'vct-integrity'
          )
        ) {
          specificPolicies.push({
            policy: 'vct-integrity',
          })
        }
      }

      // VC個別Policyが存在する場合のみ設定する
      if (specificPolicies.length > 0) {
        policies.specific_vc_policies[id] = specificPolicies
      }
    }

    logger.debug('policies: ', JSON.stringify(policies, null, 2))

    return policies
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** prepareVerificationPolicies end ***')
  }
}

/**
 * 提示リクエスト状態情報を登録する
 *
 * @param {Object} client DBクライアント
 * @param {Object} params パラメータ
 * @param {string} params.sessionId 検証セッションID
 * @param {string} params.flow 種別
 * @param {string} params.requestId リクエストID
 * @param {string} params.groupId グループID
 * @param {number} params.expiresAt 検証セッションの有効期限（Unix Time・ミリ秒）
 * @param {string|null} [params.targetId] 対象者
 * @param {string|null} [params.previewSessionId] 使い捨てのセッションID
 * @returns {Promise<Object>} 登録結果
 */
const insertPresentationRequestStatus = async (client, params) => {
  const {
    sessionId,
    flow,
    requestId,
    groupId,
    expiresAt,
    targetId = null,
    previewSessionId = null,
  } = params

  // 提示リクエスト状態テーブルに登録する
  return await walletDBService._insert(
    client,
    'presentation_request_status',
    {
      session_id: sessionId,
      flow,
      request_id: requestId,
      group_id: groupId,
      expires_at: expiresAt,
      target_id: targetId,
      preview_session_id: previewSessionId,
    }
  )
}



const log4js = require('log4js')
const { v4 } = require('uuid')
const walletDBService = require('../postgres/walletDBService')
const verifier2Service = require('../waltid/verifier2Service')
const dateService = require('../dateService')
const {
  checkVerifierExists,
  getVerificationTemplate,
  createVerificationSessionParams,
  insertPresentationRequestStatus,
} = require('./commonVerifierService')

const logger = log4js.getLogger('individualVerifierService')

/**
 * Presentation Request URL発行サービス
 *
 * @param {Object} params パラメータ
 * @returns {Object} Presentation Request URL発行結果
 */
const issuePresentationRequestURL = async (params) => {
  logger.debug('*** issuePresentationRequestURL start ***')
  logger.debug('params: ', JSON.stringify(params, null, 2))

  const {
    groupId,
    templateId,
    targets,
    kcUser,
  } = params

  let result = {}

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId)

    // テンプレート情報を取得する
    const template = await getVerificationTemplate({
      groupId,
      templateId,
      isPublicOnly: true,
    })

    // テンプレートの有効期間から有効期限日時を取得する
    const {
      expirationDate,
      expiresAt: presentationRequestExpiresAt,
    } = dateService.prepareExpirationDate(
      template.expiresInSeconds
    )

    // Verification Session作成用リクエストデータを生成する
    const createSessionParams = createVerificationSessionParams({
      template,
      expirationDate,
    })

    // 発行時のテンプレート情報を保持する
    const vpInfo = {
      templateId: template.id,
      name: template.name,
      description: template.description,
      dcqlQuery: createSessionParams.core_flow.dcql_query,
      policies: createSessionParams.core_flow.policies,
      expiresInSeconds: template.expiresInSeconds,
    }

    // Verification Sessionを作成する
    const verificationSession =
      await verifier2Service.createVerificationSession(
        createSessionParams
      )

    // Verification Session IDを取得する
    const sessionId = verificationSession.sessionId

    if (!sessionId) {
      throw new Error(
        'Verification Session の sessionId が取得できません。'
      )
    }

    // Presentation Request URLを取得する
    const requestUrl =
      verificationSession.bootstrapAuthorizationRequestUrl

    if (!requestUrl) {
      throw new Error(
        'bootstrapAuthorizationRequestUrl が取得できません。'
      )
    }

    let requestId

    // DBトランザクションを開始する
    await walletDBService.withTransaction(async (client) => {
      // Presentation Request URLテーブルに登録する
      const insertResult = await walletDBService._insert(
        client,
        'presentation_request_url',
        {
          id: v4(),
          group_id: groupId,
          vp_info: JSON.stringify(vpInfo),
          presentation_request_session_id: sessionId,
          presentation_request_expires_at:
            presentationRequestExpiresAt,
          presentation_request_url: requestUrl,
          credential_types: null,
          vp_definition_name: template.name,
          template_id: template.id,
          issued_by_user_id: kcUser.preferred_username,
        }
      )

      logger.debug(
        'insertResult: ',
        JSON.stringify(insertResult, null, 2)
      )

      requestId = insertResult?.id

      // Presentation Request URL対象者情報テーブルに登録する
      if (targets && Array.isArray(targets)) {
        for (const target of targets) {
          await walletDBService._insert(
            client,
            'presentation_request_url_user',
            {
              request_id: requestId,
              group_id: groupId,
              user_id: target,
            }
          )
        }
      }

      // 提示リクエスト状態テーブルに登録する
      await insertPresentationRequestStatus(client, {
        sessionId,
        flow: 'individual',
        requestId,
        groupId,
        expiresAt: presentationRequestExpiresAt,
      })
    })

    // レスポンス情報を設定する
    result = {
      url: requestUrl,
      requestId: requestId,
    }

    logger.debug('result: ', JSON.stringify(result, null, 2))

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** issuePresentationRequestURL end ***')
  }
}

module.exports = {
  issuePresentationRequestURL,
}
