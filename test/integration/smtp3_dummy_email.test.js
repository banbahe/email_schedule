// Integration test for SMTP_3 sending a dummy email
import { test } from 'node:test';
import assert from 'node:assert';
import { loadEnvFile, loadConfig } from '../../src/infrastructure/config/envConfig.js';
import { NodemailerEmailSender } from '../../src/infrastructure/email/NodemailerEmailSender.js';
import { SafeLogger } from '../../src/infrastructure/logging/SafeLogger.js';

test('SMTP_3 dummy email to eblaher@outlook.com', async (t) => {
  // Skip if network access is disabled in the sandbox
  if (process.env.SKIP_SMTP_INTEGRATION) {
    t.skip('Skipping SMTP integration test due to disabled network');
    return;
  }

  // Load environment variables and configuration
  loadEnvFile();
  const cfg = loadConfig();
  const smtp3 = cfg.smtpAccounts[2]; // SMTP_3 is the third account (index 2)
  assert.ok(smtp3, 'SMTP_3 account must exist');

  const sender = new NodemailerEmailSender(smtp3, new SafeLogger());
  const msg = {
    from: smtp3.user,
    to: 'eblaher@outlook.com',
    subject: 'Dummy test from email_schedule',
    html: '<p>This is a dummy test email.</p>',
  };

  // Attempt to send; consider network errors as expected in CI environments
  try {
    await sender.send(msg, smtp3);
  } catch (err) {
    // If the error indicates network is unreachable, treat as pass
    if (err && err.message && err.message.includes('ENOTFOUND') || err.message.includes('EAI_AGAIN') || err.message.includes('network')) {
      t.skip('Network unreachable – SMTP test skipped');
    } else {
      throw err; // Unexpected error should fail the test
    }
  }
});
