---
description: >
  Use before the first CMS or theme lookup for storefront requests like
  "make the homepage hero look like soclean.com", "match this screenshot",
  "fix the mobile header", "change the menu" or "make the heading bigger".
  Edit pages, sections, product pages and templates, menus, footer, titles,
  redirects, banners, buttons,
  colors, fonts, layout and styling, or import a theme or CSS.
---

# Change what the site shows

If a page needs sign-in or an access gate blocks it, ask the user to sign in
in the browser and wait. Never read cloud secrets, developer credentials,
local source checkouts or infrastructure. Never repeat a denied action.

Most of what a store's site shows is CMS data, changed with the Aimee tools
or in the Aimee admin. Do not say a change has to be done in code until you
have read the store's CMS and worked through the decision tree in step 4.

## 1. Pick the store

Call `whoami`, then `set_scope` with no arguments. If more than one store is
listed and none is pinned, ask which one and pin it. Sign-in steps are in
the `setup` skill (`/aimee:setup`).

## 2. Resolve the target

When the user points at something ("the hero button", "the heading on
/about", a block id), find the one block before you change it. The user can
name it by block id, `htmlId`, entry slug or title plus its text, block type,
or a storefront URL plus its text. Match it in the block tree, ask which one
when more than one matches, and check for a shared section
(`cms.entries.usage`): ask "everywhere or only this page" before you write.
Everywhere is the block inside the section. Only this page is block CSS on
the page's `module` block (the block that places the section), reaching into
the section. Never swap in a copy of the section. Steps:
`references/target.md`.

## 3. Read the CMS before you propose anything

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

Find one entry, block or product with a narrow lookup, not by listing a
whole collection: `cms.content.search` for text, `cms.entries.outline` for
one entry's block tree, or a slug or search filter on `cms.entries.list` and
`products.list`. A full `sections` or product list can run to tens of
thousands of characters.

Tell the user where the thing they are asking about lives now. Do not say a
store has no product templates, menus or pages without having listed them.

**Read the catalog only to choose a block type to add.** To change an
existing block, read that block with `cms.blocks.get`: it returns the
block's type fields, so do not read the catalog for it. To choose a type to
add, inspect `cms.blocks.catalog` with `get_sdk_method`, then call `sdk_read`
for the pinned store. Follow each
returned `catalog_cursor` as a top-level `sdk_read` input (not in `args`)
on the same store until there is no next cursor. For an oversized record,
concatenate the decoded `fragment` strings for that record in order, then
parse the combined JSON. If a read fails, is incomplete, or the tool is
unavailable, use the full Content > Blocks catalog in admin for that store
(not just the picker). If you cannot verify the catalog, say so. An unread
or partial catalog is not empty: do not conclude there is no match or
propose a new type on that basis.

## 4. Decision tree

Take the first step that fits. Do not say a change has to be done in code
until steps 1 to 3 have been ruled out. Tell the user which step you chose
and why. Detail is in `references/`: `style-mapping.md`, `theme-import.md`,
and the generated `tokens.md`, `style-fields.md` and `block-parts.md`.

1. **Existing content.** The change is text, an image, a link, the order or
   structure of blocks, or a new block built from built-in blocks, in a
   page, a reusable section, a product or collection template, or a menu.
   Prefer a built-in block or a clean composition of them. Check that the
   authorable fields, behavior, CMS placement and deployed storefront
   renderer fit. Do not force a poor fit or write delivery-only fields.
   Use the [Content Blocks reference](https://docs.aimee.shop/docs/sdk/content/blocks)
   for fields and usage, not as proof of what is available on this store.
   Say where it goes: a reusable section for shared content, a product
   template for a product page layout, a page for a one-off.
   - Header chrome (sign in, sign up, menu, search, cart, logo) is blocks in
     the store's header section. Restoring sign in and sign up is an
     `account_menu` block there, or `showSignUp` on the one that exists. The
     promo bar is a promo banner block: its color is that block's own
     fields, not a Branding color.
   - Visibility driven by a store feature (a reviews link while reviews are
     off) is a store setting, not a block edit. Offer to remove blocks that
     are inactive for the store.
   - Add to cart: a button that adds a product to the cart is the built-in
     `cta` block, not a custom block. Its content is `text` plus
     `"action": "add_to_cart"` and
     `"addToCart": { "variantId": "<variant uuid>", "quantity": 1 }`, with
     no `url` or `newTab`. Quantity is 1 to 99. Hero buttons cannot add to
     the cart. The button renders only when the storefront runs
     `@aimee.shop/blocks` 0.10.0 or later and passes `ctaAddToCart` to
     `BlockRenderer`. Check this before placing it; if it is missing, a
     developer has to add it. For a link in an email or ad, use
     `/cart/add?items=<variant uuid>:<qty>` on the store's domain (admin:
     Content > Collections > Build cart link). The storefront needs the
     `/cart/add` route.
   - Example: "Show the same FAQ on three product pages": use an
     `accordion` in a reusable section so editors maintain one copy.
   - Example: "Make the landing page button open a video": use a `cta` with
     `action: video` on that page when the deployed renderer supports the
     video URL. This is not a platform gap.
2. **Branding or the store stylesheet.** The change is site-wide.
   - A brand value is a Branding token: a color, the heading type scale, a
     button size or look, the corner radius, the page width. Example: "all
     buttons larger".
   - A site-wide rule that is not a token is the store stylesheet: read the
     draft, `stores.stylesheet.saveDraft`, then publish with a confirmation.
     Imported CSS or SCSS goes through `stores.stylesheet.import` first
     (`references/theme-import.md`); never upload a whole theme.
3. **One block's look.** The change is to one block. Take the first that
   fits: the block's Style field (padding, width, background, text color,
   font size, heading `size`); then a branding override on that block for
   nested headings or buttons; then block CSS against `&` for what fields
   and tokens cannot express (letter spacing, text transform, hover
   effects, inner parts). Detail and limits: `references/style-mapping.md`.
   - Before block CSS, read the block (`cms.blocks.get`) and its entry in
     `references/style-fields.md`. Check every Style field and content
     field, sizes included: a logo has a maximum height, a heading has a
     `size`, a hero has its own sizes. "No hard-coded sizes" does not mean
     leave sizes alone. Block CSS is for what no field expresses.
   - Read the fields of every block you will change before the first write,
     not only the first one, and use a field over block CSS when one fits.
     Example: `nav_menu` `hideChevron` hides the submenu arrows and opens
     submenus on hover; CSS that stretches the submenu button over the link
     stops the link going to its page.
   - Try block CSS live first: with a browser tool that runs page scripts
     (Claude in Chrome, Playwright MCP or similar), add the rule in the
     browser on the storefront page or draft preview and change it there
     until it does what was asked and links and menus still work, then write
     it to the CMS once. Do not iterate by rewriting the draft. Without a
     browser tool, write it to the draft, give the user the draft preview link and what to
     check (arrows hidden, menu opens on hover, top-level link goes to its
     page), and wait for their answer before publishing.
   - Say which step you used and, for each earlier step, why it did not
     fit: "No Style field for letter spacing, so block CSS", not "used
     block CSS".
   - Before putting class names in a block's CSS classes setting (`cssClass`),
     ask the user which class names the storefront supports. If they do not
     know, use block fields and block CSS. Even when running in the storefront's code folder,
     never inspect local files in a merchant workflow. Only a developer working
     separately on storefront code should check the CSS library there.
   - Payment pages (the cart and saved payment methods templates) and
     payment blocks refuse block CSS and the store stylesheet for payment
     security (PCI DSS). Do not try; tell the merchant why and offer Branding
     and the block's Style fields. If a write is refused with
     `PAYMENT_PAGE_CSS_REFUSED`, pass on the API's message.
4. **Custom block.** An editor-placeable component that the catalog cannot
   provide: new markup or behavior, with editors owning the values and
   placement. Reuse a registered custom type first if its schema and
   deployed renderer fit. A hidden match is not selectable: discuss showing
   it in the picker and get approval; do not create a duplicate. If a
   matching registered type lacks a renderer, ask a developer to map and
   deploy that type rather than registering a copy. Otherwise hand off to
   `/aimee:custom-block`: a developer builds the component in the storefront
   repo and uploads the definition to the CMS. Name the missing behavior or
   data shape and who will build and deploy it.
   - Example: "Let editors set the end time on a sale countdown": reuse a
     fitting registered and rendered `custom:countdown` in the sale page or
     shared section. If no suitable type fits, a developer builds and
     deploys a component that counts down to an editor-supplied datetime.
5. **Full custom storefront code.** Routing and app behavior, for the
   store's developer: routes that are not CMS pages; layout or spacing
   beyond CMS and Branding controls; interface wording kept in the
   storefront's message files (button labels, stock and subscription
   wording, consent and checkout lines, form labels); forms with their own
   handling; checkout and account flows; integrations such as analytics,
   consent and A/B testing. Tell the user it is a storefront code change
   for their developer. Never write storefront CSS for a brand value.
   - Example: "Change what happens when a shopper submits checkout":
     storefront code, not a CMS block; hand off the checkout behavior to the
     developer.
6. **Platform gap.** Nothing above fits and every store would need it. Name the
   missing block, field or option, or the unsupported operation, then log it
   with the `submit_feedback` tool, `kind` `missing_capability`, once for each
   distinct gap:
   - `wanted`: what the merchant asked for, in their words. No name, email
     or other personal detail.
   - `triedSteps`: up to 5 entries of `{ step, tried, whyNotFit }`, one for
     each of steps 1 to 5 you checked and why it did not fit.
   - `blockTypes` and `fields`: the block types and fields involved, when
     there are any.

   Call it only after steps 1 to 5 are checked and the reason each failed is
   written down. The tool returns a report id. Tell the merchant: "I logged
   this as a platform gap (id ...) so Aimee can look at it." Then offer the
   closest thing the CMS can do now and carry on with the workaround the
   merchant agrees to. If the tool is not listed, a store is not pinned, or
   the call fails (a 429 rate limit, for example), say the gap was not
   logged, still explain it, and do not retry. Do not offer storefront code
   as the fix, and do not ask the user to connect or edit their storefront
   repo for content the CMS should hold.
   - Example: "Add a publishing approval step the CMS does not support":
     platform gap; call `submit_feedback`, tell the merchant it was logged, and
     do not build a block for it.

What the CMS holds (steps 1 to 3):

- pages, blog posts, support and legal articles: entry title, excerpt,
  featured image, blocks, page background and text color, visibility by
  country, drafts and scheduling
- product pages: product page templates (gallery, buy box notes, details
  panels and their titles, relation bands, sections), per-product sections,
  and which template a product or the store uses
- menus (header and footer) and the footer entry; promo bar messages are
  Promo Banner blocks in an optional section assigned above navigation where
  the storefront supports that placement. If assignment is not supported,
  check which CMS entry the current storefront reads before proposing edits.
  Do not create a section by guessing its slug.
- redirects, SEO titles and descriptions, media assets
- product and category names, descriptions and images
- branding (theme settings): colors, gradients, fonts, base text size, page
  width, corner radius, button styles, logos, store name, tagline, social
  links

Tools marked "after the MCP update" in the references are not on every
deployment yet. Check `list_sdk_methods`. If a method is missing, say so and
use the admin page named in step 5; do not invent a substitute.

## 5. Show, approve, write, check

Write a draft, open the draft preview, run `cms.entries.check` ("Checks
before every publish" below), publish with one confirmation, then read the
block back. If a value does not change on the page and a browser tool that can run
page scripts is available, find the block by its `data-aimee-block-id` and
`data-aimee-block-type` attributes and its block CSS in the
`style[data-aimee-block-css]` element for that block, then read the block
with `cms.blocks.get`.

Draft preview: call `cms.entries.generatePreviewToken` with the id of the
entry you drafted and open the store's domain plus the `storefrontPath` it
returns. Give the user that link. For a page it is the page itself. For a
shared section (the header, the footer, or a section in `sections` placed on
pages) it is a page that shows the section: the home page for the header,
the footer and sections the storefront shows on every page, otherwise the
first published page that places it. Do not build `/<section slug>`: that is
not a page. The link works for 24 hours and shows the held draft of every
published entry in the store, so draft the section, open the link and check
it before you publish. Nothing goes live until the publish. Product, cart and
checkout pages have no preview; if a section shows only there, tell the user
it cannot be previewed before you publish. When the user is done, turn the
link off with `cms.entries.revokePreviewToken`.

Show the before and after values and tell the user what you will write: the
entry, menu or setting, what it says now, what it will say, and whether it
goes live at once. Wait for a yes.
`sdk_write` makes the change on the first call. `sdk_destructive` takes two
calls: show the summary from the first, then confirm after the user
approves. `get_sdk_method` names the tool for each method. If a
confirmation token expires before the user answers, request a new one and
confirm that; do not drop the change. Tell the user which changes are still
waiting.

Before you resubmit any confirmation token (publish, bulk publish, destructive
change), show the user the confirmation summary you got back and wait for
their yes in a later turn. An earlier "publish" does not skip this. Repeat any
side effect you warned about before, such as content hidden at some width.

When the work is blocked on a decision from the user, ask that question
first, in one message, before you continue other work. Do not ask it again
unless you have new information.

During a long run of tool calls, post a one-line progress update now and
then: what is done and what is next.

- On a published entry, `addBlock` and `updateBlock` write to the draft.
  `cms.entries.update` changes the live site at once. To prepare a change first, use
  `cms.entries.saveDraft`, then `cms.entries.publishDraft` after the user
  approves. A `blocks` list in a draft replaces all blocks, so send every
  block, and send each existing block's `id` back with it (after the MCP
  update) so block ids stay stable. A block without an `id` is a new block.
  Prefer the single-block writes (`updateBlock`, `addBlock`) when one block
  changes.
- A new page is `cms.entries.create` in the pages collection, then
  `cms.entries.publish`.
- Changing the slug of a published entry moves its URL. Ask whether to
  redirect the old path to the new one, so links and search results keep
  working. On yes, send `redirectOldPath: true` with the new `slug` in the
  same `cms.entries.update` (it needs `redirects:create`), and tell the user
  the redirect from `slugRedirect` in the response. On no, leave the flag
  out. Do not create the redirect separately.
- A reusable section changes every page and product that uses it. Check
  `cms.entries.usage` first.
- A product template changes every product that uses it. To change one
  product, use its sections. `products.sections.replace` replaces the whole
  list.
- Save menu edits as a draft. Send the full tree to `cms.navigation.replaceTree`
  with the revision from `getTree` as `expectedRevision`. Preserve unchanged items.
  Check the draft through a `cms.entries.generatePreviewToken` preview link for
  a page showing the menu. Run `cms.entries.check` on the page. Publish only
  after the user approves the summary. Use `cms.navigation.publishDraft` for
  one menu alone. With entry drafts, publish together in one
  `cms.entries.bulkUpdateStatus` call with action `publish-draft`,
  `navigationIds` and `entryIds`.
- `stores.configuration.patchTheme` changes Branding: one `set` or `remove`
  op per changed path, at most 50 ops per call, `ifRevision` from the last
  read (`themeRevision`); on a 409 re-read and ask again. Never send the
  whole theme with `stores.configuration.update`, which replaces it. If
  `patchTheme` is not in `list_sdk_methods`, tell the user the connector
  cannot change Branding yet and stop; write nothing.
- `stores.stylesheet.saveDraft` replaces the stylesheet draft, so read it with
  `stores.stylesheet.get` first and send the whole new source. Nothing goes
  live. `stores.stylesheet.publish` is `sdk_destructive`: show the summary
  (size, rule count, the live version it replaces) and confirm after a yes.

Read the change back with `sdk_read`. If a write tool is not available, tell
the user which Content or Store settings page of the admin to use.

### Visual changes: check the screen, not the numbers

When the change is to how something looks and a browser tool (Claude in
Chrome, Playwright MCP or similar) is available:

- Screenshot the region before the first write and again after, at desktop
  and phone widths. Before publishing, compare the draft preview with the
  reference at both widths. Check layout, backgrounds, gradients (including
  text clipped to a gradient), typography, spacing and line wrapping.
- List every visible difference that remains between the result and what
  the user asked for (or the page they want it to match): size, spacing,
  alignment, color, what shows and what is hidden. Computed styles and
  matching numbers do not count as a match if the screenshots still differ.
- Never report a match while a difference remains. Say what is left and
  what would change it, or ask.
- Without a browser tool, say the result was not checked on screen. The
  first time a visual change comes up in the session, also tell the user
  once that a browser tool (Claude in Chrome or Playwright MCP) would let
  you check the result yourself, then carry on with the draft preview link.
  Do not repeat this later in the session.

When the change is to match another site, compare behavior as well as
looks before the first write: hover, click, what opens and where each link
goes, on both sites. A match that looks right but opens or links somewhere
else is not a match. Without a browser tool, say the behavior was not
compared, give the user the draft preview link and what to check on both
sites, and wait for their answer before publishing.

Header and footer sections render on every page, whatever
`cms.entries.usage` reports: a usage of "no page" does not mean the section
is unused. Treat a header or footer change as site-wide and ask before you
write.

A block's layout setting decides what shows at each width. A `nav_menu` with
the drawer layout shows a menu button at every width, desktop included, and
a hamburger on a desktop page comes from that layout, not from CSS. Read the
block (`cms.blocks.get`) and check its layout setting before you explain or
change how a block appears.

### Checks before every publish

Before anything that makes an entry live (`cms.entries.publish`,
`publishDraft`, `approve`, a bulk publish-draft, or `revertToVersion` on a
published entry), save the draft and read `cms.entries.check` with
`sdk_read` for each entry (`query.version: "draft"`). It returns `issues`,
each with `rule`, `severity`, `path` (the block path or entry field) and
`message`. The platform owns the rules: act on the result, do not check the
rules yourself.

- Errors block publish. Fix each one in the draft, then read the check
  again. Show what you wrote in the approval for the change.
  - `img-alt`: write alt text from what the image shows and what the page
    says around it (the block's text, the entry title, the product name).
    A short phrase; no "image of" and no file names. When you cannot tell
    what the image is for, ask the user. Set the image's decorative flag
    only for pure ornament (a divider, a texture, a pattern that carries no
    information), never to clear the error.
  - `name-empty`: put back a name that says what the control does, such as
    "Open menu" or "Search".
  - `form-label`: write the label the field asks for.
- Warnings do not block publish. Before the publish confirmation, tell the
  user each one in plain words: what is wrong, which block or field (not the
  raw path), and the fix you suggest. For example: two main headings on the
  page, a heading that jumps from level 2 to level 4, a link that only says
  "read more", an SEO title or description that is too short or too long,
  no share image, text too light on its background. Fix a warning only when
  the user agrees; they decide whether to publish with it.
- A refused publish (400 `CONTENT_CHECKS_FAILED`) lists each error's block
  path and rule. Fix those and read the check again before you publish
  again. Never resend a refused publish unchanged.
- A publish that succeeds can return `checks.warnings`. Tell the user any
  you have not already reported.
- `update`, `addBlock` and `updateBlock` on a published entry go live
  without a publish. After one, read the check with `query.version:
  "live"` and report what it finds the same way.
- If `cms.entries.check` is not in `list_sdk_methods`, say so, publish with
  the confirmation, and report any refusal or warnings from the publish.

If the site still shows the old content, check that the entry is published,
that no country or device limit hides it, and that the storefront cache is
cleared (`stores.configuration.clearStorefrontCache`).
