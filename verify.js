取得の予約処理の追加に伴い、以下の処理を式様書に追加する必要があります。

・Issuer存在チェック後にトランザクションを開始する。
・Credential Offer作成及び予約期限更新後にコミットする。
・処理途中でエラーが発生した場合はロールバックし、取得の予約を取り消す。予約期限の経過を待たずに再度発行できるようにする。
・コミット完了後にレスポンスを返却する。


/**
 * 証明書ID指定組織Credential Offer URL発行 サービス
 * @param {Object} params パラメータ
 * @returns
 */
const issueOrgCredentialOfferURLById = async (params) => {
  logger.debug("*** issueOrgCredentialOfferURLById start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { groupId, docId, walletDid } = params;

  let result = {};
  try {
    // Issuerが存在するか確認する
    await checkIssuerExists(groupId);

    // DBトランザクションを開始する
    await walletDBService.withTransaction(async (client) => {
      // 発行可能証明書情報を取得
      let sql = "SELECT a.*, ";
      sql += "b.name, ";
      sql += "c.org_wallet_did ";
      sql += "FROM org_add_cert a ";
      sql += "INNER JOIN issuer b ON b.group_id = a.group_id ";
      sql +=
        "INNER JOIN org_add_cert_user c ON c.doc_id = a.doc_id AND c.group_id = a.group_id ";
      sql += "WHERE a.group_id = $1 ";
      sql += "AND a.doc_id = $2 ";
      sql += "AND c.org_wallet_did = $3 ";
      sql += "AND a.credential_offer_url IS NULL ";

      const { rows } = await client.query(sql, [
        groupId,
        docId,
        walletDid,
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
      let reserveSql = "UPDATE org_add_cert_user ";
      reserveSql += "SET offer_reserved_until = ";
      reserveSql +=
        "clock_timestamp() + ($4::INTEGER * INTERVAL '1 second'), ";
      reserveSql += "update_date = clock_timestamp() ";
      reserveSql += "WHERE group_id = $1 ";
      reserveSql += "AND doc_id = $2 ";
      reserveSql += "AND org_wallet_did = $3 ";
      reserveSql += "AND acquired_at IS NULL ";
      reserveSql += "AND (";
      reserveSql += "offer_reserved_until IS NULL ";
      reserveSql += "OR offer_reserved_until <= clock_timestamp()";
      reserveSql += ") ";

      const reserveResult = await client.query(reserveSql, [
        groupId,
        docId,
        walletDid,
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
      let updateSql = "UPDATE org_add_cert_user ";
      updateSql +=
        "SET offer_reserved_until = to_timestamp($4::DOUBLE PRECISION / 1000), ";
      updateSql += "update_date = clock_timestamp() ";
      updateSql += "WHERE group_id = $1 ";
      updateSql += "AND doc_id = $2 ";
      updateSql += "AND org_wallet_did = $3 ";

      const updateResult = await client.query(updateSql, [
        groupId,
        docId,
        walletDid,
        expiresAt,
      ]);

      if (updateResult.rowCount !== 1) {
        throw new Error("Failed to update Credential Offer reservation.");
      }

      result = { url: credential_offer_url, docId };
    });

    logger.debug("result: ", JSON.stringify(result, null, 2));

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** issueOrgCredentialOfferURLById end ***");
  }
};

/**
 * 組織発行可能証明書情報登録 サービス
 * @param {Object} params パラメータ
 * @returns
 */
const registerOrgIssuableCredential = async (params) => {
  logger.debug("*** registerOrgIssuableCredential start ***");
  logger.debug("params: ", JSON.stringify(params, null, 2));

  const { groupId, offerData, category, targets, certName, imageData, userId } =
    params;

  let result = {};
  try {
    // Issuerの存在を確認する
    await checkIssuerExists(groupId);

    // 設定ファイルからIssuer情報を取得する
    const { issuerKey = null, issuerDid = null } = defaultIssuerInfo || {};

    // 発行パラメータを取得する
    const {
      credentialConfigurationId,
      type,
      credentialData = {},
      authenticationMethod,
    } = offerData;

    // Credential Profileと証明書タイプを検証する
    const profile = await issuer2Service.validateCredentialProfile(
      credentialConfigurationId,
      type,
    );

    // 検証済みの証明書情報を取得する
    const { type: credentialType, format, credentialMetadata } = profile;

    const claims = credentialMetadata?.claims || [];

    // Credential Metadataから有効期限のPathを取得する
    const expirationDatePath = getClaimPathByKey(claims, "expirationDate");

    // 入力された有効期限を取得する
    const inputExpirationDate = getValueByPath(
      credentialData,
      expirationDatePath,
    );

    // 発行日時と有効期限を準備する
    const { issuanceDate, expirationDate } =
      prepareCredentialDates(inputExpirationDate);

    // Status List URLを準備する
    const { existsStatus, statusListUrl } = await prepareStatusListUrl({
      groupId,
      type: credentialType,
      issuerDid: issuerDid || profile.issuerDid,
    });

    // DBへデータ登録
    await walletDBService.withTransaction(async (client) => {
      // Status Listが未登録の場合のみ登録する
      if (existsStatus === false) {
        if (!statusListUrl) {
          throw new Error("Status List URL is missing.");
        }

        await registerStatusList({
          client,
          groupId,
          type: credentialType,
          statusListUrl,
        });
      }

      // 組織用追加可能証明書対象者テーブルに登録する
      const insertResult = await walletDBService._insert(
        client,
        "org_add_cert",
        {
          group_id: groupId,
          category: category,
          vc_info: "",
          issuer: issuerDid || profile.issuerDid,
          type: credentialType,
          format: format,
          auth_type: authenticationMethod.toLowerCase(),
          cert_name: certName,
          issued_by_user_id: userId,
        },
      );
      logger.debug("insertResult: ", JSON.stringify(insertResult, null, 2));

      const docId = insertResult?.docId;

      // Credential Offer用のPayloadを準備する
      const payload = await prepareCredentialOfferPayload({
        profile,
        credentialMetadata,
        authMethod: authenticationMethod,
        expiresInSeconds: null,
        offerData,
        issuanceDate,
        expirationDate,
        expirationDatePath,
        certName,
        docId,
        type: credentialType,
        imageData,
        issuerDid,
        issuerKey,
        credentialStatusEnabled: false,
        vctIntegrityEnabled: false,
      });
      logger.debug("payload: ", JSON.stringify(payload, null, 2));

      // vc_infoの更新
      await walletDBService._update(
        client,
        "org_add_cert",
        {
          vc_info: JSON.stringify(payload),
        },
        { doc_id: docId },
      );

      // 発行対象者情報を登録する
      for (const target of targets) {
        await walletDBService._insert(client, "org_add_cert_user", {
          doc_id: docId,
          group_id: groupId,
          org_wallet_did: target,
        });
      }
    });

    return result;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** registerOrgIssuableCredential end ***");
  }
};



