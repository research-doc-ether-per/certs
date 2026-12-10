/**
 * 提示リクエスト状態情報を登録する
 *
 * @param {Object} client DBクライアント
 * @param {Object} params パラメータ
 * @param {string} params.sessionId 検証セッションID
 * @param {string} params.flow 種別
 * @param {string} params.requestId リクエストID
 * @param {string} params.groupId グループID
 * @param {number} params.expiresAt 有効期限（Unixエポックミリ秒）
 * @param {string} [params.targetId] 対象者（ID指定発行時のみ指定する）
 * @param {string} [params.previewSessionId] 使い捨てのセッションID（ID指定発行時のみ指定する）
 * @returns {Promise<Object>} 登録結果
 */
const insertPresentationRequestStatus = async (client, params) => {
  const {
    sessionId,
    flow,
    requestId,
    groupId,
    expiresAt,
    targetId,
    previewSessionId,
  } = params;

  try {
    // 登録情報を生成する
    const insertData = {
      session_id: sessionId,
      flow,
      request_id: requestId,
      group_id: groupId,
      expires_at: expiresAt,
    };

    // 対象者及び使い捨てのセッションIDの指定有無を確認する
    const hasTargetId = targetId !== undefined && targetId !== null;
    const hasPreviewSessionId =
      previewSessionId !== undefined && previewSessionId !== null;

    // ID指定発行用の情報が両方指定されていることを確認する
    if (hasTargetId !== hasPreviewSessionId) {
      throw new Error(
        "targetId and previewSessionId must be specified together.",
      );
    }

    // ID指定発行の場合のみ対象者及び使い捨てのセッションIDを設定する
    if (hasPreviewSessionId) {
      insertData.target_id = targetId;
      insertData.preview_session_id = previewSessionId;
    }

    // 提示リクエスト状態テーブルに登録する
    return await walletDBService._insert(
      client,
      "presentation_request_status",
      insertData,
    );
  } catch (error) {
    // ID指定発行時に使い捨てのセッションIDの一意制約に違反した場合
    if (
      previewSessionId !== undefined &&
      previewSessionId !== null &&
      error.code === "23505" &&
      error.constraint === "uq_prs_preview_session"
    ) {
      const customError = new Error(
        `Presentation is already in progress. previewSessionId: ${previewSessionId}`,
      );

      customError.code = "PresentationAlreadyInProgressError";

      throw customError;
    }

    throw error;
  }
};

/**
 * VC Policy一覧の妥当性をチェックする
 *
 * @param {Object[]} policies Policy一覧
 * @param {string} path 設定項目名
 * @param {string} [format] 証明書フォーマット
 */
const validateVcPolicies = (policies, path, format) => {
  if (!Array.isArray(policies)) {
    throw new Error(
      `Invalid policy configuration: ${path}`,
    );
  }

  for (const policy of policies) {
    // Policyのデータ構造をチェックする
    if (
      !isObject(policy) ||
      typeof policy.policy !== "string"
    ) {
      throw new Error(
        `Invalid policy configuration: ${path}`,
      );
    }

    // Policy名をチェックする
    if (
      !Object.prototype.hasOwnProperty.call(
        VC_POLICY_VALIDATORS,
        policy.policy,
      )
    ) {
      throw new Error(
        `Unsupported policy: ${path}.${policy.policy}`,
      );
    }

    // vct-integrityはSD-JWTのVC個別Policyにのみ設定可能とする
    if (
      policy.policy === "vct-integrity" &&
      format !== "dc+sd-jwt"
    ) {
      throw new Error(
        `Invalid policy format: ${path}.${policy.policy}`,
      );
    }

    // Policyの引数をチェックする
    const validator = VC_POLICY_VALIDATORS[policy.policy];

    if (!validator(policy.argument)) {
      throw new Error(
        `Invalid policy argument: ${path}.${policy.policy}`,
      );
    }
  }
};

/**
 * 標準の検証ルール設定の妥当性をチェックする
 *
 * @param {Object} config 標準の検証ルール設定
 */
const validateStandardVerificationPolicies = (config) => {
  logger.debug(
    "*** validateStandardVerificationPolicies start ***",
  );

  try {
    if (!isObject(config)) {
      throw new Error(
        "Invalid verificationPolicies configuration.",
      );
    }

    const {
      vc_policies: vcPolicies,
      specific_vc_policies: specificVcPolicies,
      vp_policies: vpPolicies,
    } = config;

    // 標準VC Policyをチェックする
    validateVcPolicies(vcPolicies, "vc_policies");

    // 標準VC個別Policyをチェックする
    if (!isObject(specificVcPolicies)) {
      throw new Error(
        "Invalid specific_vc_policies configuration.",
      );
    }

    for (const [format, policies] of Object.entries(
      specificVcPolicies,
    )) {
      // 証明書フォーマットをチェックする
      if (
        !Object.prototype.hasOwnProperty.call(
          SUPPORTED_VP_POLICIES,
          format,
        )
      ) {
        throw new Error(
          `Unsupported credential format: ${format}`,
        );
      }

      // 証明書フォーマットに応じたVC個別Policyをチェックする
      validateVcPolicies(
        policies,
        `specific_vc_policies.${format}`,
        format,
      );
    }

    // 標準VP Policyをチェックする
    if (!isObject(vpPolicies)) {
      throw new Error(
        "Invalid vp_policies configuration.",
      );
    }

    for (const [format, policies] of Object.entries(vpPolicies)) {
      // 証明書フォーマットをチェックする
      if (
        !Object.prototype.hasOwnProperty.call(
          SUPPORTED_VP_POLICIES,
          format,
        )
      ) {
        throw new Error(
          `Unsupported credential format: ${format}`,
        );
      }

      // Policy一覧のデータ構造をチェックする
      if (!Array.isArray(policies)) {
        throw new Error(
          `Invalid vp_policies configuration: ${format}`,
        );
      }

      // VP Policy名をチェックする
      for (const policy of policies) {
        if (!SUPPORTED_VP_POLICIES[format].includes(policy)) {
          throw new Error(
            `Unsupported VP policy: ${format}.${policy}`,
          );
        }
      }
    }

    logger.info(
      "Standard verification policy configuration is valid.",
    );
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug(
      "*** validateStandardVerificationPolicies end ***",
    );
  }
};

