/**
 * Port for scheduling recurring background tasks.
 */
class SchedulerPort {
  /**
   * @param {import('../ScheduleRule').ScheduleRule} _rule
   * @param {() => Promise<void> | void} _handler
   * @returns {unknown}
   */
  schedule(_rule, _handler) {
    throw new Error('SchedulerPort.schedule() must be implemented by an adapter');
  }
}

module.exports = { SchedulerPort };
