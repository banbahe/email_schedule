const nodeSchedule = require('node-schedule');
const { SchedulerPort } = require('../../domain/ports/SchedulerPort');

/**
 * Adapter implementing SchedulerPort on top of node-schedule.
 */
class NodeScheduleAdapter extends SchedulerPort {
  /**
   * @param {object} [deps]
   * @param {typeof nodeSchedule} [deps.scheduleLib]
   */
  constructor({ scheduleLib = nodeSchedule } = {}) {
    super();
    this.scheduleLib = scheduleLib;
  }

  /**
   * @param {import('../../domain/ScheduleRule').ScheduleRule} rule
   * @param {() => Promise<void> | void} handler
   * @returns {unknown}
   */
  schedule(rule, handler) {
    const recurrence = new this.scheduleLib.RecurrenceRule();
    recurrence.dayOfWeek = [...rule.daysOfWeek];
    recurrence.hour = rule.hour;
    recurrence.minute = rule.minute;

    return this.scheduleLib.scheduleJob(recurrence, handler);
  }
}

module.exports = { NodeScheduleAdapter };
