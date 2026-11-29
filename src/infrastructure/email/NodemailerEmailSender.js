const nodemailer = require('nodemailer');
const { EmailSenderPort } = require('../../domain/ports/EmailSenderPort');

/**
 * Driven adapter implementing EmailSenderPort using Nodemailer's built-in SMTP transport.
 */
class NodemailerEmailSender extends EmailSenderPort {
  /**
   * @param {object} [deps]
   * @param {typeof nodemailer} [deps.nodemailerLib]
   */
  constructor({ nodemailerLib = nodemailer } = {}) {
    super();
    this.nodemailerLib = nodemailerLib;
  }

  /**
   * @param {import('../../domain/EmailMessage').EmailMessage} emailMessage
   * @param {import('../../domain/SmtpAccount').SmtpAccount} smtpAccount
   * @returns {Promise<object>}
   */
  async send(emailMessage, smtpAccount) {
    const transportConfig = {
      ...smtpAccount.toTransportConfig(),
      logger: false,
      debug: false
    };

    const transporter = this.nodemailerLib.createTransport(transportConfig);

    return new Promise((resolve, reject) => {
      transporter.sendMail(
        {
          to: emailMessage.to,
          from: emailMessage.from,
          subject: emailMessage.subject,
          html: emailMessage.html
        },
        (error, info) => {
          if (error) {
            reject(error);
            return;
          }
          resolve(info || {});
        }
      );
    });
  }
}

module.exports = { NodemailerEmailSender };
