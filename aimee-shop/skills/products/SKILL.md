---
description: >
  Add products to an Aimee store, one or a whole list: product, variant
  SKU, price in a market, and optional stock. Use for "add a product",
  "create these products" and pasted product lists or CSV rows.
---

# Add products

A sellable product takes three writes in a fixed order: the product, its
variant (which holds the SKU), and the variant's price in a market. The
price call fails without a `marketId`, and amounts are integer cents.

For product page layout, sections and other content changes, use the
`content` skill (`/aimee:content`).

## Before you start

Call `whoami`, then `set_scope` with no arguments to see the pinned
organization and store. If more than one store is listed and none is
pinned, ask the user which one and pin it. Sign-in and signup steps are in
the `setup` skill (`/aimee:setup`).

If `sdk_write` is not available, say that writes are not available through
the tools and send the user to the Products page in the Aimee admin. Do not
look for another way to write.

## 1. Collect the list

Take products as a list, table, CSV or one at a time. For each one:

- name (required)
- slug (required, unique; the URL part)
- SKU (required, unique; it goes on the variant, not the product)
- price (required)
- `productType`: `good`, `service` or `digital` (default `good`)
- description (optional; sent as `descriptionHtml`, HTML, max 20000 characters)
- currency for the price (the store default if the user does not say)
- stock quantity (optional)

## 2. Check it and get a yes

- name, slug, SKU and price present on every row
- no duplicate slugs, SKUs or names in the list
- prices converted to integer cents: 14.00 becomes `1400`

Check the field names with `get_sdk_method` for `products.create`,
`variants.createForProduct` and `pricing.variantPrices.create`.

Show the user the list as it will be written. `sdk_write` makes each change
on the first call, so do not start until they approve it.

## 3. Read the market once

Every price needs a market. Read the store's markets with `sdk_read`
(`pricing.storeMarkets.listEnabled` with the `storeId`, or
`pricing.markets.list`) and take the `marketId`. With more than one market,
ask the user which to price in.

## 4. Create, three calls per product

1. `products.create` with `name`, `slug`, and optional `descriptionHtml` and
   `productType`. Do not send the price here. `description` is read-only
   plain text derived from `descriptionHtml`; a write that sends it gets 400.
2. `variants.createForProduct` with `productId` (the id just returned) and
   `data: { sku }`. The product starts with one default variant; this call
   gives it the SKU and returns the variant id.
3. `pricing.variantPrices.create` with `variantId`, `amount` (integer
   cents), `currencyCode` and `marketId`.

More variants of one product (sizes, colours): repeat calls 2 and 3 with
each SKU. Option values go in `optionValueIds` on the variant; create them
with `optionValues.create` (check its arguments with `get_sdk_method`).

Stock, when the user gave quantities: read the location with
`locations.list`, then one `inventory.stock.create` per variant
with `locationId`, `variantId` and the quantity field `get_sdk_method`
names.

If call 2 or 3 fails, the product exists without a SKU or a price. Finish
it from the failed call with the ids already returned. Do not create the
product again: the slug is taken.

Report as you go:

- Created: name (SKU)
- Failed: name, which call, and the error

## 5. Confirm

Show created against failed. Read the products back with `sdk_read`
(`products.list`). Then page `get_setup_checklist` and read the
`catalog-products` and `pricing` items: `EMPTY` means nothing was created,
and `unknown` is not success.

## Linking products

A relation links one product to another. Pick the type by what it should do
on the store. Check the method with `get_sdk_method` for
`products.relations.create`.

Type meanings:

- `cross_sell`: "Suggested add-ons. Shown on this product's page and in the cart."
- `upsell`: "A better or pricier version of this product. Shown as Upgrade on this product's page."
- `accessory`: "Add-ons made for this product. Shown on this product's page only."
- `compatible_with`: "Products this one fits or works with. Shown as Works with. Usually set on the add-on, pointing at the main product."

`symmetric: true` also writes the link back from the target. It is refused
for `upsell`.
