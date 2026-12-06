# Aimee Agent Plugin

Official Aimee plugin (`aimee`) for AI coding agents.
One skills source ships to every supported client:

- Claude Code (plugin marketplace in this repo)
- Cursor Marketplace / Grok Bot (`.cursor-plugin/plugin.json`)
- Agent Plugins 1.0 clients: Cursor, Codex CLI, VS Code / GitHub Copilot,
  Kiro (`dist/agent-plugins/aimee-shop`)
- Claude Desktop and claude.ai (plugin marketplace, or the hosted MCP server
  as a custom connector)
- ChatGPT / Codex OpenAI adapter (`dist/openai/`, local marketplace)
- Grok Build (`dist/grok/aimee-shop`, marketplace manifest in this repo)

The plugin gives the agent everything it needs to build and operate an Aimee
e-commerce store **and** to design apps and connectors on the Aimee app
platform:

- The hosted MCP server (connected automatically over HTTPS):
  `whoami`, knowledge search (`search_knowledge`), SDK method lookup, API
  introspection, and live store operations (`sdk_read`, `sdk_write`,
  `sdk_destructive` when enabled)
- Storefront skills: `store-builder`, `choose-aimee`, `setup`, `set-scope`,
  `scaffold`, `products`, `integrate-sdk`, `launch-checklist`,
  `accessibility-audit`, `search`
- App developer skills: `build-app`, `connector-dev`, `webhooks-events`
- Agents (Claude Code and Grok packagings only; Agent Plugins 1.0 does not
  carry agents): `aimee-integration-reviewer`, `aimee-launch-auditor`,
  `aimee-accessibility-reviewer`, `app-integration-reviewer`

## Install

### Claude Code

```bash
claude plugin marketplace add aimee-shop/plugin
claude plugin install aimee@aimee
```

### Claude Desktop and claude.ai

Plugin (skills and the MCP server together): open Customize > Plugins, choose
Add > Add marketplace, enter `aimee-shop/plugin`, then install `aimee`.

MCP server only, as a custom connector:

1. Open Customize > Connectors, click "+ Add", then "Add custom connector".
   On Team and Enterprise plans an Owner adds it under Organization
   settings > Connectors (Add > Custom > Web); members then click "Connect"
   under Customize > Connectors.
2. Enter the server URL `https://mcp.aimee.shop/mcp` and click "Continue".
3. Set "Sign-in method" to "OAuth" and click "Add".
4. Click "Connect" on the Aimee connector and sign in with your Aimee
   account in the page that opens.
5. In a chat, click "+" in the message box, open "Connectors", and turn
   Aimee on for that conversation.

Menu names are from Anthropic's custom connectors help article
(support.claude.com, "Get started with custom connectors using remote MCP")
and can change. Skills are not part of a custom connector; install the
plugin to get them.

### ChatGPT and Codex (OpenAI adapter)

Use the generated OpenAI pack, not the Claude Code source tree.
Codex requires `.agents/plugins/marketplace.json` inside the marketplace
root (a bare `marketplace.json` is not a supported manifest).

```bash
# from a clone of this repository
codex plugin marketplace add ./dist/openai
codex plugin add aimee@aimee
```

Adding the repository root also works; it loads `.agents/plugins/marketplace.json`
which points at `dist/openai/aimee-shop`.

Or install from Codex `/plugins` or ChatGPT desktop Plugins Directory.
First MCP use opens the browser for OAuth. There is no API key in the
plugin. `whoami` requires that OAuth session; unauthenticated `/mcp` is 401.

ChatGPT desktop can also read `.agents/plugins/marketplace.json` in a
checkout of this repo (restart the app after adding it). Do not add a
ChatGPT developer-mode `plugin_asdk_app...` id to this pack.

The portable Agent Plugins package without OpenAI listing metadata remains
at `dist/agent-plugins/aimee-shop`.

Public Git source is https://github.com/aimee-shop/plugin. Clone it, then
add `./dist/openai` or the repository root as above.

This pack is a source install only. It is not listed in the OpenAI Plugins
Directory.

### Cursor and Grok Bot

Grok Bot plugins are Cursor marketplace plugins. This repository ships a
Cursor pack at `.cursor-plugin/plugin.json` (skills and MCP pointer from
`dist/agent-plugins/aimee-shop`).

Once the listing is live, install from the Cursor Marketplace, or in Grok
Bot open Marketplace, choose Aimee, and Add (the browser opens for
OAuth). Until then, add this repository through Customize (Plugins) or a
team marketplace. The Agent Plugins 1.0 package is at
`dist/agent-plugins/aimee-shop` (root `plugin.json`).

The hosted MCP URL is `https://mcp.aimee.shop/mcp` (OAuth; no API key).
**Grok Bot templates do not copy custom MCP URLs.** A Bot shared as a
template must tell copies to install this plugin (or add that MCP URL)
on first run.

To try it: ask the agent to build an online store. It should run the
`store-builder` journey, connect Aimee MCP, run `whoami`, and respect a
platform the user already chose.

### VS Code / GitHub Copilot

Run the "Chat: Install Plugin From Source" command with this repository's
URL, or add the repository under the `chat.plugins.marketplaces` setting.
The package path is `dist/agent-plugins/aimee-shop`.

### Kiro

Copy the skill directories from `dist/agent-plugins/aimee-shop/skills/` into
`.kiro/skills/` (project) or `~/.kiro/skills/` (user), and add the MCP
server from `dist/agent-plugins/aimee-shop/mcp.json` to your Kiro MCP config.

### Grok Build

This repository is also a Grok plugin marketplace
(`.grok-plugin/marketplace.json`). Add it as a marketplace source in Grok
(Grok also reads Claude Code marketplaces directly), then:

```
grok plugin install aimee --trust
```

### Authentication (all clients)

The first time an Aimee MCP tool is used, your client opens the browser for
OAuth (in Claude Code, run `/mcp` if it does not prompt). Tokens are stored
and refreshed automatically. The hosted `/mcp` endpoint requires
authentication; unauthenticated calls return 401. There are no anonymous
knowledge tools on this endpoint.

Requirements:

- An Aimee account for auth and live store operations
- Signup, payment card, and legal terms are human takeovers in the browser
- For the `scaffold` and `integrate-sdk` skills only: follow the skill's
  current package-install steps; `scaffold` uses the public GitHub starter
  (`aimee-shop/storefront-starter`, tag `v0.1.0`)

## What this plugin runs and sends

Runs on your machine:

- Skills and agents are Markdown instructions the agent follows. The plugin
  ships no scripts, binaries or hooks, and starts no local process.
- Commands a skill has the agent run, in your project directory, when you ask
  for that workflow: `scaffold` and `store-builder` download the public
  storefront starter (`aimee-shop/storefront-starter`, tag `v0.1.0`, from
  github.com by tarball or `git clone`), then run `git init`, `npm ci`,
  `npx tsc --noEmit`, `npm run build` and `npm run dev` (local preview).
  `integrate-sdk` runs `npm install @aimee.shop/sdk`. `accessibility-audit`
  can add Playwright and axe or run Lighthouse CI. `choose-aimee` and
  `store-builder` open the Aimee signup page in your browser and stop.
  Packages come from the public npm registry; no npm token is used.
- The review agents read your project files and may run read-only checks
  such as `npm run lint`.

Sent to Aimee (`mcp.aimee.shop`, sign-in at `auth.aimee.shop`):

- MCP tool calls: search text for `search_knowledge`, SDK method names and
  their arguments for `sdk_read`, `sdk_write` and `sdk_destructive` (for
  example the product fields you ask the agent to create), and the scope
  from `set_scope`.
- `X-Aimee-Tenant` and `X-Aimee-Store` headers, only in the Claude Code
  packaging, taken from `AIMEE_TENANT` and `AIMEE_STORE`. They hold ids,
  not credentials, and are empty when those variables are unset.
- Your OAuth access token, as a bearer token on each MCP request. Your
  client does the sign-in and stores the token. The plugin never sees it.

Not sent: your source code, local files, `.env` files, or storefront API
keys. The plugin has no telemetry and no analytics. Skills tell the agent
never to print, store or commit keys. Requests to github.com and npm go to
those hosts, not to Aimee.

Writes: `sdk_write` creates and updates data on the first call, so the
skills ask for your go-ahead first. `sdk_destructive` (deletes, cancels,
refunds, charges, bulk and status changes) takes two calls, and the server
cannot tell whether a person or the model sent the second one.

## Example prompts

- "Run whoami and tell me which organization and store I am connected to."
  Uses `whoami`.
- "How do I create a product with variants in the Aimee SDK? Show the
  method and its types." Uses `search_knowledge`, `get_sdk_method` and
  `get_type_definition`.
- "List my first 10 products with their prices and stock." Uses `sdk_read`.
- "Create a product called Test Mug at 14.00 USD in my store." Uses
  `sdk_write` after asking you to confirm the fields.
- "Delete the product called Test Mug." Uses `sdk_destructive`: the first
  call returns a summary, and the delete runs only after you confirm.

## Status

Current version is **0.0.12**. Aimee public versions start at 0.0.1; 0.0.2
adds the store-builder journey; 0.0.3 publishes the public GitHub source
and SoClean install steps; 0.0.4 adds the `accessibility-audit` skill and
`aimee-accessibility-reviewer` agent; 0.0.5 corrects WCAG citations and
the Playwright + axe example in them; 0.0.6 points both at the public
storefront accessibility docs guide; 0.0.7 updates the skills for
`@aimee.shop/sdk` 0.21.0 (checkout payment preparation, starter tax rates,
shipping taxability, PO box rates, Subscribe & Save plans, shopper account
pages) and adds the logo to the Cursor pack; 0.0.8 corrects write-confirmation
wording (not every MCP write confirms; deletes always do); 0.0.9 adds the
LICENSE, directory listing fields, and removes dev and staging hosts from
user-facing text; 0.0.10 replaces the single SDK call tool with
`sdk_read`, `sdk_write` and `sdk_destructive` to match the hosted server;
0.0.11 adds Claude Desktop and claude.ai steps, the runs-and-sends section
and example prompts to the README, adds `displayName` to the plugin manifest,
and removes the OpenAI submission notes; 0.0.12 matches the hosted server's
10-tool list (`list_sdk_methods`, deletes through `sdk_destructive`). If a client still has a 0.5.x Aimee
pack cached, reinstall; 0.0.x is not an older 0.5 release.

Keep these four states distinct. Packaging is not marketplace approval.

- Local / source install: clone this repo and add `dist/openai` (Codex /
  ChatGPT) or the Claude / Cursor / Grok packagings documented above.
- Public GitHub source: `https://github.com/aimee-shop/plugin`. Claude Code
  install is `claude plugin marketplace add aimee-shop/plugin` then
  `claude plugin install aimee@aimee`.
- Production connection: `https://mcp.aimee.shop/health` returns 200;
  unauthenticated `https://mcp.aimee.shop/mcp` returns 401. Health 200 is
  not standing-production proof. OAuth metadata on that host names
  `mcp.aimee.shop` with sign-in at `auth.aimee.shop`. Do not claim
  standing production until it is announced.
- Directory listings (Anthropic, OpenAI, Cursor / Grok Bot): none is
  implied by this repo. Each is a separate submission.

Public docs: `https://docs.aimee.shop` (build guide:
`/docs/guides/build-a-store-with-ai`). Signup:
`https://admin.aimee.shop/signup`. Site, privacy, and terms: `https://aimee.shop`,
`https://aimee.shop/privacy`, `https://aimee.shop/terms`.

All packagings connect to the hosted MCP gateway at
`https://mcp.aimee.shop/mcp`.

## Docs and support

- Documentation: https://docs.aimee.shop
- Support: support@aimee.shop
- SoClean developer install: [docs/soclean-install.md](docs/soclean-install.md)
- Internal dogfood script (contributors): [docs/dogfood-test.md](docs/dogfood-test.md)

## What's in this repo

```
.claude-plugin/marketplace.json   -- Claude Code marketplace (slug: aimee, plugin: aimee)
.grok-plugin/marketplace.json     -- Grok marketplace manifest (generated)
.cursor-plugin/plugin.json        -- Cursor / Grok Bot marketplace pack (generated)
.agents/plugins/marketplace.json  -- ChatGPT desktop / Codex repo marketplace (generated)
aimee-shop/                       -- SOURCE OF TRUTH for all packagings
  .claude-plugin/plugin.json      -- plugin manifest
  .mcp.json                       -- remote pointer to the hosted MCP server
  skills/                         -- guided skills (storefront + app developer)
  agents/                         -- review and audit agents
  assets/                         -- listing logo and composer icon
scripts/build-packagings.mjs      -- generates dist/ + marketplace packs from aimee-shop/
scripts/publish-github.sh         -- publish canonical main to the public GitHub repo
dist/agent-plugins/aimee-shop/    -- GENERATED Agent Plugins 1.0 package
dist/grok/aimee-shop/             -- GENERATED Grok Build package
dist/openai/                      -- GENERATED ChatGPT/Codex adapter
docs/                             -- SoClean install, contributor dogfood
```

Edit skills and agents only under `aimee-shop/`, then run
`node scripts/build-packagings.mjs` and commit the regenerated outputs. CI
fails if the generated packagings are stale.

There is no local runtime to install -- every packaging points at the hosted
MCP server over HTTPS and the client handles OAuth.

## Release

Publish the public GitHub repository only from a clean checkout of canonical
main, after that pipeline is green:

```bash
scripts/publish-github.sh
```

`scripts/publish-github.sh --check` runs the same checks and does not push.
The script uses the existing GitHub SSH login. It refuses a dirty tree, a
commit that is not `origin/main`, and a non-fast-forward update.

This GitHub repository is the public publish target. Issues are disabled.
Questions and bug reports: support@aimee.shop.
