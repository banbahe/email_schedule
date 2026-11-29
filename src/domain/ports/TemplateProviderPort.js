/**
 * Outbound port for retrieving available email subjects and HTML templates.
 */
class TemplateProviderPort {
  /**
   * @returns {Promise<string[]>}
   */
  async getSubjects() {
    throw new Error('TemplateProviderPort.getSubjects() must be implemented by an adapter');
  }

  /**
   * @returns {Promise<string[]>}
   */
  async getHtmlBodies() {
    throw new Error('TemplateProviderPort.getHtmlBodies() must be implemented by an adapter');
  }
}

module.exports = { TemplateProviderPort };
