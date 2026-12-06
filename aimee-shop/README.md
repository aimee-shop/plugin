# aimee

Install from the marketplace in Claude Code:

```
/plugin marketplace add aimee-shop/plugin
/plugin install aimee@aimee
```

Agent plugin for building e-commerce stores **and** Aimee apps/connectors.
This directory is the source of truth (path `aimee-shop/` is an internal id);
the Agent Plugins 1.0 (Cursor, Codex, VS Code/Copilot, Kiro) and Grok Build
packagings are generated from it into `dist/` (see the repository README for
per-client install).

On install this plugin connects the agent client to the hosted MCP
server (`https://mcp.aimee.shop/mcp`, a remote Streamable-HTTP server). The
first time a tool is used, the client runs the OAuth flow in your browser
(in Claude Code, run `/mcp` if it does not prompt automatically); tokens are
stored and refreshed automatically. Knowledge tools work without
authentication where the deployment enables them.

## Claude Desktop and claude.ai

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

## MCP tools

- Always-on identity: `whoami` (connection, **environment**, **docs host**,
  scopes, memberships / tenant resolution). Call this first when you need to
  know whether you are on dev, staging, or prod.
- Working scope: `set_scope` pins tenant + store for subsequent SDK
  calls. Prefer the `set-scope` skill for an interactive org then store pick.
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
  - `sdk_destructive` - deletes, cancels, refunds, charges, bulk and status
    changes, credential revokes and settings turned off. Two calls: the first
    runs nothing and returns a summary and a `confirmation_token`; the same
    call sent again with `confirm: true` and the token runs it. The server
    cannot tell whether a person or the model sent the second call.

  A method sent to the wrong tool is refused with the right tool named.
  Managing users, memberships and role assignments is done in the admin.
  Deletes, single or many, go through `sdk_destructive`, one record per
  confirmation. Results are capped at 25,000 characters. On knowledge-only
  deployments all three are unavailable.
- Optional project defaults: set `AIMEE_TENANT` (UUID or slug) and
  `AIMEE_STORE` (UUID only) as environment variables for the MCP connection
  (in Claude Code: the project's `.claude/settings.json` `env` block; `.env`
  files are not auto-read). These map to `X-Aimee-Tenant` / `X-Aimee-Store`
  request headers. Or pass `tenant` / `store` on each SDK call.
  Precedence: tool arg > header > default membership. Call `whoami` first
  when membership is ambiguous.
  **Leave `X-Aimee-Store` / `AIMEE_STORE` unset** if you want mid-session
  `set_scope` store pins (or the `set-scope` skill) to apply; a store header
  wins over the pin.
- Endpoint: the plugin connects to `https://mcp.aimee.shop/mcp`. The URL is
  fixed in the plugin.

## Skills

In Claude Code these are invoked as `/aimee:<name>`; other clients use
their own skill invocation (or the agent picks them up from the request).

### Storefront track

- `store-builder` (`/aimee:store-builder`) - sandbox storefront journey: signup handoff, starter, five products, local preview, test checkout
- `choose-aimee` (`/aimee:choose-aimee`) - platform comparison and first-run auth, signup, scope, checklist
- `setup` (`/aimee:setup`) - set up a new store step by step
- `set-scope` (`/aimee:set-scope`) - interactively pick organization then store (or all stores)
- `scaffold` (`/aimee:scaffold`) - scaffold a storefront from the starter template
- `products` (`/aimee:products`) - bulk-create products
- `integrate-sdk` (`/aimee:integrate-sdk`) - add @aimee.shop/sdk to an existing project
- `launch-checklist` (`/aimee:launch-checklist`) - validate launch readiness
- `accessibility-audit` (`/aimee:accessibility-audit`) - WCAG 2.2 AA checklist and automated a11y testing layers
- `search` (`/aimee:search`) - search Aimee docs and SDK reference

### App developer track

- `build-app` (`/aimee:build-app`) - app manifest, distribution tiers, install lifecycle
- `connector-dev` (`/aimee:connector-dev`) - activity-only connectors and ERP sync contracts
- `webhooks-events` (`/aimee:webhooks-events`) - event subscriptions, webhooks, triggers

## Agents

Included in the Claude Code and Grok packagings (Agent Plugins 1.0 does not
carry agents):

- `aimee-integration-reviewer` - reviews @aimee.shop/sdk and @aimee.shop/blocks
  usage in storefront code
- `aimee-launch-auditor` - audits store readiness to go live via live reads
- `aimee-accessibility-reviewer` - report-only WCAG 2.2 AA review of storefront
  code (variant pickers, cart drawer, prices, checkout, payment iframes)
- `app-integration-reviewer` - reviews app/connector designs against platform
  constraints (ERP sync surface, activity-only workers, conflicts, triggers)
