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

For requests about blocks or page layout, decide in this order. Tell the
user which step you chose and why, naming the block and destination when
applicable.

1. **Reuse a block.** Read `cms.blocks.catalog` with `sdk_read` for the
   pinned store. Check the fields of built-in Aimee blocks and registered
   custom blocks, including combinations of blocks. If the tool is
   unavailable, check Content > Blocks in admin with the user; do not
   treat an unread catalog as empty.
2. **Choose where it goes.** Use a reusable section for content shared
   across pages or products, a product template for a product page layout,
   or a page for one page. If an existing block fits, place it there
   (after approval under "Make the CMS change") and stop. For example:
   "Reuse the accordion in a section because these same FAQs appear on
   three product pages."
3. **Define a custom block** only when no existing block can do it. Name
   the missing behavior and use the `custom-block` skill (`/aimee:custom-block`).
   The editor places the new block in the destination chosen above.
4. **Use storefront page code** only for logic that cannot be a block,
   such as a checkout flow. Explain why a block cannot handle it.

For changes that are not blocks, use the matching CMS surface below.

- CMS (store data, changed in admin or through the MCP):
  - pages, blog posts, support and legal articles: entry title, excerpt,
    featured image, blocks, page background and text color, visibility by
    country, drafts and scheduling
  - blocks: text, heading, image, gallery, video, video lightbox, embed,
    hero, CTA button, promo banner, card grid, comparison table, accordion,
    tabs, quote, code, divider, spacer, columns, container (background,
    padding, height, width), product card, product grid, hosted form embed,
    custom, reusable section; each block can be limited by device or country
  - product pages: product page templates (gallery, buy box notes, details
    panels and their titles, relation bands, sections), per-product
    sections, and which template a product or the store uses
  - menus (header and footer), the footer entry, the promo bar
  - redirects, SEO titles and descriptions, media assets
  - product and category names, descriptions and images
  - branding (theme settings): colors, gradients, fonts, base text size,
    page width, corner radius, button styles, logos, store name, tagline,
    social links
- Code (storefront repo): routes that are not CMS pages; interface wording kept
  in the storefront's message files (button labels, stock and subscription wording,
  consent and checkout lines, form labels); contact and other forms with
  their own handling; checkout and account flows; integrations such as
  analytics, consent and A/B testing.
- Platform gap: a missing CMS capability that a custom block cannot supply
  (for example, an unsupported publishing workflow).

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
