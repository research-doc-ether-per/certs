

/**
 * Presentation Request URLからVerifierのエンドポイントを取得する
 *
 * @param {string} requestUrl Presentation Request URL
 * @returns {string} Verifierのエンドポイント
 */
const getVerifierEndpointFromRequestUrl = (requestUrl) => {
  const urlObj = new URL(requestUrl)
  const requestUri = urlObj.searchParams.get('request_uri')

  if (!requestUri) {
    throw new Error('request_uri is not found.')
  }

  return new URL(requestUri).origin
}


const verifierEndpoint = getVerifierEndpointFromRequestUrl(data.requestUrl)
