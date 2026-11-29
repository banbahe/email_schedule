/**
 * Outbound port for sending emails through an SMTP or mail provider.
 */
class EmailSenderPort {
  /**
   * @param {import('../EmailMessage').EmailMessage} _emailMessage
   * @param {import('../SmtpAccount').SmtpAccount} _smtpAccount
   * @returns {Promise<{messageId?: string, response?: string}>}
   */
  async send(_emailMessage, _smtpAccount) {
    throw new Error('EmailSenderPort.send() must be implemented by an adapter');
  }
}

module.exports = { EmailSenderPort };
