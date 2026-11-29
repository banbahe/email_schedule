const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SafeLogger, sanitizeLogMessage } = require('../../src/infrastructure/logging/SafeLogger');
const { parseEnvContent, loadEnvFile, loadConfig } = require('../../src/infrastructure/config/envConfig');

describe('OWASP Top 10 Security Controls', () => {
  it('A09: SafeLogger strips CRLF log injection and redacts secret values/keys', () => {
    const outLines = [];
    const logger = new SafeLogger({
      writeOut: (line) => outLines.push(line),
      writeErr: (line) => outLines.push(line)
    });

    logger.info('User login\r\nFAKE_LEVEL: forged entry password=MySecret123', {
      user: 'alice@example.com',
      pass: 'TopSecret!',
      token: 'abc-123'
    });

    assert.equal(outLines.length, 1);
    const parsed = JSON.parse(outLines[0]);
    assert.equal(parsed.level, 'info');
    assert.equal(parsed.message.includes('\n'), false);
    assert.equal(parsed.message.includes('\r'), false);
    assert.equal(parsed.message.includes('MySecret123'), false);
    assert.match(parsed.message, /password=\[REDACTED\]/);
    assert.equal(parsed.meta.pass, '[REDACTED]');
    assert.equal(parsed.meta.token, '[REDACTED]');
    assert.equal(sanitizeLogMessage('ok\nnext'), 'ok next');
  });

  it('A03/A08: parseEnvContent and loadConfig block prototype pollution keys', () => {
    const parsed = parseEnvContent('__proto__=polluted\nconstructor=bad\nEMAIL_TO=a@b.com');
    assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false);
    assert.equal(parsed.EMAIL_TO, 'a@b.com');
    assert.equal(({}).polluted, undefined);

    assert.throws(
      () =>
        loadConfig({
          EMAIL_TO: 'a@b.com',
          SMTP_1_HOST: 'smtp.example.com',
          SMTP_1_PORT: '587',
          SMTP_1_USER: 'u@example.com',
          SMTP_1_PASS: 'secret',
          SCHEDULE_RULES: '[{"daysOfWeek":[1],"hour":8,"minute":0,"__proto__":{"x":1}}]'
        }),
      /Disallowed key "__proto__"/
    );
  });

  it('A05/A02: loadConfig rejects placeholder passwords in production and enforces SMTP allowlist', () => {
    assert.throws(
      () =>
        loadConfig({
          NODE_ENV: 'production',
          EMAIL_TO: 'a@b.com',
          SMTP_1_HOST: 'smtp.example.com',
          SMTP_1_PORT: '587',
          SMTP_1_USER: 'u@example.com',
          SMTP_1_PASS: 'REEMPLAZAR_CONTRASENA'
        }),
      /placeholder password in production/
    );

    assert.throws(
      () =>
        loadConfig({
          EMAIL_TO: 'a@b.com',
          SMTP_ALLOWED_HOSTS: 'smtp.trusted.com',
          SMTP_1_HOST: 'smtp.untrusted.com',
          SMTP_1_PORT: '587',
          SMTP_1_USER: 'u@example.com',
          SMTP_1_PASS: 'real-secret'
        }),
      /SMTP_ALLOWED_HOSTS allowlist/
    );
  });

  it('A01: loadEnvFile enforces strict file permissions when STRICT_ENV_PERMISSIONS=true', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'email-sched-perm-'));
    const envPath = path.join(tmpDir, '.env');
    fs.writeFileSync(envPath, 'EMAIL_TO=a@b.com\n', { mode: 0o644 });
    fs.chmodSync(envPath, 0o644);

    assert.throws(
      () => loadEnvFile(envPath, { STRICT_ENV_PERMISSIONS: 'true' }, { warn: () => {} }),
      /overly permissive permissions/
    );

    fs.chmodSync(envPath, 0o600);
    const target = { STRICT_ENV_PERMISSIONS: 'true' };
    loadEnvFile(envPath, target, { warn: () => {} });
    assert.equal(target.EMAIL_TO, 'a@b.com');

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
