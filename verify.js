const log4js = require("log4js");
const { WALTID_FORMAT_TYPES } = require("../../constants");

const logger = log4js.getLogger("verificationPolicyService");

// VC Policy種別
const VC_POLICY_TYPES = {
  SIGNATURE: "signature",
  EXPIRATION: "expiration",
  NOT_BEFORE: "not-before",
  CREDENTIAL_STATUS: "credential-status",
  VCT_INTEGRITY: "vct-integrity",
};

// VP Policy種別
const VP_POLICY_TYPES = {
  AUDIENCE_CHECK: "audience-check",
  NONCE_CHECK: "nonce-check",
  ENVELOPE_SIGNATURE: "envelope_signature",
  KB_JWT_SIGNATURE: "kb-jwt_signature",
  SD_HASH_CHECK: "sd_hash-check",
};

// Credential Statusの種別
const CREDENTIAL_STATUS_DISCRIMINATOR = {
  W3C_LIST: "w3c-list",
};

/**
 * Object型であるかチェックする
 *
 * @param {*} value チェック対象
 * @returns {boolean} チェック結果
 */
const isObject = (value) => {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
};

/**
 * 引数が指定されていないことをチェックする
 *
 * @param {*} argument Policy引数
 * @returns {boolean} チェック結果
 */
const validateNoArgument = (argument) => {
  return argument === undefined;
};

/**
 * credential-statusの引数をチェックする
 *
 * @param {Object} argument Policy引数
 * @returns {boolean} チェック結果
 */
const validateCredentialStatusArgument = (argument) => {
  if (!isObject(argument)) {
    return false;
  }

  // TODO: Verifier2がサポートするdiscriminator及び
  // credential-statusの引数仕様について確認中
  if (
    argument.discriminator !==
      CREDENTIAL_STATUS_DISCRIMINATOR.W3C_LIST ||
    !Array.isArray(argument.list) ||
    argument.list.length === 0
  ) {
    return false;
  }

  // Credential Status Listの内容をチェックする
  return argument.list.every((item) => {
    return (
      isObject(item) &&
      Number.isSafeInteger(item.value) &&
      item.value >= 0 &&
      typeof item.purpose === "string" &&
      item.purpose.trim() !== "" &&
      typeof item.type === "string" &&
      item.type.trim() !== ""
    );
  });
};

// VC Policyの妥当性チェック定義
// TODO: Verifier2がサポートする全VC Policy名及び引数仕様について確認中
const VC_POLICY_VALIDATORS = {
  [VC_POLICY_TYPES.SIGNATURE]: {
    validateArgument: validateNoArgument,
  },
  [VC_POLICY_TYPES.EXPIRATION]: {
    validateArgument: validateNoArgument,
  },
  [VC_POLICY_TYPES.NOT_BEFORE]: {
    validateArgument: validateNoArgument,
  },
  [VC_POLICY_TYPES.CREDENTIAL_STATUS]: {
    validateArgument: validateCredentialStatusArgument,
  },
  [VC_POLICY_TYPES.VCT_INTEGRITY]: {
    formats: [
      WALTID_FORMAT_TYPES.SD_JWT_VC,
    ],
    validateArgument: validateNoArgument,
  },
};

// VP Policyの妥当性チェック定義
// TODO: Verifier2がサポートする全VP Policy名について確認中
const SUPPORTED_VP_POLICIES = {
  [WALTID_FORMAT_TYPES.JWT_VC_JSON]: [
    VP_POLICY_TYPES.AUDIENCE_CHECK,
    VP_POLICY_TYPES.NONCE_CHECK,
    VP_POLICY_TYPES.ENVELOPE_SIGNATURE,
  ],
  [WALTID_FORMAT_TYPES.SD_JWT_VC]: [
    VP_POLICY_TYPES.AUDIENCE_CHECK,
    VP_POLICY_TYPES.NONCE_CHECK,
    VP_POLICY_TYPES.KB_JWT_SIGNATURE,
    VP_POLICY_TYPES.SD_HASH_CHECK,
  ],
};

/**
 * 証明書フォーマットの妥当性をチェックする
 *
 * @param {string} format 証明書フォーマット
 */
const validateCredentialFormat = (format) => {
  if (!Object.values(WALTID_FORMAT_TYPES).includes(format)) {
    throw new Error(
      `Unsupported credential format: ${format}`,
    );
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
  // Policy一覧のデータ構造をチェックする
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

    const validator = VC_POLICY_VALIDATORS[policy.policy];

    // Policyに対応する証明書フォーマットをチェックする
    if (
      validator.formats &&
      !validator.formats.includes(format)
    ) {
      throw new Error(
        `Invalid policy format: ${path}.${policy.policy}`,
      );
    }

    // Policyの引数をチェックする
    if (!validator.validateArgument(policy.argument)) {
      throw new Error(
        `Invalid policy argument: ${path}.${policy.policy}`,
      );
    }
  }
};

/**
 * VP Policy一覧の妥当性をチェックする
 *
 * @param {string[]} policies Policy一覧
 * @param {string} format 証明書フォーマット
 */
const validateVpPolicies = (policies, format) => {
  // 証明書フォーマットをチェックする
  validateCredentialFormat(format);

  // Policy一覧のデータ構造をチェックする
  if (!Array.isArray(policies)) {
    throw new Error(
      `Invalid vp_policies configuration: ${format}`,
    );
  }

  // 証明書フォーマットに対応するPolicy一覧を取得する
  const supportedPolicies = (
    SUPPORTED_VP_POLICIES[format] || []
  ).map((policy) => `${format}/${policy}`);

  // Policy名をチェックする
  for (const policy of policies) {
    if (!supportedPolicies.includes(policy)) {
      throw new Error(
        `Unsupported VP policy: ${format}.${policy}`,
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
    // 設定ファイルのデータ構造をチェックする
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

    // 標準VC個別Policyのデータ構造をチェックする
    if (!isObject(specificVcPolicies)) {
      throw new Error(
        "Invalid specific_vc_policies configuration.",
      );
    }

    // 標準VC個別Policyをチェックする
    for (const [format, policies] of Object.entries(
      specificVcPolicies,
    )) {
      // 証明書フォーマットをチェックする
      validateCredentialFormat(format);

      // 証明書フォーマットに対応するVC個別Policyをチェックする
      validateVcPolicies(
        policies,
        `specific_vc_policies.${format}`,
        format,
      );
    }

    // 標準VP Policyのデータ構造をチェックする
    if (!isObject(vpPolicies)) {
      throw new Error(
        "Invalid vp_policies configuration.",
      );
    }

    // 標準VP Policyをチェックする
    for (const [format, policies] of Object.entries(
      vpPolicies,
    )) {
      validateVpPolicies(policies, format);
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

module.exports = {
  validateStandardVerificationPolicies,
};
