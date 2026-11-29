const path = require('node:path');
const { loadEnvFile, loadConfig } = require('./src/infrastructure/config/envConfig');
const { NodemailerEmailSender } = require('./src/infrastructure/email/NodemailerEmailSender');
const { FileTemplateProvider } = require('./src/infrastructure/templates/FileTemplateProvider');
const { NodeScheduleAdapter } = require('./src/infrastructure/scheduler/NodeScheduleAdapter');
const { SafeLogger } = require('./src/infrastructure/logging/SafeLogger');
const { SendScheduledEmailUseCase } = require('./src/application/SendScheduledEmailUseCase');
const { StartEmailSchedulerUseCase } = require('./src/application/StartEmailSchedulerUseCase');

/**
 * Composition root: loads configuration, wires hardened adapters to use cases, and starts scheduler.
 * @param {object} [options]
 * @param {string} [options.envPath]
 * @param {string} [options.templatesDir]
 * @param {Record<string, string | undefined>} [options.env]
 * @param {SafeLogger} [options.logger]
 */
function bootstrap({
  envPath = path.resolve(__dirname, '.env'),
  templatesDir = path.resolve(__dirname, 'templates'),
  env = process.env,
  logger = new SafeLogger()
} = {}) {
  loadEnvFile(envPath, env, logger);
  const config = loadConfig(env);

  const emailSender = new NodemailerEmailSender();
  const templateProvider = new FileTemplateProvider({
    templatesDir,
    subjects: config.subjects
  });
  const scheduler = new NodeScheduleAdapter();

  const sendEmailUseCase = new SendScheduledEmailUseCase({
    emailSender,
    templateProvider,
    smtpAccounts: config.smtpAccounts,
    recipient: config.recipient,
    minIntervalMs: config.minIntervalMs,
    logger
  });

  const startSchedulerUseCase = new StartEmailSchedulerUseCase({
    scheduler,
    rules: config.scheduleRules,
    sendEmailUseCase,
    logger
  });

  return startSchedulerUseCase.execute();
}

if (require.main === module) {
  const logger = new SafeLogger();
  const jobs = bootstrap({ logger });

  const shutdown = (signal) => {
    logger.info(`Received ${signal}; shutting down scheduled jobs`);
    for (const job of jobs) {
      job?.cancel?.();
    }
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error(`Unhandled rejection: ${reason instanceof Error ? reason.message : String(reason)}`);
  });
}

module.exports = { bootstrap };
