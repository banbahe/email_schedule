const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { SendScheduledEmailUseCase } = require('../../src/application/SendScheduledEmailUseCase');
const { SmtpAccount } = require('../../src/domain/SmtpAccount');

function makeAccount(id) {
  return new SmtpAccount({
    name: `smtp-${id}`,
    host: `smtp${id}.example.com`,
    port: 587,
    secure: false,
    user: `sender${id}@example.com`,
    pass: `secret-${id}`
  });
}

function makeSilentLogger() {
  return {
    info: () => {},
    warn: () => {},
    error: () => {}
  };
}

describe('SendScheduledEmailUseCase', () => {
  it('composes an EmailMessage and sends it via the selected SMTP account', async () => {
    const sentCalls = [];
    const accounts = [makeAccount(1), makeAccount(2)];

    const useCase = new SendScheduledEmailUseCase({
      emailSender: {
        async send(message, account) {
          sentCalls.push({ message, account });
          return { messageId: 'msg-123' };
        }
      },
      templateProvider: {
        async getSubjects() {
          return ['Asunto A', 'Asunto B'];
        },
        async getHtmlBodies() {
          return ['<p>Body A</p>', '<p>Body B</p>'];
        }
      },
      smtpAccounts: accounts,
      recipient: 'dest@example.com',
      randomFn: () => 0.5,
      logger: makeSilentLogger()
    });

    const outcome = await useCase.execute();

    assert.equal(sentCalls.length, 1);
    assert.equal(sentCalls[0].message.to, 'dest@example.com');
    assert.equal(sentCalls[0].message.from, 'sender2@example.com');
    assert.equal(sentCalls[0].message.subject, 'Asunto B');
    assert.equal(sentCalls[0].message.html, '<p>Body B</p>');
    assert.deepEqual(outcome, {
      account: {
        name: 'smtp-2',
        host: 'smtp2.example.com',
        port: 587,
        user: 'sender2@example.com'
      },
      subject: 'Asunto B',
      result: { messageId: 'msg-123' }
    });
  });

  it('falls back to the next SMTP account when the first fails', async () => {
    const attemptedUsers = [];
    const accounts = [makeAccount(1), makeAccount(2)];

    const useCase = new SendScheduledEmailUseCase({
      emailSender: {
        async send(_message, account) {
          attemptedUsers.push(account.user);
          if (account.user === 'sender1@example.com') {
            throw new Error('SMTP auth rejected');
          }
          return { messageId: 'fallback-ok' };
        }
      },
      templateProvider: {
        async getSubjects() {
          return ['Asunto'];
        },
        async getHtmlBodies() {
          return ['<p>Body</p>'];
        }
      },
      smtpAccounts: accounts,
      recipient: 'dest@example.com',
      randomFn: () => 0,
      logger: makeSilentLogger()
    });

    const outcome = await useCase.execute();

    assert.deepEqual(attemptedUsers, ['sender1@example.com', 'sender2@example.com']);
    assert.equal(outcome.account.user, 'sender2@example.com');
    assert.deepEqual(outcome.result, { messageId: 'fallback-ok' });
  });

  it('throws an aggregated error when all SMTP accounts fail', async () => {
    const accounts = [makeAccount(1), makeAccount(2)];

    const useCase = new SendScheduledEmailUseCase({
      emailSender: {
        async send(_message, account) {
          throw new Error(`timeout on ${account.host}`);
        }
      },
      templateProvider: {
        async getSubjects() {
          return ['Asunto'];
        },
        async getHtmlBodies() {
          return ['<p>Body</p>'];
        }
      },
      smtpAccounts: accounts,
      recipient: 'dest@example.com',
      randomFn: () => 0,
      logger: makeSilentLogger()
    });

    await assert.rejects(
      () => useCase.execute(),
      /All SMTP accounts failed to send email \(smtp-1: timeout on smtp1\.example\.com; smtp-2: timeout on smtp2\.example\.com\)/
    );
  });

  it('prevents overlapping concurrent executions and enforces cooldown rate limit', async () => {
    let releaseSend;
    let fakeTime = 1000;

    const useCase = new SendScheduledEmailUseCase({
      emailSender: {
        send() {
          return new Promise((resolve) => {
            releaseSend = () => resolve({ messageId: 'ok' });
          });
        }
      },
      templateProvider: {
        async getSubjects() {
          return ['Asunto'];
        },
        async getHtmlBodies() {
          return ['<p>Body</p>'];
        }
      },
      smtpAccounts: [makeAccount(1)],
      recipient: 'dest@example.com',
      nowFn: () => fakeTime,
      minIntervalMs: 60000,
      logger: makeSilentLogger()
    });

    const firstPromise = useCase.execute();
    await new Promise((r) => setImmediate(r));
    await assert.rejects(() => useCase.execute(), /already in progress/);

    releaseSend();
    await firstPromise;

    fakeTime += 5000;
    await assert.rejects(() => useCase.execute(), /rate limit cooldown active/);
  });
});
