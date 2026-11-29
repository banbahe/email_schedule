const CONTROL_CHARS_RE = /[\r\n\x00-\x1f\x7f]/g;
const SECRET_KV_RE = /\b(pass(?:word)?|secret|token|authorization|auth)\s*([:=])\s*([^\s,;]+)/gi;

/**
 * Sanitizes log text against log injection (CWE-117) and accidental secret leakage.
 * @param {unknown} message
 * @returns {string}
 */
function sanitizeLogMessage(message) {
  const str = typeof message === 'string' ? message : String(message ?? '');
  return str
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(SECRET_KV_RE, '$1$2[REDACTED]')
    .trim();
}

/**
 * Structured JSON logger with automatic log-injection and secret redaction (OWASP A09).
 */
class SafeLogger {
  /**
   * @param {object} [deps]
   * @param {(line: string) => void} [deps.writeOut]
   * @param {(line: string) => void} [deps.writeErr]
   */
  constructor({ writeOut = console.log, writeErr = console.error } = {}) {
    this.writeOut = writeOut;
    this.writeErr = writeErr;
  }

  info(message, meta) {
    this.#emit('info', message, meta, this.writeOut);
  }

  warn(message, meta) {
    this.#emit('warn', message, meta, this.writeErr);
  }

  error(message, meta) {
    this.#emit('error', message, meta, this.writeErr);
  }

  #emit(level, message, meta, writer) {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      message: sanitizeLogMessage(message)
    };

    if (meta && typeof meta === 'object') {
      entry.meta = redactMeta(meta);
    }

    writer(JSON.stringify(entry));
  }
}

function redactMeta(meta) {
  const clean = {};
  for (const [key, value] of Object.entries(meta)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    if (/pass|secret|token|auth/i.test(key)) {
      clean[key] = '[REDACTED]';
    } else if (typeof value === 'string') {
      clean[key] = sanitizeLogMessage(value);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

module.exports = { SafeLogger, sanitizeLogMessage };
