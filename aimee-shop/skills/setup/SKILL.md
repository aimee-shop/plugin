---
description: >
  Set up an Aimee store from chat and check it before launch: sign in, pick
  the store, then store settings, shipping and taxes in the order that
  works, and a read-only launch check of prices, shipping and tax coverage.
  Use for "set up my store", "configure shipping", "configure taxes" and
  "is my store ready to launch".
---

# Set up a store and check it before launch

`get_setup_checklist` reports which settings exist in a store. It does not
say what order to create them in, it does not check that every product has
a price, and it cannot test checkout. This skill covers those parts.

## 1. Sign in and pick the store

1. If the Aimee tools are missing, install the Aimee plugin or add the
   server `https://mcp.aimee.shop/mcp`. Sign-in is OAuth in the browser (in
   Claude Code, run `/mcp` if no prompt appears). There is no API key.
2. Call `whoami`.
   - No organization (`no_memberships`, or an empty list): give the user
     `https://admin.aimee.shop/signup` and stop. Signup needs an email, a
     card and the terms, so a person does it. Do not use another URL and do
     not invent an account. When they say they have finished, call `whoami`
     again.
   - `lookup_failed`: report it and stop.
3. Call `set_scope` with no arguments. It lists the organizations and
   stores the account can use.
   - One organization and one store: pin them with `set_scope`.
   - More than one: ask the user which. Pick one store, not `all`: setup
     writes go to one store.
   - The store list was refused: say so. Do not report that the account has
     no stores, do not call `stores.list` to find them, and never make up a
     store id. Ask the user for the store id.
   - The pin applies to every client signed in as this account and is kept
     for 24 hours after its last use. A `tenant` or `store` argument on a
     later call must match the pin; a different value is refused.

## 2. How writes work

- Each SDK method runs through one tool: `sdk_read`, `sdk_write` or
  `sdk_destructive`. `get_sdk_method` names the tool and the arguments.
  Look a method up before the first time you call it.
- `sdk_write` makes the change on the first call. Show the user what you
  will write and wait for a yes.
- `sdk_destructive` takes two calls. The first runs nothing and returns a
  summary and a `confirmation_token`. Show the summary. After the user
  approves, send the same call with `confirm: true` and the token.
- A person does these in the Aimee admin, not the tools: the payment
  provider (Stripe Connect), storefront API keys, subscription plans, the
  domain and DNS, two-factor sign-in, refunds, charges, and users and
  roles.
- If a write tool is not available, send the user to the admin page the
  checklist item names in `adminRoute`.

## 3. Read the checklist

Page `get_setup_checklist` until `nextCursor` is empty. Work through
`required` items first, then `recommended`.

- `configured` means the setting exists. It is not a test of checkout or
  payments.
- `unknown` and `unavailable` are not `configured`. Report them as "not
  checked" with the admin page.
- `live: false`, a reason code starting `AUTH_` or `SCOPE_`,
  `SDK_NOT_ENABLED` or `STATIC_FALLBACK`: the statuses did not come from the
  store. Fix sign-in or the pinned store (step 1) before any write.

## 4. Create settings in this order

1. Store: name, default currency and locale (`stores.update`).
2. Products: the `products` skill (`/aimee:products`). A product needs a
   variant with a SKU and a price in a market before it can be sold.
3. Shipping, for physical goods: each option the buyer sees is a
   `shipping.methods.create` call. It creates the flat price and the rule
   that offers it at checkout together, and needs a `zoneId`: the shipping
   zone it is offered in (admin: Store Shipping > Zones).
   - `shipping.zones.list` first. If no zone covers the destination,
     `shipping.zones.create` with `name`, `zoneType` (`domestic`,
     `international`, `regional` or `local`), `countries`, and optionally
     `statesProvinces` and `zipCodes` (ZIP codes or patterns such as
     `900*`). Countries, states and ZIP limits all live on the zone.
   - For example, standard shipping at $5.99 in a US zone:

   ```json
   {
     "name": "US standard",
     "price": 599,
     "currency": "USD",
     "zoneId": "<zone id>"
   }
   ```

   - `price` is in cents, and 0 is free. `currency` is the market's currency.
   - A free-over-an-amount option uses `freeShippingThreshold` (cents).
   - A sandbox store starts with a free method (`isBootstrap: true`). New
     methods leave it on offer. Ask whether to keep it; to turn it off,
     `shipping.methods.update` with `isActive: false`.
   - Confirm with `shipping.methods.list`.
   - Ask whether the store ships to PO boxes. To keep an option off PO box
     addresses, `shipping.rates.update` on the method's `rateId` with
     `noPoBox: true`. If the store ships to PO boxes, keep at least one
     option without it.
4. Taxes.
   - US store: the starter rate set. `taxes.starterRates.getStatus`
     (`sdk_read`), then `taxes.starterRates.dryRunOptIn` (`sdk_write`) to
     preview, then `taxes.starterRates.optIn` (`sdk_destructive`) after the
     user approves. It imports statewide base rates only, with no local
     taxes, and never overwrites a rate that is already there. Tell the
     user it is a starting point, not tax advice, and that they review the
     rates before taking real orders.
   - Other stores: `taxes.rates.create` for each region.
   - Whether shipping is taxed is set on the state's tax jurisdiction
     (`isShippingTaxable`), not on a rate. Ask; do not assume. Find the
     state with `taxes.jurisdictions.list`, then
     `taxes.jurisdictions.update` with `isShippingTaxable`. Only state
     jurisdictions accept it.
5. Page `get_setup_checklist` again and repeat for any `required` item that
   is still `missing`.

For a storefront, the `build-storefront` skill (`/aimee:build-storefront`)
runs in a code project. To change pages, menus, product page layout or
styling, use the `content` skill (`/aimee:content`).

## 5. Launch check

Read-only. Run it when the user asks whether the store is ready. Check what
the checklist does not:

- Prices: every variant has a price in each enabled market
  (`products.list`, `variants.listByProduct`,
  `pricing.variantPrices.listByVariant`,
  `pricing.storeMarkets.listEnabled`). In a large catalog check a sample
  and say how many you checked.
- Product pages: each product has a `descriptionHtml`, and a meta title and
  description for search engines.
- Shipping, for physical goods: for every enabled market, each active rule
  has a `zoneId` covering the regions sold to and links an active rate in
  the market's currency (`shipping.rules.list`, `shipping.rates.list`,
  `shipping.zones.list`). A rule with `zoneId: null` is never offered at
  checkout; that is a fail. If no rule can price a checkout, checkout shows
  no shipping. Zones and rates without a zoned rule do not count. Fix it
  with `shipping.methods.create`. PO box addresses still get a rate if the
  store ships to them. A zone cannot be deleted while a non-deleted rule
  uses it; `zoneId: null` on `shipping.rules.update` clears a rule's zone.
- Taxes: there is a rate for every region sold to (`taxes.rates.list`).
  For a US store, `taxes.starterRates.listUpdates` shows whether the
  starter set is behind. `isShippingTaxable` on each state jurisdiction
  (`taxes.jurisdictions.list`) is what the merchant intends.
- Store: name, currency and locale are set (`stores.get` with the pinned
  store id).
- Cache webhook: the storefront URL is the store's `primaryDomain`
  (`stores.get`). If the store has one, `stores.configuration.get` must show
  `cacheWebhookUrl` and `cacheWebhookSecretConfigured: true`; otherwise it is
  a fail, and published changes may not reach the storefront. Fix: a person
  sets both the URL and the secret in the admin under Store settings >
  General, and sets the same secret as `AIMEE_CACHE_WEBHOOK_SECRET` in the
  storefront environment. Do not ask for the secret in chat. A new sandbox
  store has a generated domain (`<name>.sandbox...`) with no site behind it;
  if the user has no storefront yet, report not checked.
- Checkout: the only evidence is a finished test checkout in the
  storefront on a sandbox store. `CHECKOUT_NOT_PROBED` is not a pass. Do
  not call `checkout.preparePayment` or `checkout.complete` as a test.
- Left for a person in the admin: connect the payment provider, point the
  domain, turn on two-factor sign-in, and move the store to production.
  Never take a real payment on a sandbox store.

Report each line as pass, fail or not checked, with the fix for each fail
(the SDK method, or the admin page). Finish with what is still left for a
person. Do not call the store ready while a `required` item is `missing`
or not checked.
