const fs = require('node:fs');
const path = require('node:path');
const { SmtpAccount } = require('../../domain/SmtpAccount');
const { ScheduleRule } = require('../../domain/ScheduleRule');
const { isValidEmailAddress } = require('../../domain/validators');

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SCHEDULE_RULES = 50;
const DEFAULT_MIN_INTERVAL_MS = 60000;
const PLACEHOLDER_PASS_RE = /^(REEMPLAZAR_|cambia-esta-)/i;

const DEFAULT_SUBJECTS = Object.freeze([
  'Estimado Gabriel',
  'Excelente Día',
  '¿Como estas ?',
  '¡Gracias por la oportunidad!',
  'Tu resumen de operaciones',
  'Feedback',
  'Recordatorio',
  '¿Aún no lo has visto?',
  '¿Cómo puedo ayudarte?',
  'Necesito tu ayuda',
  '¡Últimas horas!',
  'Eventos corporativos',
  'Lanzamientos de nuevos productos o servicios'
]);

const DEFAULT_SCHEDULE_RULES = Object.freeze([
  { daysOfWeek: [0, 1, 2, 3, 4], hour: 7, minute: 59 },
  { daysOfWeek: [0, 1, 2, 3, 4], hour: 13, minute: 59 },
  { daysOfWeek: [0, 1, 2, 3, 4], hour: 17, minute: 59 },
  { daysOfWeek: [0, 1, 2, 3, 4], hour: 19, minute: 59 },
  { daysOfWeek: [0, 5, 6], hour: 12, minute: 59 }
]);

/**
 * Parses KEY=VALUE lines from a .env file string while blocking prototype pollution keys.
 * @param {string} content
 * @returns {Record<string, string>}
 */
function parseEnvContent(content) {
  const parsed = Object.create(null);
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIndex = normalized.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = normalized.slice(0, eqIndex).trim();
    if (!/^[A-Z0-9_]+$/i.test(key) || FORBIDDEN_KEYS.has(key)) {
      continue;
    }

    let value = normalized.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }

    Object.defineProperty(parsed, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true
    });
  }

  return { ...parsed };
}

/**
 * Loads key-value pairs from a .env file into targetEnv and verifies file permissions.
 * @param {string} [filePath]
 * @param {Record<string, string | undefined>} [targetEnv=process.env]
 * @param {{warn?: Function}} [logger=console]
 */
function loadEnvFile(
  filePath = path.resolve(process.cwd(), '.env'),
  targetEnv = process.env,
  logger = console
) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const stat = fs.statSync(filePath);
  if (process.platform !== 'win32' && (stat.mode & 0o077) !== 0) {
    const msg = `.env file (${path.basename(filePath)}) has overly permissive permissions; run chmod 600 .env`;
    if (parseBoolean(targetEnv.STRICT_ENV_PERMISSIONS)) {
      throw new Error(msg);
    }
    logger.warn?.(msg);
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const parsed = parseEnvContent(content);
  for (const [key, value] of Object.entries(parsed)) {
    if (FORBIDDEN_KEYS.has(key)) {
      continue;
    }
    if (targetEnv[key] === undefined) {
      targetEnv[key] = value;
    }
  }
}

function parseBoolean(value) {
  if (typeof value !== 'string') {
    return false;
  }
  return ['true', '1', 'yes'].includes(value.trim().toLowerCase());
}

function parseAllowedHosts(rawAllowed) {
  if (!rawAllowed || rawAllowed.trim() === '') {
    return null;
  }
  const hosts = rawAllowed
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return hosts.length > 0 ? new Set(hosts) : null;
}

function parseSmtpAccounts(env) {
  const allowPrivateHost = parseBoolean(env.ALLOW_PRIVATE_SMTP);
  const allowedHosts = parseAllowedHosts(env.SMTP_ALLOWED_HOSTS);
  const isProduction = String(env.NODE_ENV || '').toLowerCase() === 'production';

  const indices = new Set();
  for (const key of Object.keys(env)) {
    const match = /^SMTP_(\d+)_HOST$/.exec(key);
    if (match) {
      indices.add(Number(match[1]));
    }
  }

  const sortedIndices = [...indices].sort((a, b) => a - b);
  return sortedIndices.map((index) => {
    const prefix = `SMTP_${index}_`;
    const pass = env[`${prefix}PASS`];
    if (isProduction && typeof pass === 'string' && PLACEHOLDER_PASS_RE.test(pass.trim())) {
      throw new Error(`SMTP_${index}_PASS cannot use a placeholder password in production`);
    }

    const account = new SmtpAccount({
      name: env[`${prefix}NAME`],
      host: env[`${prefix}HOST`],
      port: env[`${prefix}PORT`],
      secure: parseBoolean(env[`${prefix}SECURE`]),
      user: env[`${prefix}USER`],
      pass,
      ciphers: env[`${prefix}CIPHERS`],
      allowPrivateHost
    });

    if (allowedHosts && !allowedHosts.has(account.host.toLowerCase())) {
      throw new Error(`SMTP host "${account.host}" is not in SMTP_ALLOWED_HOSTS allowlist`);
    }

    return account;
  });
}

function parseScheduleRules(rawRules) {
  if (!rawRules || rawRules.trim() === '') {
    return DEFAULT_SCHEDULE_RULES.map((rule) => new ScheduleRule(rule));
  }

  let parsed;
  try {
    parsed = JSON.parse(rawRules, (key, value) => {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new Error(`Disallowed key "${key}" in SCHEDULE_RULES`);
      }
      return value;
    });
  } catch (error) {
    throw new Error(`Invalid SCHEDULE_RULES JSON: ${error.message}`);
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('SCHEDULE_RULES must be a non-empty JSON array');
  }
  if (parsed.length > MAX_SCHEDULE_RULES) {
    throw new Error(`SCHEDULE_RULES exceeds maximum of ${MAX_SCHEDULE_RULES} rules`);
  }

  return parsed.map((rule) => new ScheduleRule(rule));
}

function parseMinIntervalMs(rawValue) {
  if (rawValue === undefined || rawValue.trim() === '') {
    return DEFAULT_MIN_INTERVAL_MS;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error('EMAIL_MIN_INTERVAL_MS must be a non-negative integer');
  }
  return parsed;
}

/**
 * Loads, validates, and returns hardened application configuration from env.
 * @param {Record<string, string | undefined>} [env=process.env]
 */
function loadConfig(env = process.env) {
  const recipient = env.EMAIL_TO;
  if (!isValidEmailAddress(recipient)) {
    throw new Error('Missing or invalid EMAIL_TO environment variable');
  }

  const smtpAccounts = parseSmtpAccounts(env);
  if (smtpAccounts.length === 0) {
    throw new Error('At least one SMTP account (SMTP_1_HOST, ...) must be configured');
  }

  const subjects =
    env.EMAIL_SUBJECTS && env.EMAIL_SUBJECTS.trim().length > 0
      ? env.EMAIL_SUBJECTS.split('|').map((s) => s.trim()).filter(Boolean)
      : [...DEFAULT_SUBJECTS];

  if (subjects.length === 0) {
    throw new Error('EMAIL_SUBJECTS must contain at least one non-empty subject');
  }

  const scheduleRules = parseScheduleRules(env.SCHEDULE_RULES);
  const minIntervalMs = parseMinIntervalMs(env.EMAIL_MIN_INTERVAL_MS);

  return {
    recipient: recipient.trim(),
    smtpAccounts,
    subjects,
    scheduleRules,
    minIntervalMs
  };
}

module.exports = {
  DEFAULT_SUBJECTS,
  DEFAULT_SCHEDULE_RULES,
  DEFAULT_MIN_INTERVAL_MS,
  parseEnvContent,
  loadEnvFile,
  loadConfig
};
