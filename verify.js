const dayjs = require('dayjs')

/**
 * 指定された日時が現在日時より後であるかチェックする
 * @param {string} date 日時
 * @returns {boolean} チェック結果
 */
const isFutureDate = (date) => {
  return dayjs(date).isAfter(dayjs())
}

/**
 * 指定された日時をUnix Time（ミリ秒）に変換する
 * @param {string} date 日時
 * @returns {number} Unix Time（ミリ秒）
 */
const convertToUnixMilliseconds = (date) => {
  return dayjs(date).valueOf()
}
