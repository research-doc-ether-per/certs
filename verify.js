/**
 * Presentation Request URLからsessionIdを取得する
 *
 * @param {string} requestUrl Presentation Request URL
 * @returns {string} sessionId
 */
const getSessionIdFromRequestUrl = (requestUrl) => {
  const urlObj = new URL(requestUrl)
  const requestUri = urlObj.searchParams.get('request_uri')

  if (!requestUri) {
    throw new Error('request_uri is not found.')
  }

  const pathname = new URL(requestUri).pathname
  const sessionId = pathname.match(
    /\/verification-session\/([^/]+)\/request\/?$/
  )?.[1]

  if (!sessionId) {
    throw new Error('sessionId is not found.')
  }

  return sessionId
}
