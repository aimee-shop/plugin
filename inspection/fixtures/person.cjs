// Test-only preload, copied beside the extracted MCPB. Trust just the
// ephemeral fixture key. Never ship a test hook in the plugin.
const { chromium } = require('playwright-core');
const { appendFileSync, readFileSync } = require('node:fs');
const { origin, pin } = JSON.parse(readFileSync('fixture.json'));
const trust = options => ({...options, args:[...options.args, '--ignore-certificate-errors-spki-list=' + pin]});
const anonymous = chromium.launchPersistentContext.bind(chromium);
chromium.launchPersistentContext = (dir, options) => anonymous(dir, trust(options));
const launch = chromium.launch.bind(chromium);
chromium.launch = async options => {
  if (options.headless !== false) throw new Error('Expected a visible window');
  const browser = await launch(trust(options));
  appendFileSync('windows', 'open ');
  browser.once('disconnected', () => appendFileSync('windows', 'closed '));
  const create = browser.newContext.bind(browser);
  browser.newContext = async options => {
    const context = await create(options);
    context.once('page', page => page.once('load', async () => {
      if (page.url() !== origin + '/gate') return;
      try {
        await page.locator('input[type=password]').fill('fixture-only-input');
        await page.locator('button').click();
      } catch {
        appendFileSync('windows', 'failed ');
      }
    }));
    return context;
  };
  return browser;
};
