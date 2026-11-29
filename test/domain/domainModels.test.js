const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const util = require('node:util');
const { EmailMessage } = require('../../src/domain/EmailMessage');
const { SmtpAccount } = require('../../src/domain/SmtpAccount');
const { ScheduleRule } = require('../../src/domain/ScheduleRule');

describe('Domain Models', () => {
  describe('EmailMessage', () => {
    it('creates an immutable EmailMessage with trimmed fields', () => {
      const msg = new EmailMessage({
        to: '  dest@example.com ',
        from: ' sender@example.com ',
        subject: ' Hola ',
        html: '<p>Contenido</p>'
      });

      assert.equal(msg.to, 'dest@example.com');
      assert.equal(msg.from, 'sender@example.com');
      assert.equal(msg.subject, 'Hola');
      assert.equal(msg.html, '<p>Contenido</p>');
      assert.equal(Object.isFrozen(msg), true);
    });

    it('throws on invalid email addresses, CRLF header injection, or dangerous HTML', () => {
      assert.throws(
        () => new EmailMessage({ to: 'invalid', from: 'a@b.com', subject: 'Hi', html: '<p>x</p>' }),
        /valid "to"/
      );
      assert.throws(
        () => new EmailMessage({ to: 'a@b.com\r\nBcc:evil@x.com', from: 'a@b.com', subject: 'Hi', html: '<p>x</p>' }),
        /valid "to"/
      );
      assert.throws(
        () => new EmailMessage({ to: 'a@b.com', from: 'b@c.com', subject: 'Hi\nBcc: evil@x.com', html: '<p>x</p>' }),
        /control characters/
      );
      assert.throws(
        () => new EmailMessage({ to: 'a@b.com', from: 'b@c.com', subject: 'Hi', html: '<script>alert(1)</script>' }),
        /disallowed active script/
      );
    });
  });

  describe('SmtpAccount', () => {
    it('enforces TLSv1.2+, timeouts, requireTLS, and never exposes password in JSON or inspect', () => {
      const account = new SmtpAccount({
        name: 'outlook',
        host: 'smtp-mail.outlook.com',
        port: '587',
        secure: false,
        user: 'user@outlook.com',
        pass: 'super-secret'
      });

      assert.deepEqual(account.toTransportConfig(), {
        host: 'smtp-mail.outlook.com',
        port: 587,
        secure: false,
        requireTLS: true,
        tls: {
          minVersion: 'TLSv1.2',
          rejectUnauthorized: true
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        auth: {
          user: 'user@outlook.com',
          pass: 'super-secret'
        }
      });

      const summary = account.toSafeSummary();
      assert.deepEqual(summary, {
        name: 'outlook',
        host: 'smtp-mail.outlook.com',
        port: 587,
        user: 'user@outlook.com'
      });
      assert.equal(JSON.stringify(account).includes('super-secret'), false);
      assert.equal(util.inspect(account).includes('super-secret'), false);
    });

    it('sets requireTLS=false when secure=true (implicit TLS on 465)', () => {
      const account = new SmtpAccount({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        user: 'user@gmail.com',
        pass: 'app-pass'
      });

      const cfg = account.toTransportConfig();
      assert.equal(cfg.secure, true);
      assert.equal(cfg.requireTLS, false);
      assert.equal(cfg.tls.minVersion, 'TLSv1.2');
    });

    it('rejects weak ciphers (SSLv3/RC4), SSRF private hosts, and invalid credentials', () => {
      assert.throws(
        () =>
          new SmtpAccount({
            host: 'smtp.example.com',
            port: 587,
            user: 'u@example.com',
            pass: 'p',
            ciphers: 'SSLv3'
          }),
        /weak or deprecated TLS cipher/
      );
      assert.throws(
        () =>
          new SmtpAccount({
            host: '127.0.0.1',
            port: 587,
            user: 'u@example.com',
            pass: 'p'
          }),
        /SSRF protection/
      );
      assert.throws(
        () =>
          new SmtpAccount({
            host: '169.254.169.254',
            port: 587,
            user: 'u@example.com',
            pass: 'p'
          }),
        /SSRF protection/
      );
      assert.throws(
        () => new SmtpAccount({ host: 'smtp.test', port: 70000, user: 'u@test.com', pass: 'p' }),
        /integer "port"/
      );
    });
  });

  describe('ScheduleRule', () => {
    it('deduplicates daysOfWeek and validates time fields', () => {
      const rule = new ScheduleRule({
        daysOfWeek: [0, 0, 1, 2],
        hour: 7,
        minute: 59
      });

      assert.deepEqual(rule.daysOfWeek, [0, 1, 2]);
      assert.equal(rule.hour, 7);
      assert.equal(rule.minute, 59);
    });

    it('throws on out-of-range days, hour, or minute', () => {
      assert.throws(
        () => new ScheduleRule({ daysOfWeek: [], hour: 7, minute: 0 }),
        /non-empty "daysOfWeek"/
      );
      assert.throws(
        () => new ScheduleRule({ daysOfWeek: [7], hour: 7, minute: 0 }),
        /between 0 and 6/
      );
      assert.throws(
        () => new ScheduleRule({ daysOfWeek: [1], hour: 24, minute: 0 }),
        /between 0 and 23/
      );
      assert.throws(
        () => new ScheduleRule({ daysOfWeek: [1], hour: 7, minute: 60 }),
        /between 0 and 59/
      );
    });
  });
});
