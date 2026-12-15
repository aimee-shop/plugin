---
description: >
  Use for Aimee storefront edits, visual comparisons, audits and layout
  diagnosis, including read-only requests to compare a header, footer or
  page with another site. Load before inspecting the storefront or reading
  its CMS, stylesheet or theme. Match a hero to a screenshot, fix the
  mobile header or rename a menu item. Edit pages, sections, product
  pages and templates, menus, footer, titles, redirects, banners, buttons,
  colors, fonts, layout and styling, or import a theme or CSS.
  Skip unrelated comparisons.
---

# Change what the site shows

At a gate, name the site, ask the user to sign in once in the browser
and wait for confirmation. Never ask for login details,
capture the form, change stores or treat sign-in as publish approval.
Never read secrets, credentials, project source or infrastructure.
Never repeat a denied action. For code, use only findings already supplied
by the `inspect-storefront` skill (`/aimee:inspect-storefront`).

For a visual request, read relevant parts of `references/visual-changes.md`
before investigating. Even for read-only diagnosis, do steps 1-3
before measurements or CSS advice.
Capture at most 25 relevant descendants per region. Summarize repeats
and exceptions. Reuse the capture unless the page or state changed.
Keep the user's chosen browser even if it cannot resize.
Give manual checks for missing widths without proposing a switch.
For nonvisual requests, including ordinary text or menu-only edits, skip
browser discovery, setup and inspection.

## 1. Pick the store

Call `whoami`, then `set_scope` with no arguments. For multiple unpinned
stores, ask which one and pin it. See the `setup` skill (`/aimee:setup`).

## 2. Make two choices before any block lookup

Content owner: where the thing lives. A content type and collection, an
entry, a reusable section, a page, a template, or a menu. For a knowledge
base, plan a type, collection, entries and data-driven list and detail pages.
For guarantees on all products, check one reusable section covers default
and assigned templates.

Style owner: check native Style and content fields first for one block.
For a shared change, trace the rule or token that owns it.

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
  content and settings keys and CSS parts. Keep the package version.
  Without section reads use scoped fields or
  `search_knowledge` with docType `guide` for the exact type and field or selector.

For SDK reads, verify methods as in `references/target.md`.
For an existing block, prefer `inspect_cms` after identifying the content
owner or narrowing the search (`references/target.md`). Reuse its evidence
and fill only gaps. If absent, use the scoped SDK path there. The selected
store's definition wins over packaged references. Use `cms.blocks.catalog`
to choose a type or check a structural edit (see `references/composition.md`). For templates check defaults
with `cms.pageTemplates.listDefaults()`. For menu-only edits use
`cms.navigation.list` and `cms.navigation.getTree`, with no block lookup.
Check placement, visibility, rendering and shared uses. Ask "everywhere
or only this page" for shared sections.
For one page, style its `module` placement. Check its fields
and overrides first, then scope any needed block CSS to that module. Never
copy the section for a style change. Headers and footers are site-wide.

For styling, apply `references/style-mapping.md` to the target and controlling
containers. Compare pending and live evidence. Preserve unrelated
declarations and drafts. Remove only a confirmed in-scope conflict.
`saveDraft` replaces the complete pending stylesheet. Preserve
unrelated changes. Nothing goes live until a separately approved publish,
which publishes the entire draft. Never save a cut or reconstructed sheet.
Get a complete supported read or explain the blocker.
`stores.configuration.patchTheme` goes live immediately.

## 4. Decision tree

Use the first fit for the confirmed scope.
Rule out steps 1-3 before code. Publish approval is separate.
Steps 1, 4, 5 and 6: `references/decision-steps.md`. Steps 2 and 3:
`references/style-mapping.md` and `references/theme-import.md`.

1. **Existing content.** Text, images, links or arranging built-in blocks
   in a page, section, template or menu. Keep a direct edit direct. If no
   single block fits a region, compose standard blocks before steps 4-6:
   inline for one use, one shared section placed by `module` for synced
   content. Never flatten it into custom markup.
2. **Branding or the store stylesheet.** Use Branding for a site-wide token.
   For shared styling, reuse the matching rule (read, `saveDraft`, preview,
   confirm publish). Never upload a whole theme.
3. **One block's look.** Style and content fields first, then a branding
   override, then block CSS against `&`. Read the fields of every block you
   will change before the first write. Say which step you used and why each
   earlier step did not fit. Payment pages (cart, checkout) and blocks
   refuse block CSS and the stylesheet: tell the merchant and offer Branding and Style fields.
   Before putting class names in a block's CSS classes setting (`cssClass`),
   ask the user which class names the storefront supports. If unsure,
   use block fields and block CSS. Never inspect local files, even when
   running in the storefront's code folder.
4. **Custom block.** A component the catalog cannot provide. First name
   the best composition and the exact missing behavior. Reuse a registered
   custom type; otherwise the `custom-block` skill (`/aimee:custom-block`).
5. **Full custom storefront code.** Routing, app behavior, message files,
   checkout. Refer to the developer.
6. **Platform gap.** Nothing above fits. Log it with `submit_feedback`
   (`missing_capability`) after steps 1 to 5 are written down; do not offer
   code as the fix.

## 5. Show, approve, write, check

Keep normal merchant replies short. Give findings, the recommended change
and where to make it, what needs approval and what you couldn't verify.
Omit internal steps.

Load this skill before CMS or theme writes.
Run the pre-write checks in `references/target.md`, then
state the confirmed destination, scope and reasoning once. Never probe with
a write. On a mixed request, finish the approved supported edits and report
the rest.
Show old and new values and what goes live. Wait for a yes.
Follow `references/write-and-publish.md`.
`sdk_write` makes the change on the first call. `sdk_destructive` takes two
calls: show the summary from the first, confirm after the user approves.
`updateBlock`, `addBlock`, `deleteBlock` and `reorderBlocks` write to the
draft; `cms.entries.update` on a published entry goes live at once.

Before resubmitting any confirmation token, show the user the confirmation
summary and wait for their yes in a later turn. An earlier "publish" does not
skip this. Repeat any side effect you warned about before. If a token expires first, request a new
one and list pending changes.

When blocked on a decision from the user, ask that question
first, in one message, before you continue other work. Do not ask it again
unless you have new information. On long runs, post a one-line progress update.

For visual work, try block CSS on the page before writing it when possible.
Use one change set and at most one correction before saving each block once.

For entries, finish every edit, run `cms.entries.check`
(`references/publish-checks.md`), then share the preview if available
(`cms.entries.generatePreviewToken`). A later edit makes both stale: rerun
them. Product, cart and checkout pages have no preview. Say so. For visual edits verify the preview against
the request and any retained reference. Report remaining differences and
stop. Never claim a match while any remain or save a second speculative draft.
Give precise steps for missing checks. Await results before publishing.
Revoke the link when done (`cms.entries.revokePreviewToken`).

Read the change back with `sdk_read`. Without a write tool, name the admin
Content or Store settings page to use.
