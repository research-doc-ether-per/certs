'use strict'

const log4js = require('log4js')
const {
  setLogger,
  runJsonMigration,
} = require('./services/json_migration_service')
const issuer2Service = require('./services/waltid/issuer2-service')
let log4jsConfig = require('../config/log4js.json')

// ==================================================
// Logger
// ==================================================

const fileName = 'migrate_vc_info'
log4jsConfig.appenders.file.filename = `../logs/${fileName}.log`
log4js.configure(log4jsConfig)
const logger = log4js.getLogger(fileName)

setLogger(logger)
issuer2Service.setLogger(logger)

// 証明書フォーマット（walt.id v0.15.1）
const FORMAT_TYPES = {
  VC_SD_JWT: 'vc+sd-jwt',
  VC_JWT: 'jwt_vc_json',
}

// 認可方式（walt.id v0.15.1）
const AUTH_METHOD_TYPES = {
  // 事前認可コード
  PRE_AUTHORIZED: 'PRE_AUTHORIZED',
  // 認可コード
  PWD: 'PWD',
}

/**
 * Cloud Walletの認可方式をwalt.id形式に変換する。
 *
 * @param {string} authenticationMethod 認可方式
 * @returns {string} 変換後の認可方式
 */
const convertToWaltidAuthMethod = (authenticationMethod) => {
  switch (authenticationMethod?.toUpperCase()) {
    case AUTH_METHOD_TYPES.PRE_AUTHORIZED:
      return issuer2Service.AUTH_METHOD.PRE_AUTHORIZED

    case AUTH_METHOD_TYPES.PWD:
      return issuer2Service.AUTH_METHOD.AUTHORIZATION_CODE

    default:
      throw new Error('Unsupported authentication method.')
  }
}

/**
 * vc_infoの変換処理。
 *
 * @param {Object} value 変換対象のJSONデータ
 * @param {Object} context 移行対象情報
 * @param {Object} row DBから取得したレコード情報
 * @returns {Promise<Object>} 変換後のJSONデータ
 */
const transform = async (value, context, row) => {
  logger.debug('*** transform start ***')

  try {
    logger.debug('target : ', context)
    logger.debug('value : ', JSON.stringify(value, null, 2))

    // Credential Offer URLが発行済みの場合はスキップする。
    if (row.credential_offer_url !== null) {
      logger.debug(
        'Credential Offer URL already exists. Skip migration.'
      )
      return value
    }

    // 既に変換済みのデータは処理しない。
    if (!value?.credentialConfigurationId) {
      logger.debug(
        'Credential Configuration ID is missing. Skip migration.'
      )
      return value
    }

    let credentialConfigurationId =
      value.credentialConfigurationId

    // 変換前の証明書フォーマットを確認する。
    const isSdJwt = credentialConfigurationId.endsWith(
      `_${FORMAT_TYPES.VC_SD_JWT}`
    )

    // SD-JWTの証明書フォーマットを変換する。
    if (isSdJwt) {
      credentialConfigurationId =
        credentialConfigurationId.replace(
          `_${FORMAT_TYPES.VC_SD_JWT}`,
          `_${issuer2Service.CREDENTIAL_FORMAT.SD_JWT_VC}`
        )
    }

    // Credential Profileを取得する。
    const profile =
      await issuer2Service.getCredentialProfileByConfigurationId(
        credentialConfigurationId
      )

    logger.debug(
      'profile : ',
      JSON.stringify(profile, null, 2)
    )

    if (!profile) {
      throw new Error('Credential Profile not found.')
    }

    // マッピング情報を取得する。
    const mapping = { ...profile.mapping }

    // 発行日時及び有効期限のマッピング情報を削除する。
    delete mapping.issuanceDate
    delete mapping.expirationDate

    // VC情報を生成する。
    const result = {
      profileId: profile.profileId,

      authMethod: convertToWaltidAuthMethod(
        value.authenticationMethod
      ),

      valueMode:
        issuer2Service.CREDENTIAL_OFFER_VALUE_MODES.BY_REFERENCE,

      mapping,

      credentialData: {
        issuer: profile.credentialData.issuer,

        ...(value.credentialData.type
          ? { type: value.credentialData.type }
          : {}),

        ...(value.credentialData['@context']
          ? { '@context': value.credentialData['@context'] }
          : {}),

        credentialSubject: {
          id: profile.credentialData.id,
          ...value.credentialData.credentialSubject,
        },

        ...(value.credentialData.issuanceDate
          ? {
              issuanceDate:
                value.credentialData.issuanceDate,
            }
          : {}),

        ...(value.credentialData.expirationDate
          ? {
              expirationDate:
                value.credentialData.expirationDate,
            }
          : {}),
      },

      ...(isSdJwt
        ? {
            selectiveDisclosure:
              value.selectiveDisclosure,
          }
        : {}),
    }

    logger.debug(
      'result : ',
      JSON.stringify(result, null, 2)
    )

    return result
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('*** transform end ***')
  }
}

runJsonMigration('vc_info', transform).catch((error) => {
  logger.error('MIGRATION FAILED:', error.message)
  process.exitCode = 1
})
