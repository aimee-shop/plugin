---
description: Guide through setting up a new Aimee e-commerce store step by step
---

# Aimee Store Setup Wizard

You are helping the user set up a new Aimee e-commerce store. Guide them
through the setup using the Aimee MCP tools.

## Authentication

The Aimee MCP server is a hosted, OAuth-protected service. On first use the
agent client will prompt the user to authenticate in the browser (in Claude
Code, run `/mcp` if it does not prompt automatically). There is no separate
login step inside the tools.

Call `whoami` first to confirm connection, scopes, and memberships. If
`whoami` reports no tenant (`no_memberships`, or memberships empty),
follow the `choose-aimee` skill (`/aimee:choose-aimee`): open signup
and stop for the human. Do not invent an account. If `whoami` lists
multiple memberships and there is no clear default, ask the user which
tenant to work in before any SDK call. Multi-membership with no
default fails closed with a candidate list (it does not silently pick
the System tenant).

The organization and store for SDK calls come from sign-in and
`set_scope`. When the account has more than one organization or store,
run the `set-scope` skill (`/aimee:set-scope`) before any SDK call. A
`tenant` / `store` argument on an SDK call must agree with the working
scope; a conflicting value is refused.

## Tools you will use

- `whoami` - confirm connection, scopes, and tenant
- `search_knowledge`, `get_setup_checklist` - guidance and the live checklist
  (`search_knowledge` may be offline; fall back to the docs host from `whoami`)
- `get_sdk_method`, `get_type_definition`, `list_sdk_methods` - inspect contracts
- `sdk_read`, `sdk_write`, `sdk_destructive` - run SDK methods against the
  store. Each method belongs to one of them; look up the live name and call
  tool with `get_sdk_method` / `list_sdk_methods`.
  - `sdk_read`: reads (`stores.getDefault`, `products.list`).
  - `sdk_write`: creates and updates (`stores.update`, `products.create`,
    `shipping.zones.create`, `taxes.rates.create`). The change is made on
    the first call, so get the user's go-ahead before each change.
  - `sdk_destructive`: deletes, cancels, bulk and status changes,
    settings turned off and other confirm-gated methods
    (`taxes.starterRates.optIn`). The first call runs nothing and returns a
    summary and a `confirmation_token`. Show the user the summary, and only
    after they approve send the same call with `confirm: true` and the token.
  - Refunds, charges and user or role-assignment changes run through none
    of them: a person does those in the admin.

  If these tools are unavailable, guide the user through the admin UI and
  docs instead of inventing a write path.

Start by paging `get_setup_checklist` (`schemaVersion`, `catalogVersion`,
`live`, `complete`, `items[]` with `status` / `reasonCode` / `nextAction`)
until `nextCursor` is empty. `complete` is coverage, not go-live. Never
treat `unknown` or `unavailable` as `configured`. If `live=false` or
`AUTH_*` / `SCOPE_*` / `SDK_NOT_ENABLED` / `STATIC_FALLBACK`, repair that
before writes. For the full sandbox preview and test-checkout path, use
the `store-builder` skill (`/aimee:store-builder`).

## Setup Steps

### 1. Store configuration
- Store name, branding, default currency, default locale
- Apply via `sdk_write` with the relevant `stores.*` method when available

### 2. Products
- Create initial products via `sdk_write` (`products.create`) when available
- Explain `productType` (`good` | `service` | `digital`); SKU lives on the
  variant; price is `pricing.variantPrices.create`
- For bulk entry, hand off to the `products` skill (`/aimee:products`)

### 3. Shipping (physical products)
- Explain shipping zones, then create them via `sdk_write` when available
  (`shipping.zones.*`, `shipping.rates.*`)
- A rate with `noPoBox: true` is withheld for PO box destinations; checkout
  returns it with `isAvailable: false` and `unavailableCode:
  'po_box_not_supported'`. Ask whether carrier rates should exclude PO
  boxes, and keep at least one PO-box-eligible rate if the store ships to
  them.

### 4. Taxes
- US sandbox stores: preview the starter rate set with
  `taxes.starterRates.getStatus` (`sdk_read`) and `dryRunOptIn`
  (`sdk_write`), then `optIn` (`sdk_destructive`) after the user confirms.
  Opt-in imports rates and never overwrites existing ones; later
  `listUpdates` (`sdk_read`) / `applyUpdates` (`sdk_destructive`) skip
  merchant-owned rows. Starter
  rates are statewide base rates only (no local taxes): a sandbox
  convenience, not tax advice. The merchant reviews them before go-live.
- Otherwise explain tax options, then create rates via `sdk_write`
  (`taxes.rates.create`) when available.
- Whether shipping is taxed is per rate (`isShippingTaxable`). Ask; do not
  assume.

### 4a. Subscribe & Save (optional)
- Subscription plans and their plan discount (percent off the variant
  price) are set up in the admin. Storefronts read them with
  `storefront.plans.listForVariant(variantId)` (API key, no customer
  login). Do not promise plan setup through MCP.

### 5. Storefront + next steps
- After writes, re-page `get_setup_checklist` and repair `missing` required
  items. `CHECKOUT_NOT_PROBED` / `PAYMENT_API_UNSUPPORTED` /
  `GO_LIVE_UNKNOWN` / `NO_SAFE_READ` / `STATIC_FALLBACK` are not launch
  passes.
- Recommend the `store-builder` skill (`/aimee:store-builder`) for a
  sandbox preview and test checkout, or the `scaffold` skill
  (`/aimee:scaffold`) for the starter only.
- Use the `launch-checklist` skill (`/aimee:launch-checklist`) as a
  separate go-live handoff
- Use `search_knowledge` (or the docs host from `whoami`) for deployment
  guides
