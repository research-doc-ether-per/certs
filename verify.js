/**
 * Presentation Request URLからVerifier情報を取得する
 *
 * @param {string} requestUrl Presentation Request URL
 * @returns {Object} Verifier情報（sessionId、verifierEndpoint）
 */
const getVerifierInfoFromRequestUrl = (requestUrl) => {
  const urlObj = new URL(requestUrl)
  const requestUri = urlObj.searchParams.get('request_uri')

  if (!requestUri) {
    throw new Error('request_uri is not found.')
  }

  const requestUriObj = new URL(requestUri)

  const sessionId = requestUriObj.pathname.match(
    /\/verification-session\/([^/]+)\/request\/?$/
  )?.[1]

  if (!sessionId) {
    throw new Error('sessionId is not found.')
  }

  return {
    sessionId,
    verifierEndpoint: requestUriObj.origin
  }
}


const { sessionId, verifierEndpoint } =
  getVerifierInfoFromRequestUrl(data.requestUrl)
