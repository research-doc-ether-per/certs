/**
 * テンプレートの検証ルールと標準の検証ルールを統合する
 *
 * @param {Object[]} templatePolicies テンプレートの検証ルール
 * @param {Object[]} standardPolicies 標準の検証ルール
 * @returns {Object[]} 統合した検証ルール
 */
const mergeVerificationPolicies = (
  templatePolicies,
  standardPolicies,
) => {
  // 標準の検証ルール名を取得する
  const standardPolicyNames = new Set(
    standardPolicies.map((policy) => policy.policy),
  );

  // 同じ名前の検証ルールが存在する場合は標準の検証ルールを優先する
  return [
    ...templatePolicies.filter(
      (policy) => !standardPolicyNames.has(policy.policy),
    ),
    ...standardPolicies,
  ];
};

/**
 * Verification Session作成用のPolicy情報を準備する
 *
 * @param {Object} template テンプレート情報
 * @param {Object} dcqlQuery DCQLクエリ
 * @returns {Object} Policy情報
 */
const prepareVerificationPolicies = (template, dcqlQuery) => {
  logger.debug("*** prepareVerificationPolicies start ***");

  try {
    const {
      vcPolicies = [],
      specificVcPolicies = {},
    } = template;

    // 設定ファイルから標準の検証ルールを取得する
    const {
      vc_policies: standardVcPolicies,
      specific_vc_policies: standardSpecificVcPolicies,
      vp_policies: standardVpPolicies,
    } = standardVerificationPolicies;

    // テンプレートのPolicy情報の妥当性をチェックする
    if (
      !Array.isArray(vcPolicies) ||
      !specificVcPolicies ||
      typeof specificVcPolicies !== "object" ||
      Array.isArray(specificVcPolicies)
    ) {
      throw new Error("Invalid template policy configuration.");
    }

    // Policy情報を初期化する
    const policies = {
      vc_policies: mergeVerificationPolicies(
        vcPolicies,
        standardVcPolicies,
      ),
      specific_vc_policies: {},
      vp_policies: {},
    };

    // DCQLのQuery IDを取得する
    const queryIds = new Set(
      dcqlQuery.credentials.map((credential) => credential.id),
    );

    // テンプレートのVC個別Policyに対応するQuery IDが存在するか確認する
    for (const key of Object.keys(specificVcPolicies)) {
      if (!queryIds.has(key)) {
        throw new Error(
          `Policy configuration does not match Query ID: ${key}`,
        );
      }
    }

    // Credential QueryごとにPolicyを設定する
    for (const credential of dcqlQuery.credentials) {
      const { id, format } = credential;

      // 証明書フォーマットに対応する標準VP Policyを設定する
      if (
        Object.prototype.hasOwnProperty.call(
          standardVpPolicies,
          format,
        )
      ) {
        policies.vp_policies[format] = [
          ...standardVpPolicies[format],
        ];
      }

      // テンプレートのVC個別Policyを取得する
      const templateSpecificVcPolicies =
        Object.prototype.hasOwnProperty.call(
          specificVcPolicies,
          id,
        )
          ? specificVcPolicies[id]
          : [];

      // テンプレートのVC個別Policyの妥当性をチェックする
      if (!Array.isArray(templateSpecificVcPolicies)) {
        throw new Error(
          `Invalid template policy configuration: ${id}`,
        );
      }

      // 証明書フォーマットに対応する標準VC個別Policyを取得する
      const standardPolicies =
        standardSpecificVcPolicies[format] || [];

      // テンプレートのVC個別Policyと標準の検証ルールを統合する
      const specificPolicies = mergeVerificationPolicies(
        templateSpecificVcPolicies,
        standardPolicies,
      );

      // VC個別Policyが存在する場合のみ設定する
      if (specificPolicies.length > 0) {
        policies.specific_vc_policies[id] = specificPolicies;
      }
    }

    logger.debug(
      "policies: ",
      JSON.stringify(policies, null, 2),
    );

    return policies;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);
    throw error;
  } finally {
    logger.debug("*** prepareVerificationPolicies end ***");
  }
};



