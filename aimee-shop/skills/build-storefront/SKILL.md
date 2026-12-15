---
description: >
  Build an Aimee storefront in a code project: a new Next.js site from the
  public starter, or the SDK added to an existing app, then keys,
  local preview, a sandbox test checkout and accessibility checks. Use for
  "build a store", "scaffold a storefront", "add Aimee to my Next.js app"
  and "check my storefront's accessibility". Needs a shell and file access;
  it is not a hosted site builder.
arguments: path
---

# Build a storefront

This runs in a code project with your own shell and file tools. The Aimee
tools hold the store's data; none of them creates or runs a site. The
result is a local preview and a sandbox test checkout. Going live is a
separate step a person does.

`path` (optional) is the project directory. Default: `./aimee-storefront`
for a new project, the current directory for an existing app.

For an existing app, use the `inspect-storefront` skill (`/aimee:inspect-storefront`)
to trace the target region before changing its integration. For inspection
alone, stop at the findings. Skip setup and the progress file.

To change content or layout on a storefront that already reads the CMS, use
the `content` skill (`/aimee:content`) before editing code. Prefer a
fitting built-in or clean composition from the target store's catalog.
Keep merchant content in the CMS and checkout and other storefront behavior
in code. For a new editor-placeable component that cannot reuse an existing
type, follow the `custom-block` skill (`/aimee:custom-block`).

## Optional project note

For an existing app or a new project, proceed without a note. If one
applies, live evidence and skill and hook rules take precedence. In a
developer session with project access, follow
[the note guide](../inspect-storefront/references/project-note.md)
for conflicts, lasting decisions and explicit corrections. Offer once.
Reuse any proposal from inspection. Save only with explicit consent
to the exact text and destination. For a note-only request, skip setup,
progress tracking and store calls.

## Existing app (any framework)

Use the discovery findings per region. Keep existing routes, layout,
data loaders, component registry and styles. Respect commerce-only apps,
other CMS sources and custom views. Skip migration unless requested.
Reuse the installed SDK client or add `@aimee.shop/sdk` with the project's
package manager and server configuration. Never read secrets or .env files.
Choose just the read the loader needs, checking the installed signatures:

- Menu by handle: `await sdk.cms.public.getNavigation('account')`.
- Entry by collection and slug: `await sdk.cms.public.getContent('blog', 'welcome')`.
- Product template: `await sdk.cms.public.resolvePageTemplate({ pageType: 'product', productId })`.

None requires React or a blocks renderer. Verify the affected route and
fallback with the project's checks. Report unverified bindings and stop.
Route all CMS and theme writes through the `content` skill (`/aimee:content`).

## New Next.js starter only

### Progress file

Keep progress in `.aimee/build-storefront-progress.json` in the project so
a later session can resume:

```json
{
  "schemaVersion": 1,
  "updatedAt": "<ISO-8601>",
  "completed": ["account"],
  "current": "code",
  "scope": { "tenantId": "<uuid>", "storeId": "<uuid>" }
}
```

Step ids, in order: `account`, `code`, `keys`, `catalog`, `checks`,
`preview`, `test-checkout`, `hosting`, `handoff`. Never put keys, tokens or
`.env` values in it, and do not commit it. When it exists, call `whoami`
and `set_scope` (no arguments) first. If the pinned store is not the one in
the file, stop and ask.

## 1. `account`: sign in and pin the store

Follow step 1 of the `setup` skill (`/aimee:setup`): `whoami`, the signup
page for a person when there is no organization, then `set_scope`. With
more than one store, confirm the pinned one with the user before going on.

In the `whoami` result, `scoped_credential_mint` is `unsupported`: the
tools cannot create storefront keys, so step 3 is done by a person.
`storefront_build` reads `NOT_ON_THIS_SURFACE` because the build is local;
that is expected.

## 2. `code`: get the project

### New project from the public starter

```
https://github.com/aimee-shop/storefront-starter
https://github.com/aimee-shop/storefront-starter/archive/refs/tags/v0.1.2.tar.gz
```

```bash
curl -fsSL https://github.com/aimee-shop/storefront-starter/archive/refs/tags/v0.1.2.tar.gz | tar -xz
mv storefront-starter-0.1.2 <path>
```

Or clone the tag and drop its history:

```bash
git clone --depth 1 --branch v0.1.2 https://github.com/aimee-shop/storefront-starter.git <path>
rm -rf <path>/.git
```

The starter is public. Do not ask for a token or a private repository URL.
If the download fails, say so and stop.

Then:

- If `<path>/.mcp.json` declares an `aimee` server, delete the file. The
  plugin already provides that server and the two would collide.
- `cd <path> && git init && (npm ci || npm install)`.
- Keep the `@aimee.shop/sdk` and `@aimee.shop/blocks` versions the
  starter's `package.json` pins. Both are public packages; no npm token is
  needed. `@aimee.shop/sdk-platform` is restricted and is not needed.

## 3. `keys`: environment

For the starter, have the developer run `cp .env.example .env.local`.

- `NEXT_PUBLIC_CORE_API_URL`: the Core API origin for this store. Find it
  with `search_knowledge` or the docs host from `whoami`. Do not guess a
  hostname.
- `NEXT_PUBLIC_STORE_ID`: the store id from the pinned scope.
- `AIMEE_API_KEY`: the server-only storefront secret (`sk_`). Never give it
  a `NEXT_PUBLIC_` name.
- `NEXT_PUBLIC_AIMEE_PUBLISHABLE_KEY`: the browser key (`pk_test_` or
  `pk_live_`). Never the `sk_` value.
- `NEXT_PUBLIC_NOINDEX=true` on a sandbox preview, so crawlers stay off.

A person creates the keys: Admin > Settings > API Keys > Create storefront
key set, with the role "Storefront (Default)" on the `sk_` half. The admin
shows the `.env` block once and the person copies it into `.env.local`
themselves. Do not print the secret, do not ask for it in the conversation,
and do not commit `.env.local`.

## 4. `catalog`: products and store settings

- Five real sandbox products with the `products` skill (`/aimee:products`).
- Store name, shipping and taxes with step 4 of the `setup` skill
  (`/aimee:setup`). Checkout needs a shipping rate and a tax setting.

## 5. `checks`: run in the project

Report pass, fail or not checked, with the fix:

- `npx tsc --noEmit`, and `npm run build` when the project defines it.
- `AIMEE_API_KEY` appears only in server code and `.env.local`. Fail if it
  is in source, a `NEXT_PUBLIC_*` variable, the git diff, a client bundle
  or a preview URL.
- `NEXT_PUBLIC_CORE_API_URL` and `NEXT_PUBLIC_STORE_ID` are set, and the
  sandbox noindex setting is on.
- Images load: the starter's `NEXT_PUBLIC_IMAGE_ORIGINS` lists the image
  hosts.
- The catalog lists in the storefront and the cart opens.

## 6. `preview`

`npm run dev`. The starter serves http://localhost:3010. Confirm the
homepage shows the five products. This is a local preview, not hosting.

## 7. `test-checkout`

Finish one checkout in the preview, cart to order confirmation, on the
sandbox store. The person types any payment details, with test cards only.
No real customer email and no live charge. If it does not finish, record
fail and the cause. The `checkout` item in `get_setup_checklist` stays
`unknown` (`CHECKOUT_NOT_PROBED`) either way; that item is never the
evidence.

## 8. `hosting` (optional)

A hosted preview on Vercel or another host. Ask the user to approve the
host, the account, and whether environment variables may be stored there.
The host bills the user's account; say that a cost exists and do not quote
a price. Skip it if they decline.

## 9. `handoff`

Stop here. Run the launch check in the `setup` skill (`/aimee:setup`). The
payment provider, the domain and DNS, two-factor sign-in and the move to
production are done by a person. Never take a real payment on a sandbox
store.

## SDK rules that code gets wrong

- Server code imports `@aimee.shop/sdk` and uses the `sk_` key. Cart and
  checkout in the browser use `@aimee.shop/sdk/browser` with the customer's
  token, never the API key. No raw `fetch` to the Core API.
- Money is integer minor units. No float maths on prices.
- Checkout order: `checkout.create`, `updateShippingAddress`,
  `updateBillingAddress`, `getShippingRates`, `selectShippingMethod`,
  `calculateTotals` (includes `shippingTax`), then `preparePayment` with
  the totals `revision` and `complete`. `preparePayment` and `complete` run
  on the server with the `sk_` key. Retry `complete` with the same
  idempotency key.
- A shipping rate can come back `isAvailable: false` with
  `unavailableCode: 'po_box_not_supported'`. Show the shopper why; do not
  hide it or select it.
- Shopper account pages use `sdk.storefront.withCustomer(accessToken)`:
  `orders.list`, `orders.get(orderNumber)`, `orders.timeline`, `addresses`,
  `subscriptions`. Subscribe and Save options on a product page:
  `sdk.storefront.plans.listForVariant(variantId)`.
- In regions using the Aimee renderer, CMS content renders through `BlockRenderer` from `@aimee.shop/blocks`,
  with the blocks stylesheet imported once in the root layout.
  `product_card` and `product_grid` blocks need the resolved `products` map
  passed in. Check the installed renderer against the
  [Content Blocks reference](https://docs.aimee.shop/docs/sdk/content/blocks).
  Do not reimplement a fitting built-in. For a registered custom type, map
  its exact `custom:...` key in `BlockRenderer.components`.
- Site-wide CSS kept in the repo goes to the store stylesheet with
  `aimee-stylesheet publish <file> [--publish]` (from `@aimee.shop/sdk`), not
  bundled into the app.

## Accessibility

Tell the user first: automated tools find only part of WCAG, no tool or
score proves WCAG conformance or ADA compliance, and manual keyboard,
screen reader and zoom passes are required. Never report "compliant". This
is engineering guidance, not legal advice.

The full checklist, test code and manual script are in the public guide.
Get it with `search_knowledge("storefront accessibility")`, or open
`https://docs.aimee.shop/docs/guides/storefront-accessibility`. Work in
this order:

1. Review the code against the guide's commerce checklist: product images,
   variant pickers, quantity steppers, cart drawer, add-to-cart
   announcement, sale prices, checkout forms, payment iframes. Report
   `file:line`, the WCAG 2.2 criterion, severity and the fix.
2. Add the automated layers the project lacks, in the guide's order:
   `eslint-plugin-jsx-a11y` (strict), the Lighthouse CI accessibility
   category, then Playwright with `@axe-core/playwright` on interactive
   states (cart open, variant changed, checkout errors shown). Use port
   3010 for the starter, not 3000. Run them against a sandbox store.
3. Hand the user the guide's manual pass as their test script.

Fix findings in the storefront's own components. If markup that comes from
`@aimee.shop/blocks` fails, report it to support@aimee.shop; do not patch
`node_modules`. Alt text, heading levels, link text and SEO fields in CMS
content are found by the platform checks: `cms.entries.check` lists them for
an entry, the admin shows them in the entry's SEO and accessibility panel,
and publish is refused while an image alt, control name or form label is
missing. Fix them in the CMS (the admin, or the `content` skill,
`/aimee:content`), not in storefront code. Only templates using the Aimee renderer render the entry
title as the h1 only when `entryHasOwnH1` from `@aimee.shop/blocks/checks`
is false, and build JSON-LD with the `@aimee.shop/blocks/seo` builders.

## Review

For review, use the `inspect-storefront` skill (`/aimee:inspect-storefront`)
and its review examples first. Apply starter setup checks only to the
starter. Check the actual integrations in every client. Claude Code and
Grok can also run the report-only `aimee-code-reviewer` agent.
