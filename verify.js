/**
 * Credential Offer URLからOffer IDを取得する
 * @param {string} offerUrl - Credential Offer URL
 * @returns {string} Offer ID
 */
const getOfferIdFromOfferUrl = (offerUrl) => {
  const credentialOfferUri = new URL(offerUrl).searchParams.get(
    'credential_offer_uri'
  )

  if (!credentialOfferUri) {
    throw new Error('credential_offer_uri is not found.')
  }

  const offerId = new URL(credentialOfferUri).searchParams.get('id')

  if (!offerId) {
    throw new Error('offerId is not found.')
  }

  return offerId
}
