/**
 * Use case responsible for registering all configured email schedule rules.
 */
class StartEmailSchedulerUseCase {
  /**
   * @param {object} deps
   * @param {import('../domain/ports/SchedulerPort').SchedulerPort} deps.scheduler
   * @param {import('../domain/ScheduleRule').ScheduleRule[]} deps.rules
   * @param {import('./SendScheduledEmailUseCase').SendScheduledEmailUseCase} deps.sendEmailUseCase
   * @param {{info?: Function, error?: Function}} [deps.logger=console]
   */
  constructor({ scheduler, rules, sendEmailUseCase, logger = console }) {
    if (!scheduler || typeof scheduler.schedule !== 'function') {
      throw new Error('StartEmailSchedulerUseCase requires a scheduler port');
    }
    if (!Array.isArray(rules) || rules.length === 0) {
      throw new Error('StartEmailSchedulerUseCase requires at least one ScheduleRule');
    }
    if (!sendEmailUseCase || typeof sendEmailUseCase.execute !== 'function') {
      throw new Error('StartEmailSchedulerUseCase requires a sendEmailUseCase');
    }

    this.scheduler = scheduler;
    this.rules = rules;
    this.sendEmailUseCase = sendEmailUseCase;
    this.logger = logger;
  }

  /**
   * Registers each schedule rule and returns the created job handles.
   * @returns {unknown[]}
   */
  execute() {
    return this.rules.map((rule) => {
      const days = rule.daysOfWeek.join(',');
      const hh = String(rule.hour).padStart(2, '0');
      const mm = String(rule.minute).padStart(2, '0');
      this.logger.info?.(`Scheduling email job for days=[${days}] at ${hh}:${mm}`);

      return this.scheduler.schedule(rule, async () => {
        try {
          await this.sendEmailUseCase.execute();
        } catch (error) {
          const safeMsg = String(error?.message || 'Unknown error').replace(/[\r\n\x00-\x1f\x7f]/g, ' ');
          this.logger.error?.(`Scheduled email job failed: ${safeMsg}`);
        }
      });
    });
  }
}

module.exports = { StartEmailSchedulerUseCase };
