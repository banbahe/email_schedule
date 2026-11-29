const crypto = require('node:crypto');
const { EmailMessage } = require('../domain/EmailMessage');
const { isValidEmailAddress } = require('../domain/validators');

/**
 * Use case responsible for composing and sending a scheduled email
 * with overlap protection, optional rate cooldown, and SMTP fallback.
 */
class SendScheduledEmailUseCase {
  #isExecuting = false;
  #lastSentAt = 0;

  /**
   * @param {object} deps
   * @param {import('../domain/ports/EmailSenderPort').EmailSenderPort} deps.emailSender
   * @param {import('../domain/ports/TemplateProviderPort').TemplateProviderPort} deps.templateProvider
   * @param {import('../domain/SmtpAccount').SmtpAccount[]} deps.smtpAccounts
   * @param {string} deps.recipient
   * @param {() => number} [deps.randomFn]
   * @param {() => number} [deps.nowFn=Date.now]
   * @param {number} [deps.minIntervalMs=0]
   * @param {{info?: Function, warn?: Function, error?: Function}} [deps.logger=console]
   */
  constructor({
    emailSender,
    templateProvider,
    smtpAccounts,
    recipient,
    randomFn = defaultCryptoRandom,
    nowFn = Date.now,
    minIntervalMs = 0,
    logger = console
  }) {
    if (!emailSender || typeof emailSender.send !== 'function') {
      throw new Error('SendScheduledEmailUseCase requires an emailSender port');
    }
    if (
      !templateProvider ||
      typeof templateProvider.getSubjects !== 'function' ||
      typeof templateProvider.getHtmlBodies !== 'function'
    ) {
      throw new Error('SendScheduledEmailUseCase requires a templateProvider port');
    }
    if (!Array.isArray(smtpAccounts) || smtpAccounts.length === 0) {
      throw new Error('SendScheduledEmailUseCase requires at least one SmtpAccount');
    }
    if (!isValidEmailAddress(recipient)) {
      throw new Error('SendScheduledEmailUseCase requires a valid recipient email');
    }
    if (!Number.isFinite(minIntervalMs) || minIntervalMs < 0) {
      throw new Error('SendScheduledEmailUseCase requires a non-negative minIntervalMs');
    }

    this.emailSender = emailSender;
    this.templateProvider = templateProvider;
    this.smtpAccounts = smtpAccounts;
    this.recipient = recipient.trim();
    this.randomFn = randomFn;
    this.nowFn = nowFn;
    this.minIntervalMs = minIntervalMs;
    this.logger = logger;
  }

  /**
   * Picks content randomly and attempts delivery, falling back across SMTP accounts on error.
   * @returns {Promise<{account: object, subject: string, result: object}>}
   */
  async execute() {
    if (this.#isExecuting) {
      throw new Error('Email delivery already in progress; skipping overlapping execution');
    }

    const now = this.nowFn();
    if (this.minIntervalMs > 0 && this.#lastSentAt > 0 && now - this.#lastSentAt < this.minIntervalMs) {
      throw new Error('Email delivery rate limit cooldown active');
    }

    this.#isExecuting = true;
    try {
      const [subjects, bodies] = await Promise.all([
        this.templateProvider.getSubjects(),
        this.templateProvider.getHtmlBodies()
      ]);

      if (!Array.isArray(subjects) || subjects.length === 0) {
        throw new Error('No email subjects available');
      }
      if (!Array.isArray(bodies) || bodies.length === 0) {
        throw new Error('No HTML email bodies available');
      }

      const subject = pickRandom(subjects, this.randomFn);
      const html = pickRandom(bodies, this.randomFn);
      const startIndex = pickIndex(this.smtpAccounts.length, this.randomFn);

      const errors = [];
      for (let offset = 0; offset < this.smtpAccounts.length; offset += 1) {
        const account = this.smtpAccounts[(startIndex + offset) % this.smtpAccounts.length];
        const message = new EmailMessage({
          to: this.recipient,
          from: account.user,
          subject,
          html
        });

        try {
          this.logger.info?.(`Attempting email delivery via ${account.name}`);
          const result = await this.emailSender.send(message, account);
          this.#lastSentAt = this.nowFn();
          this.logger.info?.(`Message sent via ${account.name}`);
          return {
            account: account.toSafeSummary(),
            subject: message.subject,
            result: result || {}
          };
        } catch (error) {
          const safeMsg = sanitizeErrorMessage(error);
          errors.push({ account: account.name, message: safeMsg });
          this.logger.warn?.(`Failed delivery via ${account.name}: ${safeMsg}`);
        }
      }

      const details = errors.map((e) => `${e.account}: ${e.message}`).join('; ');
      const aggregatedError = new Error(`All SMTP accounts failed to send email (${details})`);
      this.logger.error?.(aggregatedError.message);
      throw aggregatedError;
    } finally {
      this.#isExecuting = false;
    }
  }
}

function defaultCryptoRandom() {
  return crypto.randomInt(0, 0x100000000) / 0x100000000;
}

function pickIndex(length, randomFn) {
  const index = Math.floor(randomFn() * length);
  return Math.max(0, Math.min(length - 1, index));
}

function pickRandom(items, randomFn) {
  return items[pickIndex(items.length, randomFn)];
}

function sanitizeErrorMessage(error) {
  const raw = error && typeof error.message === 'string' ? error.message : 'Unknown error';
  return raw.replace(/[\r\n\x00-\x1f\x7f]/g, ' ').slice(0, 200);
}

module.exports = { SendScheduledEmailUseCase };
