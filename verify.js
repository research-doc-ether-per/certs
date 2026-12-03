'use strict'

const log4js = require('log4js')
const {
  setLogger,
  runJsonMigration
} = require('./services/json_migration_service')

let log4jsConfig = require('../config/log4js.json')

// ==================================================
// Logger
// ==================================================

const fileName = 'migrate_vp_info'
log4jsConfig.appenders.file.filename = `../logs/${fileName}.log`
log4js.configure(log4jsConfig)
const logger = log4js.getLogger(fileName)

setLogger(logger)

/**
 * vp_infoの変換処理。
 *
 * @param {Object} value 変換対象のJSONデータ
 * @param {Object} context 移行対象情報
 * @param {Object[]} context.referenceRows VP定義一覧
 * @param {Object} row DBから取得したレコード情報
 * @returns {Promise<Object|null>} 更新対象データ
 */
const transform = async (value, context, row) => {
  logger.debug('*** transform start ***')

  try {
    logger.debug('target : ', {
      table: context.table,
      column: context.column,
      primaryKey: context.primaryKey
    })

    logger.debug('value : ', JSON.stringify(value, null, 2))
    logger.debug('row : ', JSON.stringify(row, null, 2))

    // 提示リクエストURLが発行済みの場合はスキップする
    if (row.presentation_request_url !== null) {
      return null
    }

    // VP定義一覧を取得する
    const vpDefinitions = context.referenceRows ?? []

    // グループID及び証明書種別に一致するVP定義を取得する
    let matchedDefinitions = vpDefinitions.filter(
      (definition) =>
        definition.group_id === row.group_id &&
        definition.id === row.type
    )

    // 対応するVP定義が存在しない場合は共通VP定義を取得する
    if (!matchedDefinitions.length) {
      matchedDefinitions = vpDefinitions.filter(
        (definition) =>
          definition.group_id === 'all' &&
          definition.id === row.type
      )
    }

    // 対応するVP定義が存在しない場合はスキップする
    if (!matchedDefinitions.length) {
      logger.warn(
        `VP definition not found: group_id=${row.group_id}, type=${row.type}`
      )
      return null
    }

    // 複数のVP定義が存在する場合はエラーとする
    if (matchedDefinitions.length > 1) {
      throw new Error(
        `Multiple VP definitions found: group_id=${row.group_id}, type=${row.type}`
      )
    }

    const vpDefinition = matchedDefinitions[0]

    // VP情報を生成する
    const vpInfo = {
      credential_types: vpDefinition.credential_types,
      vc_policies: vpDefinition.vc_policies,
      vp_policies: vpDefinition.vp_policies,
      specific_vc_policies: vpDefinition.specific_vc_policies,
      dcql: vpDefinition.dcql
    }

    // 更新対象データを生成する
    const result = {
      vp_info: vpInfo,
      credential_types: vpDefinition.credential_types,
      vp_definition_name: vpDefinition.name
    }

    logger.debug('result : ', JSON.stringify(result, null, 2))
    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** transform end ***')
  }
}

runJsonMigration('vp_info', transform).catch((error) => {
  logger.error('MIGRATION FAILED:', error.message)
  process.exitCode = 1
})



"vc_info": {
  "tables": [
    { "name": "add_cert", "column": "vc_info" },
    { "name": "org_add_cert", "column": "vc_info" }
  ],
  "whereNull": [
    "credential_offer_url"
  ]
},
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
},
