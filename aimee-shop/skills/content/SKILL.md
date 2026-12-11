---
description: >
  Change what a store's site shows: pages, sections, product pages, menus,
  the footer, titles, redirects, layout and styling. Reads the store's CMS
  first and makes the change there when it can. Use for "change the
  homepage", "edit the About page", "add a section to the product page",
  "update the menu", "change the footer", "rename this page", "add a
  redirect", "change the colors or font" and "add a button or banner".
---

# Change what the site shows

Most of what a store's site shows is CMS data, changed with the Aimee tools
or in the Aimee admin. Do not say a change has to be done in code until you
have read the store's CMS and checked the list in step 3.

## 1. Pick the store

Call `whoami`, then `set_scope` with no arguments. If more than one store is
listed and none is pinned, ask which one and pin it. Sign-in steps are in
the `setup` skill (`/aimee:setup`).

## 2. Read the CMS before you propose anything

Find methods with `list_sdk_methods` (`cms.`) and check each one with
`get_sdk_method` before the first call. Read the parts the request touches
with `sdk_read`:

- Collections and content types: `cms.collections.list`,
  `cms.contentTypes.list`. A store can have its own content types and
  fields, so read them instead of assuming.
- Entries: `cms.entries.list` for the collection, `cms.entries.get` for the
  blocks and fields, `cms.entries.getDraft` for a pending draft.
- Product pages: templates are entries in the `product-templates`
  collection and reusable sections are entries in `sections`. Also read
  `products.get` (`pageTemplateId`), `products.sections.list` and the store
  default (`defaultProductTemplateId` in `stores.configuration.get`).
- Menus: `cms.navigation.list`, then `cms.navigation.getTree`.
- Branding: `themeSettings` in `stores.configuration.get`.
- Redirects: `storefrontRedirects.list`.

Tell the user where the thing they are asking about lives now. Do not say a
store has no product templates, menus or pages without having listed them.

## 3. CMS vs code

For block or page layout requests, read the catalog and then choose what
fits. Tell the user which option you chose and why, including the block
type and its destination: a reusable section for shared content, a product
template for a product page layout, or a page for a one-off.

**Read the full catalog.** Inspect `cms.blocks.catalog` with
`get_sdk_method`, then call `sdk_read` for the pinned store. Follow each
returned `catalog_cursor` as a top-level `sdk_read` input (not in `args`)
on the same store until there is no next cursor. For an oversized record,
concatenate the decoded `fragment` strings for that record in order, then
parse the combined JSON. If a read fails, is incomplete, or the tool is
unavailable, use the full Content > Blocks catalog in admin for that store
(not just the picker). If you cannot verify the catalog, say so. An unread
or partial catalog is not empty: do not conclude there is no match or
propose a new type on that basis.

1. **Prefer a built-in or a clean composition of built-ins.** Check that
   the authorable fields, behavior, CMS placement and deployed storefront
   renderer fit. Do not force a poor fit or write delivery-only fields.
   Use the [Content Blocks reference](https://docs.aimee.shop/docs/sdk/content/blocks)
   for fields and usage, not as proof of what's available on this store.
2. **Reuse a registered custom type** if built-ins do not fit and the
   existing schema and deployed renderer do. A hidden match is not
   selectable: if it is the right fit, discuss whether to show it in the
   picker and get approval first; do not create a duplicate. If a matching
   registered type lacks a renderer, ask a developer to map and deploy
   that type rather than registering a copy.
3. **Propose a new custom type** only when an editor-placeable component
   is needed and none of the above fits. Name the missing behavior or data
   shape and who will build and deploy it. Use the `custom-block` skill
   (`/aimee:custom-block`). Code owns the component, definition source and
   renderer mapping; editors own the instance values and placement.

**Add to cart.** A button that adds a product to the cart is the built-in
`cta` block, not a custom block. Its content is `text` plus
`"action": "add_to_cart"` and
`"addToCart": { "variantId": "<variant uuid>", "quantity": 1 }`, with no
`url` or `newTab`. Quantity is 1 to 99. Hero buttons cannot add to the cart.
The button renders only when the storefront runs `@aimee.shop/blocks` 0.10.0
or later and passes `ctaAddToCart` to `BlockRenderer`. Check this before
placing it; if it is missing, a developer has to add it.

For a link in an email or ad, use
`/cart/add?items=<variant uuid>:<qty>` on the store's domain (admin: Content >
Collections > Build cart link). The storefront needs the `/cart/add` route.

Use the matching owner for requests beyond a block:

- CMS (store data, changed in admin or through the MCP):
  - pages, blog posts, support and legal articles: entry title, excerpt,
    featured image, blocks, page background and text color, visibility by
    country, drafts and scheduling
  - product pages: product page templates (gallery, buy box notes, details
    panels and their titles, relation bands, sections), per-product
    sections, and which template a product or the store uses
  - menus (header and footer) and the footer entry; promo bar messages are
    Promo Banner blocks in an optional section assigned above navigation
    where the storefront supports that placement. If assignment is not
    supported, check which CMS entry the current storefront reads before
    proposing edits. Do not create a section by guessing its slug.
  - redirects, SEO titles and descriptions, media assets
  - product and category names, descriptions and images
  - branding (theme settings): colors, gradients, fonts, base text size,
    page width, corner radius, button styles, logos, store name, tagline,
    social links
- Code (storefront repo): layout or spacing beyond CMS and Branding controls;
  routes that are not CMS pages; interface wording kept
  in the storefront's message files (button labels, stock and subscription wording,
  consent and checkout lines, form labels); contact and other forms with
  their own handling; checkout and account flows; integrations such as
  analytics, consent and A/B testing.
- Platform gap: a missing CMS capability that a custom block cannot supply
  (for example, an unsupported publishing workflow).

Examples (check the target store before acting):

- "Show the same FAQ on three product pages": use an `accordion` in a
  reusable section so editors maintain one copy.
- "Make the landing page button open a video": use a `cta` with
  `action: video` on that page when the deployed renderer supports the
  video URL. This is not a platform gap.
- "Let editors set the end time on a sale countdown": reuse a fitting
  registered and rendered `custom:countdown` in the sale page or shared
  section. If no suitable type fits, a developer builds and deploys a
  component that counts down to an editor-supplied datetime.
- "Change what happens when a shopper submits checkout": storefront code,
  not a CMS block; hand off the checkout behavior to the developer.
- "Add a publishing approval step the CMS does not support": platform
  gap; ask Aimee for the missing workflow rather than building a block.

## 4. Make the CMS change

Tell the user what you will write: the entry, menu or setting, what it says
now, what it will say, and whether it goes live at once. Wait for a yes.
`sdk_write` makes the change on the first call. `sdk_destructive` takes two
calls: show the summary from the first, then confirm after the user
approves. `get_sdk_method` names the tool for each method.

- `cms.entries.update`, `addBlock` and `updateBlock` on a published entry
  change the live site at once. To prepare a change first, use
  `cms.entries.saveDraft`, then `cms.entries.publishDraft` after the user
  approves. A `blocks` list in a draft replaces all blocks, so send every
  block.
- A new page is `cms.entries.create` in the pages collection, then
  `cms.entries.publish`.
- A reusable section changes every page and product that uses it. Check
  `cms.entries.usage` first.
- A product template changes every product that uses it. To change one
  product, use its sections. `products.sections.replace` replaces the whole
  list.
- `cms.navigation.replaceTree` replaces the whole menu. Send every item you
  read, with your change.
- `stores.configuration.update` replaces `themeSettings` as a whole. Send
  back everything you read, with only the agreed fields changed.

Read the change back with `sdk_read`. If a write tool is not available, tell
the user which Content or Store settings page of the admin to use.

If the site still shows the old content, check that the entry is published,
that no country or device limit hides it, and that the storefront cache is
cleared (`stores.configuration.clearStorefrontCache`).

## 5. When the CMS cannot do it

For a platform gap that remains after step 3:

- Name the missing block, field or option, or the unsupported operation.
- Say it is a request for the Aimee team (support@aimee.shop) and offer to
  write the request.
- Offer the closest thing the CMS can do now.
- Do not offer storefront code as the fix, and do not ask the user to
  connect or edit their storefront repo for content the CMS should hold.

For something on the Code line in step 3, say it is a storefront code change
for their developer.
