---
description: Validate store readiness before going live - checks products, shipping, taxes, and configuration
---

# Aimee Launch Readiness Checklist

You are helping the user verify their Aimee store is ready to launch. Work
through the checklist using the MCP `sdk_read` tool for live reads and
`get_setup_checklist` / `search_knowledge` for guidance.

Sandbox preview and test checkout belong in the `store-builder` skill
(`/aimee:store-builder`). This skill is the **separate** go-live handoff.

## Authentication

The MCP server authenticates over OAuth on first use; the agent client
prompts in the browser (in Claude Code, run `/mcp` if not prompted).

Call `whoami` first to confirm connection, scopes, and memberships. If
`whoami` lists multiple memberships and there is no clear default, ask the
user which tenant to work in before any SDK call. Multi-membership
with no default fails closed with a candidate list (it does not silently
pick the System tenant).

Set a project default with `AIMEE_TENANT` (UUID or slug) and optional
`AIMEE_STORE` (UUID only) as environment variables for the MCP connection
(in Claude Code: the project's `.claude/settings.json` `env` block; `.env`
files are not auto-read). Or pass `tenant` / `store` on each SDK call. Precedence: tool arg > header > default membership. Empty header
values are treated as unset.

## Process

1. **Anchor the checklist**
   - Page `get_setup_checklist` until `nextCursor` is empty.
   - Use structured fields: `schemaVersion`, `catalogVersion`, `live`,
     `complete`, `checkedAt`, `scope`, `coverage`, `items[]` (`id`,
     `requirementLevel`, `status`, `reasonCode`, `guideUrl`,
     `adminRoute`, `nextAction`), `total`.
   - `complete` is report coverage, not go-live or a successful checkout.
   - Never treat `unknown` or `unavailable` as `configured`.
   - These reason codes are not a launch pass: `CHECKOUT_NOT_PROBED`,
     `PAYMENT_API_UNSUPPORTED`, `GO_LIVE_UNKNOWN`, `NO_SAFE_READ`,
     `STATIC_FALLBACK`, `SDK_NOT_ENABLED`.
   - If `live=false` or `AUTH_*` / `SCOPE_*`, repair that before treating
     any required item as configured.

2. **Inspect the store** (`sdk_read` calls when available)
   - Products: `products.list` -- are there products, each with pricing?
   - Shipping: list shipping zones/rates -- at least one zone configured?
   - PO boxes: does any rate set `noPoBox`? Then confirm PO box
     destinations still have an eligible rate, or that excluding them is
     intended.
   - Taxes: list tax rates (`taxes.rates.list`) -- configured for the
     selling regions? `taxes.starterRates.getStatus` shows whether the
     US starter set is imported and `listUpdates` whether it is behind.
     Is `isShippingTaxable` set the way the merchant intends?
   - Store config: `stores.getDefault` (or `stores.getByCode`) -- name,
     currency, locale set?
   - If `sdk_read` is unavailable, say so and walk the checklist from
     `get_setup_checklist` plus `search_knowledge` (or the docs host from
     `whoami`).

3. **Report**
   - Present results as a clear pass/fail/unknown checklist.
   - For each failure, explain what is missing, cite `reasonCode` /
     `nextAction` when present, and offer to fix it.

4. **Fix gaps**
   - No products -> the `products` skill (`/aimee:products`) (product +
     variant SKU + `pricing.variantPrices.create`)
      - No shipping -> guide zone setup, create via `sdk_write` when available
   - No taxes -> explain options; for US, offer the starter rate set
     (`dryRunOptIn` with `sdk_write`, then `optIn` with `sdk_destructive`);
     otherwise create rates via `sdk_write` when available
   - `sdk_write` makes the change on the first call: get the user's go-ahead
     first. `sdk_destructive` first returns a summary and a
     `confirmation_token`; send the same call with `confirm: true` and the
     token only after the user approves the summary.

5. **Final steps**
   - A sandbox test checkout (if not already done) is a storefront action,
     not an MCP payment probe. Public SDK checkout `preparePayment` /
     `complete` need a server-side `sk_` key; do not call them as a probe.
   - Shopper account pages (order history, order detail, addresses,
     subscriptions) use `storefront.withCustomer(accessToken)`. Check they
     render after the test checkout if the storefront has accounts.
   - Stripe Connect, DNS, 2FA, and production promotion stay **human**.
     Do not auto-promote. Never take a production payment on a sandbox store.
   - Use `search_knowledge` with a deployment query for go-live guides, or
     the docs host from `whoami` if the knowledge tool is offline.

## Tips

- Remind users about SEO: product meta titles and descriptions.
- Accessibility (WCAG 2.2 AA) is not covered here; run the
  `accessibility-audit` skill (`/aimee:accessibility-audit`) before launch.
- For a deeper automated pass, you may delegate to `aimee-launch-auditor`
  when that agent exists in this client. If it does not, run this skill
  yourself.
