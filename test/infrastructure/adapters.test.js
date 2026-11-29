const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FileTemplateProvider } = require('../../src/infrastructure/templates/FileTemplateProvider');
const { NodemailerEmailSender } = require('../../src/infrastructure/email/NodemailerEmailSender');
const { NodeScheduleAdapter } = require('../../src/infrastructure/scheduler/NodeScheduleAdapter');
const { EmailMessage } = require('../../src/domain/EmailMessage');
const { SmtpAccount } = require('../../src/domain/SmtpAccount');
const { ScheduleRule } = require('../../src/domain/ScheduleRule');

describe('Infrastructure Adapters', () => {
  describe('FileTemplateProvider', () => {
    it('loads .html templates from the project templates directory', async () => {
      const provider = new FileTemplateProvider({
        templatesDir: path.resolve(__dirname, '../../templates'),
        subjects: ['Asunto 1', 'Asunto 2']
      });

      const subjects = await provider.getSubjects();
      const bodies = await provider.getHtmlBodies();

      assert.deepEqual(subjects, ['Asunto 1', 'Asunto 2']);
      assert.equal(bodies.length, 2);
      assert.match(bodies[0], /<!DOCTYPE html/i);
      assert.match(bodies[1], /<!DOCTYPE html/i);
    });

    it('throws when no .html files exist in directory', async () => {
      const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'email-sched-tpl-'));
      const provider = new FileTemplateProvider({
        templatesDir: emptyDir,
        subjects: ['Asunto']
      });

      await assert.rejects(() => provider.getHtmlBodies(), /No \.html templates found/);
      fs.rmSync(emptyDir, { recursive: true, force: true });
    });

    it('rejects symlinks and templates with active script content', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'email-sched-sec-'));
      const targetOutside = path.join(os.tmpdir(), `outside-${Date.now()}.html`);
      fs.writeFileSync(targetOutside, '<p>Outside</p>');
      fs.symlinkSync(targetOutside, path.join(tmpDir, 'link.html'));

      const providerLinkOnly = new FileTemplateProvider({
        templatesDir: tmpDir,
        subjects: ['Asunto']
      });
      await assert.rejects(() => providerLinkOnly.getHtmlBodies(), /No \.html templates found/);

      fs.writeFileSync(path.join(tmpDir, 'xss.html'), '<p onclick="alert(1)">Hi</p>');
      await assert.rejects(() => providerLinkOnly.getHtmlBodies(), /disallowed active script/);

      fs.rmSync(tmpDir, { recursive: true, force: true });
      fs.rmSync(targetOutside, { force: true });
    });
  });

  describe('NodemailerEmailSender', () => {
    it('builds hardened transport with logger/debug disabled and resolves with sendMail info', async () => {
      const captured = {};
      const sender = new NodemailerEmailSender({
        nodemailerLib: {
          createTransport(transportCfg) {
            captured.transportCfg = transportCfg;
            return {
              sendMail(mailOptions, cb) {
                captured.mailOptions = mailOptions;
                cb(null, { response: '250 OK' });
              }
            };
          }
        }
      });

      const account = new SmtpAccount({
        host: 'smtp.example.com',
        port: 587,
        secure: false,
        user: 'u@example.com',
        pass: 'secret'
      });
      const message = new EmailMessage({
        to: 'dest@example.com',
        from: 'u@example.com',
        subject: 'Test',
        html: '<p>Hi</p>'
      });

      const info = await sender.send(message, account);

      assert.deepEqual(info, { response: '250 OK' });
      assert.equal(captured.transportCfg.host, 'smtp.example.com');
      assert.equal(captured.transportCfg.logger, false);
      assert.equal(captured.transportCfg.debug, false);
      assert.equal(captured.transportCfg.tls.minVersion, 'TLSv1.2');
      assert.equal(captured.mailOptions.to, 'dest@example.com');
      assert.equal(captured.mailOptions.subject, 'Test');
    });

    it('rejects when sendMail returns an error', async () => {
      const sender = new NodemailerEmailSender({
        nodemailerLib: {
          createTransport() {
            return {
              sendMail(_mailOptions, cb) {
                cb(new Error('535 Authentication failed'));
              }
            };
          }
        }
      });

      const account = new SmtpAccount({
        host: 'smtp.example.com',
        port: 587,
        secure: false,
        user: 'u@example.com',
        pass: 'secret'
      });
      const message = new EmailMessage({
        to: 'dest@example.com',
        from: 'u@example.com',
        subject: 'Test',
        html: '<p>Hi</p>'
      });

      await assert.rejects(() => sender.send(message, account), /535 Authentication failed/);
    });
  });

  describe('NodeScheduleAdapter', () => {
    it('maps ScheduleRule to RecurrenceRule and calls scheduleJob', () => {
      const scheduledCalls = [];
      class FakeRecurrenceRule {}

      const adapter = new NodeScheduleAdapter({
        scheduleLib: {
          RecurrenceRule: FakeRecurrenceRule,
          scheduleJob(recurrence, handler) {
            scheduledCalls.push({ recurrence, handler });
            return { id: 'job-1' };
          }
        }
      });

      const rule = new ScheduleRule({ daysOfWeek: [0, 1, 2], hour: 8, minute: 30 });
      const handler = () => {};
      const job = adapter.schedule(rule, handler);

      assert.deepEqual(job, { id: 'job-1' });
      assert.equal(scheduledCalls.length, 1);
      assert.equal(scheduledCalls[0].recurrence.hour, 8);
      assert.equal(scheduledCalls[0].recurrence.minute, 30);
    });
  });
});
