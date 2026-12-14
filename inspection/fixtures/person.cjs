// Test-only preload, copied beside the extracted MCPB. Trust just the
// ephemeral fixture key. Never ship a test hook in the plugin.
const { chromium } = require('playwright-core');
const { appendFileSync, readFileSync } = require('node:fs');
const { origin, pin, ca } = JSON.parse(readFileSync('fixture.json'));
// Simulate a public CDN with a documentation address. Map only its pinned
// connections back to this fixture, including the anonymous Chrome control.
const dns = require('node:dns/promises');
const net = require('node:net');
const https = require('node:https');
const lookup = dns.lookup;
const connect = net.connect;
const get = https.get;
const cdn = '192.0.2.42';
dns.lookup = async (host, options) => {
  if (host === 'shop.fixture.test') return [{address:'127.0.0.1', family:4}];
  if (host === 'cdn.fixture.test') return [{address:cdn, family:4}];
  return lookup(host, options);
};
net.connect = (options, ...rest) => connect(options.host === cdn
  ? {...options, host:'127.0.0.1'} : options, ...rest);
https.get = (options, ...rest) => get(options.hostname === cdn
  ? {...options, hostname:'127.0.0.1', ca} : options, ...rest);
const trust = options => ({...options, args:[...options.args, '--ignore-certificate-errors-spki-list=' + pin]});
const anonymous = chromium.launchPersistentContext.bind(chromium);
chromium.launchPersistentContext = (dir, options) => anonymous(dir, trust(options));
const launch = chromium.launch.bind(chromium);
chromium.launch = async options => {
  if (options.headless !== false) throw new Error('Expected a visible window');
  // Assert the real sign-in contract above, then let the automated fixture
  // play the person without opening a window on the developer's desktop.
  const browser = await launch(trust({...options, headless:true}));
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
