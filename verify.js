// Presentation Request状態検索条件
const PRESENTATION_REQUEST_SEARCH_STATUS = Object.freeze({
  ALL: 'ALL',
  UNPRESENTED: 'UNPRESENTED',
  PRESENTED: 'PRESENTED',
  EXPIRED: 'EXPIRED'
})

// Presentation Request状態検索条件マッピング
const PRESENTATION_REQUEST_SEARCH_STATUS_MAP = Object.freeze({
  [PRESENTATION_REQUEST_SEARCH_STATUS.UNPRESENTED]: Object.freeze([
    PRESENTATION_REQUEST_STATUS.UNPRESENTED,
    PRESENTATION_REQUEST_STATUS.PRESENTING
  ]),
  [PRESENTATION_REQUEST_SEARCH_STATUS.PRESENTED]: Object.freeze([
    PRESENTATION_REQUEST_STATUS.PRESENTED
  ]),
  [PRESENTATION_REQUEST_SEARCH_STATUS.EXPIRED]: Object.freeze([
    PRESENTATION_REQUEST_STATUS.EXPIRED,
    PRESENTATION_REQUEST_STATUS.LOST
  ])
})


PRESENTATION_REQUEST_SEARCH_STATUS,
PRESENTATION_REQUEST_SEARCH_STATUS_MAP,


  const {
  PRESENTATION_REQUEST_STATUS,
  PRESENTATION_REQUEST_SEARCH_STATUS,
  PRESENTATION_REQUEST_SEARCH_STATUS_MAP
} = require('../../constants/credentialConstants')


  // VP情報取得用共通SQL
const VERIFIABLE_PRESENTATION_SELECT_SQL = `
  SELECT
    prs.session_id,
    prs.request_id,
    prs.group_id,
    prs.flow,
    prs.presenter_did,
    prs.status,
    prs.result,
    prs.result_reason,
    prs.expires_at,
    prs.create_date,
    COALESCE(
      pru.vp_definition_name,
      opru.vp_definition_name
    ) AS vp_definition_name,
    COALESCE(
      pru.vp_info,
      opru.vp_info
    ) AS vp_info,
    COALESCE(
      pru.credential_types,
      opru.credential_types
    ) AS credential_types,
    opru.issued_by_user_id
  FROM presentation_request_status AS prs
  LEFT JOIN presentation_request_url AS pru
    ON prs.flow = 'individual'
    AND prs.request_id = pru.id
    AND prs.group_id = pru.group_id
  LEFT JOIN org_presentation_request_url AS opru
    ON prs.flow = 'org'
    AND prs.request_id = opru.id
    AND prs.group_id = opru.group_id
`

/**
 * JSON形式の情報を取得する
 *
 * @param {string|Object|null} data JSON情報
 * @returns {Object|null} JSON情報
 */
const parsePresentationJson = (data) => {
  if (data === null || data === undefined) {
    return null
  }

  return typeof data === 'string'
    ? JSON.parse(data)
    : data
}

/**
 * VP基本情報を生成する
 *
 * @param {Object} data DB取得情報
 * @param {Object} vpInfo リクエスト発行時の情報
 * @returns {Object} VP基本情報
 */
const createVerifiablePresentationResponse = (
  data,
  vpInfo = {}
) => {
  return {
    sessionId: data.sessionId,
    requestId: data.requestId,
    flow: data.flow,
    vpDefinitionName: data.vpDefinitionName,
    issuedBy: vpInfo.issuedBy ?? data.issuedByUserId ?? null,
    presenterDid: data.presenterDid,
    status: data.status,
    result: data.result,
    resultReason: data.resultReason,
    expiresAt: Number(data.expiresAt),
    createDate: data.createDate
  }
}

/**
 * VP一覧取得用の検索条件を生成する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} [params.status] リクエスト状態
 * @param {string} [params.keyword] 検索キーワード
 * @returns {Object} 検索条件及びパラメータ
 */
const createVerifiablePresentationSearchCondition = (params) => {
  const {
    groupId,
    status = PRESENTATION_REQUEST_SEARCH_STATUS.ALL,
    keyword
  } = params

  const conditions = [
    'prs.group_id = $1'
  ]

  const values = [groupId]

  // リクエスト状態の検索条件を設定する
  if (status !== PRESENTATION_REQUEST_SEARCH_STATUS.ALL) {
    const statuses = PRESENTATION_REQUEST_SEARCH_STATUS_MAP[status]

    if (!Array.isArray(statuses)) {
      throw new Error('Invalid Presentation Request status.')
    }

    values.push(statuses)

    conditions.push(
      `prs.status = ANY($${values.length}::varchar[])`
    )
  }

  // 検索キーワードの妥当性を確認する
  if (keyword !== undefined && typeof keyword !== 'string') {
    throw new Error('Invalid Presentation Request search keyword.')
  }

  // 検索キーワードの検索条件を設定する
  if (keyword?.trim()) {
    values.push(keyword.trim())

    const index = values.length

    conditions.push(`
      (
        STRPOS(
          LOWER(COALESCE(
            pru.vp_definition_name,
            opru.vp_definition_name,
            ''
          )),
          LOWER($${index})
        ) > 0
        OR STRPOS(
          LOWER(COALESCE(
            pru.vp_info::jsonb ->> 'issuedBy',
            opru.vp_info::jsonb ->> 'issuedBy',
            opru.issued_by_user_id,
            ''
          )),
          LOWER($${index})
        ) > 0
        OR STRPOS(
          LOWER(COALESCE(
            prs.presenter_did,
            ''
          )),
          LOWER($${index})
        ) > 0
      )
    `)
  }

  return {
    conditions,
    values
  }
}

/**
 * VP一覧を取得する
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} [params.status] リクエスト状態
 * @param {string} [params.keyword] 検索キーワード
 * @returns {Promise<Object>} VP一覧
 */
const listVerifiablePresentations = async (params) => {
  logger.debug('*** listVerifiablePresentations start ***')

  const { groupId } = params

  let result = {}

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId)

    // 検索条件を生成する
    const {
      conditions,
      values
    } = createVerifiablePresentationSearchCondition(params)

    // VP一覧を取得する
    const sql = `
      ${VERIFIABLE_PRESENTATION_SELECT_SQL}
      WHERE
        ${conditions.join(' AND ')}
      ORDER BY
        prs.create_date DESC,
        prs.session_id ASC
    `

    const { rows } = await walletDBService.query(
      sql,
      values
    )

    // VP一覧レスポンスを生成する
    const datas = rows.map((data) => {
      const vpInfo = parsePresentationJson(data.vpInfo) || {}

      return createVerifiablePresentationResponse(
        data,
        vpInfo
      )
    })

    result = { list: datas }

    logger.debug('list count: ', datas.length)

    return result
  } catch (error) {
    logger.error('error.code: ', error.code)
    logger.error('error.name: ', error.name)
    throw error
  } finally {
    logger.debug('*** listVerifiablePresentations end ***')
  }
}

/**
 * VP参照サービス
 *
 * @param {Object} params パラメータ
 * @param {string} params.groupId グループID
 * @param {string} params.sessionId Verification Session ID
 * @returns {Promise<Object>} VP詳細情報
 */
const getVerifiablePresentation = async (params) => {
  logger.debug('*** getVerifiablePresentation start ***')

  const {
    groupId,
    sessionId
  } = params

  let result = {}

  try {
    // Verifierが存在するか確認する
    await checkVerifierExists(groupId)

    // VP詳細情報を取得する
    const sql = `
      SELECT
        request_info.*,
        vp.verify_result
      FROM (
        ${VERIFIABLE_PRESENTATION_SELECT_SQL}
        WHERE
          prs.group_id = $1
          AND prs.session_id = $2
      ) AS request_info
      LEFT JOIN vp
        ON request_info.session_id = vp.session_id
        AND request_info.group_id = vp.group_id
        AND request_info.status = $3
    `

    const { rows } = await walletDBService.query(
      sql,
      [
        groupId,
        sessionId,
        PRESENTATION_REQUEST_STATUS.PRESENTED
      ]
    )

    // 対象のリクエストが存在するか確認する
    if (rows.length === 0) {
      const error = new Error('Presentation Request not found.')
      error.code = 'PRESENTATION_REQUEST_NOT_FOUND'
      throw error
    }

    const data = rows[0]

    // リクエスト発行時の情報を取得する
    const vpInfo = parsePresentationJson(data.vpInfo) || {}

    // VP詳細レスポンスの基本情報を生成する
    result = {
      ...createVerifiablePresentationResponse(
        data,
        vpInfo
      ),
      description: vpInfo.description ?? null,
      credentialTypes: data.credentialTypes ?? [],
      dcql: vpInfo.dcql ?? null,
      policies: vpInfo.policies ?? null
    }

    // 提示済みの場合のみ検証結果情報を設定する
    if (
      data.status === PRESENTATION_REQUEST_STATUS.PRESENTED
    ) {
      const verifyResult = parsePresentationJson(
        data.verifyResult
      )

      // 検証結果情報が存在するか確認する
      if (
        !verifyResult ||
        typeof verifyResult !== 'object' ||
        Array.isArray(verifyResult)
      ) {
        throw new Error('VP verification result is not available.')
      }

      // 検証結果情報を設定する
      result.verifyResult = verifyResult
    }

    logger.debug('sessionId: ', sessionId)
    logger.debug('status: ', result.status)

    return result
  } catch (error) {
    logger.error('error.code: ', error.code)
    logger.error('error.name: ', error.name)
    throw error
  } finally {
    logger.debug('*** getVerifiablePresentation end ***')
  }
}

module.exports = {
  issueOrgPresentationRequestURLById,
  registOrgPresentationRequestInfo,
  issuePresentationRequestURLById,
  registPresentationRequestInfo,
  listVerifiablePresentations,
  getVerifiablePresentation
}
