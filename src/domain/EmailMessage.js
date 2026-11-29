const {
  MAX_SUBJECT_LENGTH,
  isNonEmptyString,
  hasControlChars,
  isValidEmailAddress,
  assertSafeHtml
} = require('./validators');

/**
 * Domain entity representing an outbound email message with header-injection
 * and active-content protections (OWASP A03).
 */
class EmailMessage {
  /**
   * @param {object} params
   * @param {string} params.to
   * @param {string} params.from
   * @param {string} params.subject
   * @param {string} params.html
   */
  constructor({ to, from, subject, html }) {
    if (!isValidEmailAddress(to)) {
      throw new Error('EmailMessage requires a valid "to" email address');
    }
    if (!isValidEmailAddress(from)) {
      throw new Error('EmailMessage requires a valid "from" email address');
    }
    if (!isNonEmptyString(subject) || hasControlChars(subject)) {
      throw new Error('EmailMessage requires a non-empty "subject" without control characters');
    }
    const trimmedSubject = subject.trim();
    if (trimmedSubject.length > MAX_SUBJECT_LENGTH) {
      throw new Error(`EmailMessage "subject" exceeds ${MAX_SUBJECT_LENGTH} characters`);
    }

    assertSafeHtml(html);

    this.to = to.trim();
    this.from = from.trim();
    this.subject = trimmedSubject;
    this.html = html;
    Object.freeze(this);
  }
}

module.exports = { EmailMessage };
