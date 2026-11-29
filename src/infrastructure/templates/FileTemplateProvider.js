const fs = require('node:fs/promises');
const path = require('node:path');
const { TemplateProviderPort } = require('../../domain/ports/TemplateProviderPort');
const { MAX_HTML_BYTES, assertSafeHtml } = require('../../domain/validators');

/**
 * Driven adapter reading HTML email templates securely from disk (OWASP A01/A03).
 */
class FileTemplateProvider extends TemplateProviderPort {
  /**
   * @param {object} params
   * @param {string} params.templatesDir
   * @param {string[]} params.subjects
   * @param {number} [params.maxBytes=MAX_HTML_BYTES]
   */
  constructor({ templatesDir, subjects, maxBytes = MAX_HTML_BYTES }) {
    super();
    if (!templatesDir || typeof templatesDir !== 'string') {
      throw new Error('FileTemplateProvider requires a valid templatesDir');
    }
    if (!Array.isArray(subjects) || subjects.length === 0) {
      throw new Error('FileTemplateProvider requires a non-empty subjects array');
    }

    this.templatesDir = path.resolve(templatesDir);
    this.subjects = [...subjects];
    this.maxBytes = maxBytes;
  }

  /**
   * @returns {Promise<string[]>}
   */
  async getSubjects() {
    return [...this.subjects];
  }

  /**
   * @returns {Promise<string[]>}
   */
  async getHtmlBodies() {
    const realRoot = await fs.realpath(this.templatesDir);
    const entries = await fs.readdir(realRoot, { withFileTypes: true });
    const htmlFiles = entries
      .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && entry.name.endsWith('.html'))
      .map((entry) => entry.name)
      .sort();

    if (htmlFiles.length === 0) {
      throw new Error(`No .html templates found in ${this.templatesDir}`);
    }

    return Promise.all(
      htmlFiles.map(async (fileName) => {
        const candidatePath = path.join(realRoot, fileName);
        const realFilePath = await fs.realpath(candidatePath);
        if (!realFilePath.startsWith(`${realRoot}${path.sep}`)) {
          throw new Error(`Blocked path traversal attempt for template "${fileName}"`);
        }

        const stat = await fs.stat(realFilePath);
        if (stat.size > this.maxBytes) {
          throw new Error(`Template "${fileName}" exceeds maximum size of ${this.maxBytes} bytes`);
        }

        const content = await fs.readFile(realFilePath, 'utf8');
        assertSafeHtml(content, this.maxBytes);
        return content;
      })
    );
  }
}

module.exports = { FileTemplateProvider };
