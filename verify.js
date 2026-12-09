/**
 * 指定された日時の日付の終了時刻をUNIX時刻に変換して返す
 * @param {string|Date} inputDate 指定された日時
 * @param {string} timezone タイムゾーン
 * @returns {number|null} UNIX時刻（秒）。無効な日時の場合nullを返す
 */
const convertToEndOfDayUnix = (inputDate, timezone = '+00:00') => {
  logger.debug('**** convertToEndOfDayUnix start ****')

  try {
    if (!inputDate) {
      return null
    }

    const date = dayjs.utc(inputDate).utcOffset(timezone)

    if (!date.isValid()) {
      return null
    }

    return date.endOf('day').unix()
  } catch (error) {
    logger.error('error.message: ', error.message)
    logger.error('error.stack: ', error.stack)
    return null
  } finally {
    logger.debug('**** convertToEndOfDayUnix end ****')
  }
}


const exp = convertToEndOfDayUnix(expirationDate, '+09:00')
