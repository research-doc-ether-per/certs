/**
 * Credential Offer用のPayloadを準備する
 *
 * @param {Object} params パラメータ
 * @returns {Promise<Object>} Credential Offer用Payload
 */
const prepareCredentialOfferPayload = async ({
  profile,
  credentialMetadata,
  authMethod,
  expiresInSeconds = null,
  offerData,
  issuanceDate = null,
  expirationDate = null,
  expirationDatePath = null,
  certName = null,
  docId = null,
  type = null,
  imageData = null,
  issuerDid = null,
  issuerKey = null,
  credentialStatusEnabled = true,
  vctIntegrityEnabled = true,
}) => {
  logger.debug('**** prepareCredentialOfferPayload start ****')

  try {
    // Credential MetadataからClaimsを取得する
    const claims = credentialMetadata?.claims || []

    // Claimsから各項目のPathを取得する
    const certNamePath = getClaimPathByKey(claims, 'certName')
    const typePath = getClaimPathByKey(claims, 'type')
    const docIdPath = getClaimPathByKey(claims, 'docId')
    const issuanceDatePath = getClaimPathByKey(claims, 'issuanceDate')
    const imagePath = getClaimPathByKey(claims, 'image')

    // Profileと入力データを結合する
    const credentialData = mergeCredentialData(
      profile.credentialData || {},
      offerData.credentialData || {}
    )

    // Credential Offer発行時のみvct#integrityを設定する
    if (
      vctIntegrityEnabled === true &&
      profile.format === WALTID_FORMAT_TYPES.SD_JWT_VC
    ) {
      credentialData['vct#integrity'] = await getVctIntegrity(
        credentialData.vct
      )
    }

    // ProfileのMappingを取得する
    let mapping = cloneJson(profile.mapping || {})

    // 発行日時を設定する
    if (Array.isArray(issuanceDatePath) && issuanceDatePath.length > 0) {
      setValueByPath(credentialData, issuanceDatePath, issuanceDate)

      // 発行日時の動的Mappingを削除する
      delete mapping.issuanceDate
    }

    // 有効期限を設定・削除する
    if (Array.isArray(expirationDatePath) && expirationDatePath.length > 0) {
      if (expirationDate != null && expirationDate !== '') {
        // 指定された有効期限を設定する
        setValueByPath(credentialData, expirationDatePath, expirationDate)
      } else {
        // 有効期限が未指定の場合は削除する
        deleteValueByPath(credentialData, expirationDatePath)
      }

      // Profileの有効期限Mappingを削除する
      delete mapping.expirationDate
    }

    // SD-JWTの場合、Credential Dataの最上位に有効期限を設定する
    if (profile.format === WALTID_FORMAT_TYPES.SD_JWT_VC) {
      if (expirationDate != null && expirationDate !== '') {
        // 指定された有効期限を設定する
        credentialData.expirationDate = expirationDate

        // 有効期限の日付の日本時間23:59:59をUNIX時刻に変換する
        const exp = convertToEndOfDayUnix(
          expirationDate,
          TIMEZONE_JST
        )

        if (exp === null) {
          let error = new Error(
            `Invalid expirationDate: ${expirationDate}`
          )
          error.code = 'InvalidParamsError'
          error.params = [expirationDate]
          throw error
        }

        credentialData.exp = exp
      } else {
        // 有効期限が未指定の場合は削除する
        delete credentialData.expirationDate
        delete credentialData.exp
      }

      // 有効期限に対応する動的Mappingを削除する
      delete mapping.expirationDate
      delete mapping.exp
    }

    // certNameを設定する
    if (Array.isArray(certNamePath) && certNamePath.length > 0) {
      setValueByPath(credentialData, certNamePath, certName)
    }

    // docIdを設定する
    if (Array.isArray(docIdPath) && docIdPath.length > 0) {
      setValueByPath(credentialData, docIdPath, docId)
    }

    // 証明書種別を設定する
    if (Array.isArray(typePath) && typePath.length > 0) {
      const profileType = getValueByPath(
        profile.credentialData || {},
        typePath
      )
      setValueByPath(credentialData, typePath, profileType || type)
    }

    // 証明書画像を設定する
    if (Array.isArray(imagePath) && imagePath.length > 0) {
      const requestImage = getValueByPath(
        offerData.credentialData || {},
        imagePath
      )

      const profileImage = getValueByPath(
        profile.credentialData || {},
        imagePath
      )

      // 管理者が指定した画像を優先する
      const targetImage =
        imageData || requestImage || profileImage || images?.default || null

      if (targetImage) {
        setValueByPath(credentialData, imagePath, targetImage)
      }
    }

    // Credential Offer発行時のみCredential Statusを設定する
    if (credentialStatusEnabled === true) {
      // Credential Status WebhookをMappingに設定する
      mapping = prepareCredentialStatusMapping({
        type,
        mapping,
        issuerDid: issuerDid || profile.issuerDid,
      })
    }

    // Credential Offer用のPayloadを生成する
    let payload = {
      profileId: profile.profileId,
      authMethod,
      valueMode: CREDENTIAL_OFFER_VALUE_MODES.BY_REFERENCE,
      credentialData,
      mapping,
    }

    // Credential Offer URLの有効期間（秒）を設定する
    if (expiresInSeconds != null) {
      payload.expiresInSeconds = expiresInSeconds
    }

    // Selective Disclosureを設定する
    if (
      offerData.selectiveDisclosure != null &&
      profile.format === WALTID_FORMAT_TYPES.SD_JWT_VC
    ) {
      // Profileと入力データを結合する
      payload.selectiveDisclosure = mergeCredentialData(
        profile.selectiveDisclosure || {},
        offerData.selectiveDisclosure || {}
      )
    }

    // Issuer DIDが指定された場合は上書きする
    if (issuerDid != null) {
      payload.issuerDid = issuerDid
    }

    // Issuer Keyが指定された場合は上書きする
    if (issuerKey != null) {
      payload.issuerKey = issuerKey
    }

    logger.debug('credential_offer payload: ', JSON.stringify(payload, null, 2))

    return payload
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    throw error
  } finally {
    logger.debug('**** prepareCredentialOfferPayload end ****')
  }
}



-- * 追加可能証明書対象者情報テーブル
CREATE TABLE add_cert_user (
    doc_id INTEGER NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    user_id VARCHAR(64) NOT NULL,
    acquired_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    offer_reserved_until TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (doc_id, user_id),
    FOREIGN KEY (doc_id) REFERENCES add_cert(doc_id)
);

-- * 組織追加可能証明書対象者情報テーブル
CREATE TABLE org_add_cert_user (
    doc_id INTEGER NOT NULL,
    group_id VARCHAR(128) NOT NULL,
    org_wallet_did VARCHAR(1024) NOT NULL,
    acquired_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    offer_reserved_until TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    create_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    update_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (doc_id, org_wallet_did),
    FOREIGN KEY (doc_id) REFERENCES org_add_cert(doc_id)
);


-- * 追加可能証明書対象者情報テーブルにカラムを追加
ALTER TABLE add_cert_user
    ADD COLUMN IF NOT EXISTS acquired_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS offer_reserved_until TIMESTAMP WITH TIME ZONE DEFAULT NULL;

-- * 組織追加可能証明書対象者情報テーブルにカラムを追加
ALTER TABLE org_add_cert_user
    ADD COLUMN IF NOT EXISTS acquired_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS offer_reserved_until TIMESTAMP WITH TIME ZONE DEFAULT NULL;



const {
  checkIssuerExists,
  getValueByPath,
  getClaimPathByKey,
  prepareCredentialDates,
  prepareStatusListUrl,
  registerStatusList,
  prepareCredentialOfferPayload,
  prepareCredentialStatusMapping,
  getVctIntegrity,
} = require("./commonIssuerService");

const {
  WALTID_FORMAT_TYPES,
} = require("../../constants/credentialConstants");


// 管理者発行のCredential Offer URLの有効期間（秒）
const CREDENTIAL_OFFER_EXPIRATION_SECONDS = 300;

/**
 * 証明書ID指定Credential Offer URL発行 サービス
 * @param {Object} params パラメータ
 * @returns
 */
const issueCredentialOfferURLById = async (params) => {
  logger.debug("**** issueCredentialOfferURLById start ****");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { groupId, docId, userName } = params;

  let result = {};
  try {
    // Issuerが存在するか確認する
    await checkIssuerExists(groupId);

    // DBトランザクションを開始する
    await walletDBService.withTransaction(async (client) => {
      // 発行可能証明書情報を取得する
      let sql = "SELECT a.*, ";
      sql += "b.name, ";
      sql += "c.user_id ";
      sql += "FROM add_cert a ";
      sql += "INNER JOIN issuer b ON b.group_id = a.group_id ";
      sql +=
        "INNER JOIN add_cert_user c ON c.doc_id = a.doc_id AND c.group_id = a.group_id ";
      sql += "WHERE a.group_id = $1 ";
      sql += "AND a.doc_id = $2 ";
      sql += "AND c.user_id = $3 ";
      sql += "AND a.credential_offer_url IS NULL ";

      const { rows } = await client.query(sql, [
        groupId,
        docId,
        userName,
      ]);

      if (rows.length === 0) {
        let error = new Error(
          `Does not exist. groupId: ${groupId} docId: ${docId}`,
        );
        error.code = "InvalidParamsError";
        error.params = [docId];
        throw error;
      }

      const datas = rows.map(mapRow);
      const data = datas[0];

      // Credential Offerの取得を予約する
      let reserveSql = "UPDATE add_cert_user ";
      reserveSql += "SET offer_reserved_until = ";
      reserveSql +=
        "clock_timestamp() + ($4::INTEGER * INTERVAL '1 second'), ";
      reserveSql += "update_date = clock_timestamp() ";
      reserveSql += "WHERE group_id = $1 ";
      reserveSql += "AND doc_id = $2 ";
      reserveSql += "AND user_id = $3 ";
      reserveSql += "AND acquired_at IS NULL ";
      reserveSql += "AND (";
      reserveSql += "offer_reserved_until IS NULL ";
      reserveSql += "OR offer_reserved_until <= clock_timestamp()";
      reserveSql += ") ";

      const reserveResult = await client.query(reserveSql, [
        groupId,
        docId,
        userName,
        CREDENTIAL_OFFER_EXPIRATION_SECONDS,
      ]);

      // 取得済み、または取得予約中の場合はエラーとする
      if (reserveResult.rowCount === 0) {
        let error = new Error(
          `Credential Offer is unavailable. groupId: ${groupId} docId: ${docId}`,
        );
        error.code = "CredentialOfferUnavailableError";
        error.params = [docId];
        throw error;
      }

      // Credential Offer作成用のPayloadを取得する
      let payload = JSON.parse(data.vcInfo);

      // Credential Offer URLの有効期間（秒）を設定する
      payload.expiresInSeconds =
        CREDENTIAL_OFFER_EXPIRATION_SECONDS;

      // SD-JWTの場合、vct#integrityを設定する
      if (data.format === WALTID_FORMAT_TYPES.SD_JWT_VC) {
        payload.credentialData["vct#integrity"] =
          await getVctIntegrity(payload.credentialData.vct);
      }

      // Credential Offer発行時にCredential Statusを設定する
      payload.mapping = prepareCredentialStatusMapping({
        type: data.type,
        mapping: payload.mapping || {},
        issuerDid: payload.issuerDid || data.issuer,
      });

      // Credential Offerを作成する
      const offerResult =
        await issuer2Service.createCredentialOffer(payload);

      // Credential Offer URLを取得する
      const credential_offer_url = offerResult.credentialOffer;

      if (!credential_offer_url) {
        throw new Error("Credential Offer URL is missing.");
      }

      logger.debug("credential_offer_url: ", credential_offer_url);

      // Credential Offerの有効期限を取得する
      const expiresAt = offerResult.expiresAt;

      if (
        expiresAt == null ||
        !Number.isSafeInteger(Number(expiresAt)) ||
        Number(expiresAt) <= Date.now()
      ) {
        throw new Error("Invalid Credential Offer expiration time.");
      }

      // Credential Offerの有効期限で取得予約期限を更新する
      let updateSql = "UPDATE add_cert_user ";
      updateSql +=
        "SET offer_reserved_until = to_timestamp($4::DOUBLE PRECISION / 1000), ";
      updateSql += "update_date = clock_timestamp() ";
      updateSql += "WHERE group_id = $1 ";
      updateSql += "AND doc_id = $2 ";
      updateSql += "AND user_id = $3 ";

      const updateResult = await client.query(updateSql, [
        groupId,
        docId,
        userName,
        expiresAt,
      ]);

      if (updateResult.rowCount !== 1) {
        throw new Error("Failed to update Credential Offer reservation.");
      }

      // 発行結果を設定する
      result = { url: credential_offer_url, docId };
    });

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("**** issueCredentialOfferURLById end ****");
  }
};


有効期間（300秒）は固定値とする想定でしょうか。それとも、設定ファイルで管理する想定でしょうか。

Credential Offer URLの有効期間を指定する入力項目を追加する必要がありますか。
