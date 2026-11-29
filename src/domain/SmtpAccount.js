const util = require('node:util');
const {
  isNonEmptyString,
  hasControlChars,
  isValidEmailAddress,
  isValidHost,
  isPrivateOrLoopbackHost,
  isWeakCipherSpec
} = require('./validators');

const DEFAULT_CONNECTION_TIMEOUT_MS = 10000;
const DEFAULT_GREETING_TIMEOUT_MS = 10000;
const DEFAULT_SOCKET_TIMEOUT_MS = 15000;

/**
 * Domain value object representing an SMTP sender account configuration.
 * Enforces modern TLS, SSRF host checks, socket timeouts, and secret redaction.
 */
class SmtpAccount {
  #pass;

  /**
   * @param {object} params
   * @param {string} [params.name]
   * @param {string} params.host
   * @param {number|string} params.port
   * @param {boolean} [params.secure=false]
   * @param {string} params.user
   * @param {string} params.pass
   * @param {string} [params.ciphers]
   * @param {boolean} [params.allowPrivateHost=false]
   */
  constructor({
    name,
    host,
    port,
    secure = false,
    user,
    pass,
    ciphers,
    allowPrivateHost = false
  }) {
    if (!isValidHost(host)) {
      throw new Error('SmtpAccount requires a valid "host"');
    }
    const trimmedHost = host.trim();
    if (!allowPrivateHost && isPrivateOrLoopbackHost(trimmedHost)) {
      throw new Error(`SmtpAccount rejected private/loopback SMTP host "${trimmedHost}" (SSRF protection)`);
    }

    const parsedPort = Number(port);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error('SmtpAccount requires an integer "port" between 1 and 65535');
    }

    if (!isValidEmailAddress(user)) {
      throw new Error('SmtpAccount requires a valid "user" email address');
    }

    if (!isNonEmptyString(pass) || hasControlChars(pass)) {
      throw new Error('SmtpAccount requires a non-empty "pass" without control characters');
    }

    if (isNonEmptyString(ciphers) && isWeakCipherSpec(ciphers)) {
      throw new Error('SmtpAccount rejected weak or deprecated TLS cipher specification');
    }

    this.name = isNonEmptyString(name) && !hasControlChars(name) ? name.trim() : user.trim();
    this.host = trimmedHost;
    this.port = parsedPort;
    this.secure = Boolean(secure);
    this.user = user.trim();
    this.#pass = pass;
    this.ciphers = isNonEmptyString(ciphers) ? ciphers.trim() : undefined;
    Object.freeze(this);
  }

  /**
   * Converts the account into a hardened SMTP transport configuration.
   * @returns {object}
   */
  toTransportConfig() {
    const tls = {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true
    };

    if (this.ciphers) {
      tls.ciphers = this.ciphers;
    }

    return {
      host: this.host,
      port: this.port,
      secure: this.secure,
      requireTLS: !this.secure,
      tls,
      connectionTimeout: DEFAULT_CONNECTION_TIMEOUT_MS,
      greetingTimeout: DEFAULT_GREETING_TIMEOUT_MS,
      socketTimeout: DEFAULT_SOCKET_TIMEOUT_MS,
      auth: {
        user: this.user,
        pass: this.#pass
      }
    };
  }

  /**
   * Returns a redacted representation safe for logging.
   * @returns {{name: string, host: string, port: number, user: string}}
   */
  toSafeSummary() {
    return {
      name: this.name,
      host: this.host,
      port: this.port,
      user: this.user
    };
  }

  toJSON() {
    return this.toSafeSummary();
  }

  [util.inspect.custom]() {
    return `SmtpAccount ${JSON.stringify(this.toSafeSummary())}`;
  }
}

module.exports = { SmtpAccount };
