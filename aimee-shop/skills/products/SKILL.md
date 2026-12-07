---
description: Bulk product creation workflow
---

# Bulk Product Creation

Create multiple products in batch on a Aimee store via the MCP `sdk_write` tool.

## Authentication

The Aimee MCP server authenticates over OAuth on first use; the agent client
prompts in the browser (in Claude Code, run `/mcp` if not prompted).

Call `whoami` first to confirm connection, scopes, and memberships. If
`whoami` lists multiple memberships and there is no clear default, ask the
user which tenant to work in before any SDK call. Multi-membership
with no default fails closed with a candidate list (it does not silently
pick the System tenant).

The organization and store for SDK calls come from sign-in and
`set_scope`. When the account has more than one organization or store,
run the `set-scope` skill (`/aimee:set-scope`) before any SDK call. A
`tenant` / `store` argument on an SDK call must agree with the working
scope; a conflicting value is refused.

`sdk_write` may be unavailable on some deployments. If it is offline, stop and
tell the user writes are not available through MCP; point them at the admin
UI and the docs host from `whoami` rather than inventing another write path.

## Steps

### 1. Gather products

Ask the user for their product list. For each product collect:

- **Name** (required)
- **Slug** (required, unique URL slug)
- **SKU** (required, unique; goes on the variant, not the product)
- **Price** (required; sent as integer cents, so 14.00 is `1400`)
- **productType**: `good` | `service` | `digital` (default `good`)
- **Description** (optional)
- **currencyCode** for the price (store default if known)

Accept products as a list, table, CSV, or one at a time. Confirm field
names with `get_sdk_method` / `get_type_definition` for `CreateProductDto`,
`CreateProductVariantDto`, and `CreateVariantPriceDto` before writing.

### 2. Validate

Before creating, verify:

- Name and slug present; slugs unique in the batch
- SKUs unique in the batch
- Price present
- No duplicate names

Present a summary for confirmation.

### 3. Create

Every price needs a market. Once per batch, read the store's markets with
`sdk_read` (`pricing.storeMarkets.listEnabled` with the `storeId`, or
`pricing.markets.list`) and take the `marketId` to price in. With more than
one market, ask the user which one.

For each product, three `sdk_write` calls. `sdk_write` makes the change on
the first call, with no confirmation step, so do not start until the user
approves the summary above:

1. `products.create` with `name`, `slug`, optional `description` and
   `productType`. Do not send the price on this DTO.
2. `variants.createForProduct` with `productId` (the new product id) and
   `data: { sku }`. The product starts with one default variant; this call
   gives it the SKU and returns the variant id.
3. `pricing.variantPrices.create` with `variantId`, `amount` (integer
   cents), `currencyCode`, and `marketId`.

Report progress:

- Created: name (SKU)
- Failed: name -- reason (which step)

### 4. Summary

After processing, show total created vs failed, then call `sdk_read` with
`products.list` to confirm they appear in the store. Re-page
`get_setup_checklist` and check `catalog-products` status. `EMPTY` means
keep creating; `unknown` is not success.
