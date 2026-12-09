/**
 * SD-JWTのType MetadataのIntegrityを取得する
 *
 * @param {string} vct Type Metadata URL
 * @returns {Promise<string>} Type MetadataのIntegrity
 */
const getVctIntegrity = async (vct) => {
  logger.debug("*** getVctIntegrity start ***");

  try {
    // Type Metadata URLを確認する
    if (typeof vct !== "string" || !vct.trim()) {
      throw new Error("Type Metadata URL is missing.");
    }

    // URLのプロトコルを確認する
    const url = new URL(vct);

    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("Invalid Type Metadata URL.");
    }

    // Type MetadataのIntegrityを取得する
    const response = await handleGet(vct);

    // レスポンスのステータスを確認する
    if (!(response?.status >= 200 && response?.status < 300)) {
      throw new Error("Failed to fetch Type Metadata.");
    }

    // Integrityを取得する
    const integrity =
      typeof response.data === "string"
        ? response.data
        : response.data?.["vct#integrity"];

    // Integrityの値を確認する
    if (
      typeof integrity !== "string" ||
      !integrity.startsWith("sha256-") ||
      !integrity.slice(7).trim()
    ) {
      throw new Error("Invalid Type Metadata Integrity.");
    }

    return integrity;
  } catch (error) {
    logger.error("error.message: ", error.message);
    logger.error("error.stack: ", error.stack);

    error.code = "TypeMetadataFetchError";
    throw error;
  } finally {
    logger.debug("*** getVctIntegrity end ***");
  }
};
