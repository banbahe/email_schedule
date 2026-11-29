/**
 * Domain value object representing a weekly recurring schedule rule.
 */
class ScheduleRule {
  /**
   * @param {object} params
   * @param {number[]} params.daysOfWeek - Array of days (0 = Sunday .. 6 = Saturday)
   * @param {number} params.hour - Hour of day (0..23)
   * @param {number} params.minute - Minute of hour (0..59)
   */
  constructor({ daysOfWeek, hour, minute }) {
    if (!Array.isArray(daysOfWeek) || daysOfWeek.length === 0) {
      throw new Error('ScheduleRule requires a non-empty "daysOfWeek" array');
    }
    const normalizedDays = [...new Set(daysOfWeek.map(Number))];
    for (const day of normalizedDays) {
      if (!Number.isInteger(day) || day < 0 || day > 6) {
        throw new Error('ScheduleRule "daysOfWeek" values must be integers between 0 and 6');
      }
    }

    const parsedHour = Number(hour);
    if (!Number.isInteger(parsedHour) || parsedHour < 0 || parsedHour > 23) {
      throw new Error('ScheduleRule requires an integer "hour" between 0 and 23');
    }

    const parsedMinute = Number(minute);
    if (!Number.isInteger(parsedMinute) || parsedMinute < 0 || parsedMinute > 59) {
      throw new Error('ScheduleRule requires an integer "minute" between 0 and 59');
    }

    this.daysOfWeek = Object.freeze(normalizedDays);
    this.hour = parsedHour;
    this.minute = parsedMinute;
    Object.freeze(this);
  }
}

module.exports = { ScheduleRule };
