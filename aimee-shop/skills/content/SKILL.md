---
description: >
  Use for Aimee storefront edits, visual comparisons, audits and layout
  diagnosis, including read-only requests to compare a header, footer or
  page with another site. Load before inspecting the storefront or reading
  its CMS, stylesheet or theme. Match a hero to a screenshot, fix the mobile header,
  change a menu or make a heading bigger. Edit pages, sections, product
  pages and templates, menus, footer, titles, redirects, banners, buttons,
  colors, fonts, layout and styling, or import a theme or CSS.
---

# Change what the site shows

At an access gate, ask the user to sign in in the browser and wait.
Never read cloud secrets, developer credentials,
local source checkouts or infrastructure. Never repeat a denied action.

For a visual request, read the relevant parts of `references/visual-changes.md`
before investigating. Even for read-only diagnosis, complete steps 1-3
before measurements or CSS advice. Only an unknown owner permits one
targeted source lookup. Return to the CMS.
Keep the user's chosen browser even if it cannot resize.
Give manual checks for missing widths without proposing a switch.
For nonvisual requests, including ordinary text or menu-only edits, skip
browser discovery, setup and inspection.

## 1. Pick the store

Call `whoami`, then `set_scope` with no arguments. For multiple unpinned
stores, ask which one and pin it. See the `setup` skill (`/aimee:setup`).

## 2. Make two choices before any block lookup

Confirm both in step 3.

Content owner: where the thing lives. A content type and collection, an
entry, a reusable section, a page, a template, or a menu. For a knowledge
base, plan a type, collection, entries, data-driven listing and detail pages.
For a guarantee on every product, plan one reusable section and check coverage
across default and assigned templates.

Style owner (when styling), in priority order. A Branding token, the store
stylesheet, a block's Style and content fields, a block branding override,
then block CSS last.

<!-- BEGIN generated blocks -->
### Block map (@aimee.shop/blocks 0.11.0-dev.252)

Allowed contexts default to EPS+. Brackets replace that list. E entry,
P product template, S section, H header, + other contexts (see block-parts.md).
Omitted contexts are unavailable. Reserved and renderer-only types cannot be added.

- text: accordion article_page[EPS] heading quote tabs text
- commerce: account_addresses[ES+] account_auth[ES+] account_orders[ES+] account_payment_methods[ES+] account_profile[ES+] account_subscriptions[ES+] cart_lines[+] cart_summary[+] category_nav collection_page countdown cta free_shipping_bar order_actions[ES+] order_summary[ES+] payment_icons[PS+] product_card[EPS] product_grid promo_banner[EPSH+] review_form reviews_list[EPS] subscription_detail[ES+] wishlist[ES+]
- layout: account_menu[ESH+] breadcrumbs card_grid cart_icon[H] columns[EPSH+] comparison_table[EPS] container[EPSH+] content_list divider hero logo[H] module[EP+] nav_menu[ESH] search[H] spacer
- media: carousel gallery[EPS] image image_hotspots[EPS] video video_lightbox[EPS]
- advanced: chat_widget[renderer-only] code[EPS] contact_form[EPS] custom[reserved] embed[EPS] form_embed[EPS] newsletter
- product: product_buy_box[PS] product_details[PS] product_gallery[PS] product_modules[PS] product_relations[PS+]

For collections, entries, menus, sections and templates see `references/cms-reads.md`.
For styling order see `references/style-mapping.md`.
<!-- END generated blocks -->

## 3. Confirm the owner before proposing an edit

- Known edit? Go straight to scoped store reads.
- Unfamiliar workflow? Use `search_knowledge` with domain `content` and
  docType `playbook`. If unavailable, use docs.aimee.shop.
- Unknown field or selector? Read only the matching heading or range in
  `references/tokens.md` by token family, `references/style-fields.md` for
  shared settings or `references/block-parts.md` by type for contexts,
  content and settings keys and CSS parts. Keep the package version with
  the result. If section reads are unavailable, use scoped fields or
  `search_knowledge` with docType `guide` for the exact type and field or selector.

Find methods with `list_sdk_methods`, check each with `get_sdk_method` before
first use and read with `sdk_read`. Reuse signatures and reads for the same
store and revision. Confirm the owner in the scoped CMS
before any block lookup. For templates check defaults with
`cms.pageTemplates.listDefaults()`. For menu-only edits use
`cms.navigation.list` and `cms.navigation.getTree`, with no block lookup.

For block tasks only, resolve the target (`references/target.md`).
Use narrow lookups (`cms.content.search`, `cms.entries.outline`) for an existing
element. Before proposing controls or CSS, read each implicated existing
block with `cms.blocks.get`, which returns its type fields.
The selected store's definition wins over packaged references.
Ask which match if ambiguous. Read `cms.blocks.catalog` only to choose a block
type to add. Follow all pages for the pinned store (`references/cms-reads.md`).
Neither a partial search nor a partial catalog proves absence. Never infer
store availability from the map. Check placement, visibility, rendering and
shared uses (`cms.entries.usage`). Ask "everywhere or only this page" for
shared sections. For one page, style its `module` placement. Check its fields
and overrides first, then scope any needed block CSS to that module. Never
copy the section for a style change. Headers and footers are site-wide.

For styling, include controlling containers. Read Branding with
`stores.configuration.get` and read `stores.stylesheet.get` before choosing
the change. Compare pending and live versions, selectors, relevant block fields and overrides.
Reuse a shared rule only when its scope matches. Keep one-offs on the block.
Preserve unrelated declarations and drafts. Remove only a confirmed in-scope
conflict. A stylesheet save replaces the full source. Never save a cut or
reconstructed sheet. Get a complete supported read or explain what is blocked.
`stores.configuration.patchTheme` goes live immediately.

## 4. Decision tree

Use the first fit. Tell the user which step you chose and why in step 5.
Publish approval is separate.
Rule out steps 1-3 before suggesting code.
Steps 1, 4, 5 and 6: `references/decision-steps.md`. Steps 2 and 3:
`references/style-mapping.md` and `references/theme-import.md`.

1. **Existing content.** Text, an image, a link, the order or structure of
   blocks, or a block built from built-in blocks, in a page, section,
   template or menu.
2. **Branding or the store stylesheet.** Use Branding for a site-wide token.
   For shared styling, reuse the matching rule (read, `saveDraft`, preview,
   confirm publish). Never upload a whole theme.
3. **One block's look.** Style and content fields first, then a branding
   override, then block CSS against `&`. Read the fields of every block you
   will change before the first write. Say which step you used and why each
   earlier step did not fit. Payment pages and payment blocks refuse block CSS
   and the stylesheet: tell the merchant and offer Branding and Style fields.
   Before putting class names in a block's CSS classes setting (`cssClass`),
   ask the user which class names the storefront supports. If unsure,
   use block fields and block CSS. Never inspect local files, even when
   running in the storefront's code folder.
4. **Custom block.** A component the catalog cannot provide. Reuse a
   registered custom type first; otherwise `/aimee:custom-block`.
5. **Full custom storefront code.** Routing, app behavior, message files,
   checkout. Tell the user it is a change for their developer. Never write
   storefront CSS for a brand value.
6. **Platform gap.** Nothing above fits. Log it with `submit_feedback`
   (`missing_capability`) after steps 1 to 5 are written down; do not offer
   code as the fix.

## 5. Show, approve, write, check

Before writing, state the confirmed destination, scope and reasoning once.
Show the current and proposed values and what goes live immediately. Wait
for a yes. Follow `references/write-and-publish.md`.
`sdk_write` makes the change on the first call. `sdk_destructive` takes two
calls: show the summary from the first, confirm after the user approves.
`updateBlock`, `addBlock`, `deleteBlock` and `reorderBlocks` write to the
draft; `cms.entries.update` on a published entry goes live at once.

Before you resubmit any confirmation token (publish, bulk publish,
destructive change), show the user the confirmation summary and wait for
their yes in a later turn. An earlier "publish" does not skip this. Repeat any
side effect you warned about before. If a token expires first, request a new
one and tell the user which changes are still waiting.

When blocked on a decision from the user, ask that question
first, in one message, before you continue other work. Do not ask it again
unless you have new information. During a long run of tool calls, post a
one-line progress update.

For visual work, try block CSS on the page before writing it when possible.
Use one change set and at most one correction before saving each block once.

For entry edits, write a draft, provide the draft preview when available
(`cms.entries.generatePreviewToken`) and run `cms.entries.check`
(`references/publish-checks.md`) before publishing. Product, cart and checkout
pages have no preview. Say so. For visual edits verify the preview against
the request and any retained reference. Report remaining differences and
stop. Never claim a match while any remain or save a second speculative draft.
For missing checks, give the user precise steps and wait for their answer
before publishing. Revoke the link when done (`cms.entries.revokePreviewToken`).

Read the change back with `sdk_read`. If a write tool is not available, tell
the user which Content or Store settings page of the admin to use.
