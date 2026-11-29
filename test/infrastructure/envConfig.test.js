const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  parseEnvContent,
  loadEnvFile,
  loadConfig,
  DEFAULT_SUBJECTS,
  DEFAULT_SCHEDULE_RULES
} = require('../../src/infrastructure/config/envConfig');

describe('envConfig', () => {
  it('parses .env content ignoring comments, blanks, quotes, and export prefix', () => {
    const raw = `
      # Comentario
      EMAIL_TO="destino@ejemplo.com"
      export SMTP_1_HOST='smtp.ejemplo.com'
      SMTP_1_PORT=587
      EMPTY_LINE_TEST=valor
    `;

    assert.deepEqual(parseEnvContent(raw), {
      EMAIL_TO: 'destino@ejemplo.com',
      SMTP_1_HOST: 'smtp.ejemplo.com',
      SMTP_1_PORT: '587',
      EMPTY_LINE_TEST: 'valor'
    });
  });

  it('loads .env file into targetEnv without overwriting already-set keys', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'email-sched-env-'));
    const envPath = path.join(tmpDir, '.env');
    fs.writeFileSync(envPath, 'EMAIL_TO=file@ejemplo.com\nSMTP_1_PASS=from-file\n');

    const targetEnv = { EMAIL_TO: 'override@ejemplo.com' };
    loadEnvFile(envPath, targetEnv);

    assert.equal(targetEnv.EMAIL_TO, 'override@ejemplo.com');
    assert.equal(targetEnv.SMTP_1_PASS, 'from-file');

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('loads multiple SMTP accounts sorted numerically and uses defaults when optional vars are omitted', () => {
    const config = loadConfig({
      EMAIL_TO: 'destino@ejemplo.com',
      SMTP_2_NAME: 'gmail',
      SMTP_2_HOST: 'smtp.gmail.com',
      SMTP_2_PORT: '465',
      SMTP_2_SECURE: 'true',
      SMTP_2_USER: 'user2@gmail.com',
      SMTP_2_PASS: 'pass2',
      SMTP_1_NAME: 'corp',
      SMTP_1_HOST: 'smtp.corp.com',
      SMTP_1_PORT: '587',
      SMTP_1_SECURE: 'false',
      SMTP_1_USER: 'user1@corp.com',
      SMTP_1_PASS: 'pass1'
    });

    assert.equal(config.recipient, 'destino@ejemplo.com');
    assert.equal(config.smtpAccounts.length, 2);
    assert.equal(config.smtpAccounts[0].name, 'corp');
    assert.equal(config.smtpAccounts[1].name, 'gmail');
    assert.equal(config.smtpAccounts[1].secure, true);
    assert.deepEqual(config.subjects, DEFAULT_SUBJECTS);
    assert.equal(config.scheduleRules.length, DEFAULT_SCHEDULE_RULES.length);
  });

  it('parses custom EMAIL_SUBJECTS and SCHEDULE_RULES from env', () => {
    const config = loadConfig({
      EMAIL_TO: 'destino@ejemplo.com',
      SMTP_1_HOST: 'smtp.corp.com',
      SMTP_1_PORT: '587',
      SMTP_1_USER: 'u@corp.com',
      SMTP_1_PASS: 'p',
      EMAIL_SUBJECTS: 'Aviso 1 | Aviso 2',
      SCHEDULE_RULES: '[{"daysOfWeek":[1,3,5],"hour":10,"minute":30}]'
    });

    assert.deepEqual(config.subjects, ['Aviso 1', 'Aviso 2']);
    assert.equal(config.scheduleRules.length, 1);
    assert.deepEqual(config.scheduleRules[0].daysOfWeek, [1, 3, 5]);
    assert.equal(config.scheduleRules[0].hour, 10);
    assert.equal(config.scheduleRules[0].minute, 30);
  });

  it('throws clear errors on missing EMAIL_TO, missing SMTP accounts, or invalid SCHEDULE_RULES', () => {
    assert.throws(() => loadConfig({}), /EMAIL_TO/);
    assert.throws(() => loadConfig({ EMAIL_TO: 'a@b.com' }), /At least one SMTP account/);
    assert.throws(
      () =>
        loadConfig({
          EMAIL_TO: 'a@b.com',
          SMTP_1_HOST: 'smtp.corp.com',
          SMTP_1_PORT: '587',
          SMTP_1_USER: 'u@corp.com',
          SMTP_1_PASS: 'p',
          SCHEDULE_RULES: '{bad-json'
        }),
      /Invalid SCHEDULE_RULES JSON/
    );
  });
});
