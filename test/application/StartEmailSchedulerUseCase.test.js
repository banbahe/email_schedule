const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { StartEmailSchedulerUseCase } = require('../../src/application/StartEmailSchedulerUseCase');
const { ScheduleRule } = require('../../src/domain/ScheduleRule');

describe('StartEmailSchedulerUseCase', () => {
  it('registers all schedule rules and executes the send use case when triggered', async () => {
    const registered = [];
    let executedCount = 0;

    const rules = [
      new ScheduleRule({ daysOfWeek: [0, 1, 2, 3, 4], hour: 7, minute: 59 }),
      new ScheduleRule({ daysOfWeek: [0, 5, 6], hour: 12, minute: 59 })
    ];

    const useCase = new StartEmailSchedulerUseCase({
      scheduler: {
        schedule(rule, handler) {
          const job = { rule, handler };
          registered.push(job);
          return job;
        }
      },
      rules,
      sendEmailUseCase: {
        async execute() {
          executedCount += 1;
        }
      },
      logger: { info: () => {}, error: () => {} }
    });

    const jobs = useCase.execute();

    assert.equal(jobs.length, 2);
    assert.equal(registered.length, 2);
    assert.equal(registered[0].rule.hour, 7);
    assert.equal(registered[1].rule.hour, 12);

    await registered[0].handler();
    await registered[1].handler();
    assert.equal(executedCount, 2);
  });

  it('catches and logs errors inside scheduled handler without rejecting', async () => {
    const loggedErrors = [];
    let capturedHandler;

    const useCase = new StartEmailSchedulerUseCase({
      scheduler: {
        schedule(_rule, handler) {
          capturedHandler = handler;
          return {};
        }
      },
      rules: [new ScheduleRule({ daysOfWeek: [1], hour: 9, minute: 0 })],
      sendEmailUseCase: {
        async execute() {
          throw new Error('network down');
        }
      },
      logger: {
        info: () => {},
        error: (msg) => loggedErrors.push(msg)
      }
    });

    useCase.execute();
    await capturedHandler();

    assert.equal(loggedErrors.length, 1);
    assert.match(loggedErrors[0], /network down/);
  });
});
