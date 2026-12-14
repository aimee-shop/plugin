# aimee

Install from the marketplace in Claude Code:

```
/plugin marketplace add aimee-shop/plugin
/plugin install aimee@aimee
```

Agent plugin for running an Aimee store and building storefronts and apps on it.
This directory is the source of truth;
the Agent Plugins 1.0 (Cursor, Codex, VS Code/Copilot, Kiro) and Grok Build
packagings are generated from it into `dist/` (see the repository README for
per-client install).

On install this plugin connects the agent client to the hosted MCP
server (`https://mcp.aimee.shop/mcp`, a remote Streamable-HTTP server). The
first time a tool is used, the client runs the OAuth flow in your browser
(in Claude Code, run `/mcp` if it does not prompt automatically); tokens are
stored and refreshed automatically.

## Claude Desktop and claude.ai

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

## What this plugin runs and sends

Runs on your machine:

- For layout checks the Claude plugin's local helper visits the pages you request and
  returns measurements to your conversation. If a site requires sign-in,
  the helper asks before opening a temporary browser window. Sign in on
  the site itself. Access ends with the task or after inactivity.
- Skills and agents are Markdown instructions the agent follows. In Claude
  Code, a local shell or PowerShell hook checks skill and Aimee SDK calls.
  It creates an empty directory named for the session in temporary storage
  to show at most one content reminder. It sends no data over the network
  and makes no permission decisions.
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

## MCP tools

- Always-on identity: `whoami` (connection, **environment**, **docs host**,
  scopes, memberships / tenant resolution). Call this first.
- Working scope: `set_scope` pins tenant + store for subsequent SDK
  calls. With no arguments it lists the organizations and stores to pick
  from.
- Knowledge: `search_knowledge`, `get_sdk_method`, `get_type_definition`,
  `get_setup_checklist`, `list_sdk_methods`. `search_knowledge` may be
  deploy-flag-gated; when offline,
  fall back to the **Docs host from `whoami`** (`https://docs.aimee.shop` for
  production).
- Live store operations, when enabled. Each SDK method belongs to one call
  tool, which `get_sdk_method` and `list_sdk_methods` name:
  - `sdk_read` - reads.
  - `sdk_write` - creates and updates, such as `products.create`. The change
    is made on the first call.
  - `sdk_destructive` - deletes, cancels, bulk and status changes,
    credential revokes and settings turned off. Two calls: the first
    runs nothing and returns a summary and a `confirmation_token`; the same
    call sent again with `confirm: true` and the token runs it. The server
    cannot tell whether a person or the model sent the second call.

  A method sent to the wrong tool is refused with the right tool named.
  Refunds, charges, and managing users, memberships and role assignments
  are done in the admin.
  Deletes, single or many, go through `sdk_destructive`, one record per
  confirmation. Results are capped at 25,000 characters. On knowledge-only
  deployments all three are unavailable.
- Scope: the organization and store come from sign-in and `set_scope`
  only. The plugin sends no tenant or store headers and reads no
  environment variables. Call `whoami` first when membership is ambiguous.
  A `tenant` / `store` argument on an SDK call must agree with the working
  scope; a conflicting value is refused.
- Endpoint: the plugin connects to `https://mcp.aimee.shop/mcp`. The URL is
  fixed in the plugin.

## Skills

In Claude Code these are invoked as `/aimee:<name>`; other clients use
their own skill invocation (or the agent picks them up from the request).
Each skill covers work the MCP tools do not do on their own.

- `setup` (`/aimee:setup`) - sign in, pick the store, create store
  settings, shipping and taxes in the order that works, then a read-only
  launch check (a price on every variant, shipping and tax coverage, and
  the steps left for a person)
- `products` (`/aimee:products`) - add one product or a list: product,
  variant SKU, price in a market (integer cents), optional stock
- `build-storefront` (`/aimee:build-storefront`) - a Next.js storefront in
  a code project: the public starter or the SDK in an existing app, keys,
  local preview, sandbox test checkout, accessibility checks
- `build-app` (`/aimee:build-app`) - an app that receives signed store
  events: manifest rules, publish, install, and endpoint code that verifies
  and answers deliveries
- `content` (`/aimee:content`) - change what the site shows (pages,
  sections, product pages, menus, footer, redirects, branding) in the
  store's CMS, and name what the CMS cannot do yet
- `custom-block` (`/aimee:custom-block`) - reuse a catalog block or define,
  render and register a new type for editors to place

## Agent

Included in the Claude Code and Grok packagings (Agent Plugins 1.0 does not
carry agents, and Claude chat does not run them). No skill depends on it.

- `aimee-code-reviewer` - report-only review of code built on Aimee:
  SDK and blocks usage, key handling, checkout and hardcoded CMS content in storefront code,
  WCAG 2.2 AA accessibility, and app manifests and event endpoints
