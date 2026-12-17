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

The plugin connects the agent to an Aimee store and adds the steps the tools
do not do on their own:

- The hosted MCP server (connected automatically over HTTPS):
  `whoami`, knowledge search (`search_knowledge`), SDK method lookup, API
  introspection, and live store operations (`sdk_read`, `sdk_write`,
  `sdk_destructive` when enabled)
- Seven skills cover work the MCP tools do not do on their own.
  - `setup`: sign in, pick the store, create store settings, shipping and
    taxes in the order that works, and a read-only launch check
  - `products`: add one product or a list (product, variant SKU, price in
    a market, optional stock)
  - `build-storefront`: a Next.js storefront from the public starter or the
    SDK in an existing app, keys, local preview, sandbox test checkout and
    accessibility checks
  - `inspect-storefront` traces a region to a CMS source or code file
    and reports the evidence and what remains unknown. It works with
    store access, project access, both or neither.
  - `content`: change pages, sections, product pages, menus, footer,
    redirects and styling in the store's CMS, and name what the CMS cannot
    do yet
  - `custom-block`: check the catalog, then define, render and register a
    storefront block only if the store needs a new type
  - `build-app`: an app that receives signed store events, from manifest to
    verified endpoint
- One agent, `aimee-code-reviewer`: a report-only review of storefront and
  app code. Agents ship in the Claude Code and Grok packagings only, and
  Claude chat does not run them; skills never depend on it

## Install

### Claude Code

```bash
claude plugin marketplace add aimee-shop/plugin
claude plugin install aimee@aimee
```

### Claude Desktop and claude.ai

Open Customize > Plugins, choose
Add > Add marketplace, enter `aimee-shop/plugin`, then install `aimee`.

The Claude plugin includes read-only layout checks in local Cowork and
Claude Code. It uses an installed Chrome or Edge when needed. You do not
need a separate extension or automation tool. In Chat, the content skill
uses the hosted CMS and any connected browser.

You can also connect just the hosted MCP server as a custom connector.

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
checkout of this repo (restart the app after adding it).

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

To try it: ask the agent to build an online store. It should connect Aimee
MCP, run `whoami`, and follow the `build-storefront` skill.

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
- For the `build-storefront` skill only: Node.js and npm. It uses the
  public GitHub starter (`aimee-shop/storefront-starter`, tag `v0.1.2`)

## What this plugin runs and sends

Runs on your machine:

- For layout checks the Claude plugin's local helper visits the pages you request and
  returns measurements to your conversation. If a site requires sign-in,
  the helper asks before opening a temporary browser window. Sign in on
  the site itself. Access ends with the task or after inactivity.
- Skills and agents are Markdown instructions the agent follows. In Claude
  Code, a local shell or PowerShell hook checks skill and Aimee SDK calls.
  It keeps a few ids (loaded skill, edited, checked and previewed entry ids)
  in a folder named for the session in temporary storage. It shows at most
  one content reminder, blocks a CMS or theme edit until the content skill
  has loaded, blocks nested adds with incomplete targets, and
  blocks a publish with no current draft check. It sends no data over the
  network and stores no tokens, links or store content.
- Commands a skill has the agent run, in your project directory, when you ask
  for that workflow: `build-storefront` downloads the public storefront
  starter (`aimee-shop/storefront-starter`, tag `v0.1.2`, from github.com by
  tarball or `git clone`), then runs `git init`, `npm ci`,
  `npx tsc --noEmit`, `npm run build` and `npm run dev` (local preview). In
  an existing app it runs `npm install @aimee.shop/sdk`. For accessibility
  checks it can add Playwright and axe or run Lighthouse CI. `build-app`
  writes a manifest and endpoint code in your project. `custom-block` pairs
  a definition with a component in your storefront project. `setup` gives you the
  Aimee signup link when the account has no organization.
  Packages come from the public npm registry; no npm token is used.
- When you request storefront development or inspection, `inspect-storefront`
  can read relevant files in your authorized workspace. It skips secrets,
  credentials and environment files. It makes no file or store changes.
  After a lasting decision or correction, it can suggest a short note
  about the app, who controls each region and which style tokens to use.
  `build-storefront` can save that note in your project instructions
  only after you approve the text and location.
- The review agent reads your project files and may run read-only checks
  such as `npm run lint`.

Sent to Aimee (`mcp.aimee.shop`, sign-in at `auth.aimee.shop`):

- MCP tool calls: search text for `search_knowledge`, SDK method names and
  their arguments for `sdk_read`, `sdk_write` and `sdk_destructive` (for
  example product fields or the block definitions you approve for upload), and the scope
  from `set_scope`. The plugin sends no tenant or store headers and reads
  no environment variables.
- Your OAuth access token, as a bearer token on each MCP request. Your
  client does the sign-in and stores the token. The plugin never sees it.

Not sent: your source code, local files, `.env` files, or storefront API
keys. The plugin has no telemetry and no analytics. Skills tell the agent
never to print, store or commit keys. Requests to github.com and npm go to
those hosts, not to Aimee.

Writes: `sdk_write` creates and updates data on the first call, so the
skills ask for your go-ahead first. `sdk_destructive` (deletes, cancels,
bulk and status changes) takes two calls, and the server cannot tell
whether a person or the model sent the second one. Refunds, charges and
user or role-assignment changes are not available through the plugin; a
person does them in the Aimee admin.

## Works best with a browser tool

A browser tool is optional. It lets the agent check visual changes, hover
and click behavior. Keep your current browser if it already has the pages
or sign-in you need.

The Claude plugin includes its own layout helper. Other formats use
connected browser tools. An existing Playwright MCP connection can help
with repeated responsive checks. You can also continue without a browser connection.
The agent gives you the draft preview link when available and tells you
what to check.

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

Current version is **0.1.8**. If a client still has a 0.5.x Aimee pack
cached, reinstall to pick up this release.

This repository is a source install. It does not imply a listing in any
plugin directory (Anthropic, OpenAI, Cursor / Grok Bot).

- Signup: https://admin.aimee.shop/signup
- Site, privacy and terms: https://aimee.shop, https://aimee.shop/privacy,
  https://aimee.shop/terms

## Docs and support

- Documentation: https://docs.aimee.shop
- Install the plugin: https://docs.aimee.shop/docs/ai-toolkit/installation
- Use it with an existing store:
  https://docs.aimee.shop/docs/ai-toolkit/existing-store
- Build a new store:
  https://docs.aimee.shop/docs/guides/build-a-store-with-ai
- Support: support@aimee.shop (GitHub issues are disabled, and pull requests
  are not merged here)

## What's in this repo

```
.claude-plugin/marketplace.json   -- Claude Code marketplace (slug: aimee, plugin: aimee)
.grok-plugin/marketplace.json     -- Grok marketplace manifest (generated)
.cursor-plugin/plugin.json        -- Cursor / Grok Bot marketplace pack (generated)
.agents/plugins/marketplace.json  -- ChatGPT desktop / Codex repo marketplace (generated)
aimee-shop/                       -- SOURCE OF TRUTH for all packagings
  .claude-plugin/plugin.json      -- plugin manifest
  .mcp.json                       -- remote pointer to the hosted MCP server
  skills/                         -- setup, products, build-storefront, inspect-storefront, build-app, content, custom-block
  agents/                         -- aimee-code-reviewer
  assets/                         -- listing logo and composer icon
scripts/build-packagings.mjs      -- generates dist/ + marketplace packs from aimee-shop/
scripts/publish-github.sh         -- maintainer publish script
dist/agent-plugins/aimee-shop/    -- GENERATED Agent Plugins 1.0 package
dist/grok/aimee-shop/             -- GENERATED Grok Build package
dist/openai/                      -- GENERATED ChatGPT/Codex adapter
```

Edit skills and agents only under `aimee-shop/`, then run
`node scripts/build-packagings.mjs` and commit the regenerated outputs. CI
fails if the generated packagings are stale.

Every packaging uses the hosted MCP server over HTTPS with client-managed
OAuth. For visual checks on Intel and Apple silicon Macs and Windows x64,
the Claude plugin uses installed Chrome or Edge. Its inspection helper
looks for a compatible Node.js installation, then a verified private copy.
If both are missing, the helper downloads the matching Node.js release from
nodejs.org and verifies it before use. This can happen when the session
starts. There is no separate setup or system install. If local inspection
is unavailable, hosted tools and other available browser checks still work.
