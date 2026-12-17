/**
 * Runtime Overridesの指定内容を検証する
 *
 * 設定ファイルで許可された項目のみ指定可能とする。
 * 公開鍵が指定されている場合は、JWKの内容および対象者数を確認する。
 *
 * @param {Object} input Runtime Overrides
 * @param {string[]} targets 証明書の取得対象者一覧
 * @returns {Object} 検証済みのRuntime Overrides
 * @throws {Error} 指定内容が不正な場合、InvalidParamsErrorを返却する
 */
const validateRuntimeOverrides = (input, targets) => {
  // 未指定の場合は空オブジェクトを返却する
  if (input === undefined) {
    return {};
  }

  const invalid = (field) => {
    const error = new Error(`Invalid ${field}.`);
    error.code = "InvalidParamsError";
    error.params = [field];
    throw error;
  };

  // オブジェクト形式であることを確認する
  if (!isPlainObject(input)) {
    invalid("runtimeOverrides");
  }

  const key = "expectedCredentialProofKeyJwk";

  // 設定ファイルで許可された項目のみ指定されていることを確認する
  const allowedKeys = runtimeOverridesConfig?.allowedKeys;
  const allowed = new Set(Array.isArray(allowedKeys) ? allowedKeys : []);

  if (Object.keys(input).some((name) => !allowed.has(name))) {
    invalid("runtimeOverrides");
  }

  // 公開鍵が指定されている場合
  if (Object.hasOwn(input, key)) {
    const jwk = input[key];
    const privateFields = ["d", "p", "q", "dp", "dq", "qi", "k"];

    // 鍵種別（kty）の存在および秘密鍵項目が含まれていないことを確認する
    if (
      !isPlainObject(jwk) ||
      !Object.hasOwn(jwk, "kty") ||
      typeof jwk.kty !== "string" ||
      !jwk.kty.trim() ||
      privateFields.some((name) => Object.hasOwn(jwk, name))
    ) {
      invalid("runtimeOverrides.expectedCredentialProofKeyJwk");
    }

    // 対象者が1件であることを確認する
    if (!Array.isArray(targets) || targets.length !== 1) {
      invalid("targets");
    }
  }

  return cloneJson(input);
};
