---
description: >
  Use first for Aimee storefront capability questions, even without an edit. Can an
  existing block do this? Is a new block needed? Includes unfamiliar types.
  Use for Aimee storefront edits, visual comparisons and layout diagnosis,
  including read-only audits of a header, footer or page against another site.
  Load before inspecting the storefront or reading its CMS, styles or theme.
  Covers account menus, images, spacing, campaign and product pages,
  SEO titles, templates, sections, redirects, styling, screenshot matching,
  theme and CSS imports.
  Skip unrelated comparisons.
---

# Storefront content

At a gate name the site, ask the user to sign in once and wait.
Never request credentials, capture the form, switch stores or treat
sign-in as publish approval.
Never read secrets, credentials, project source or infrastructure.
Never repeat a denied action. For code, use only findings already supplied
by the `inspect-storefront` skill (`/aimee:inspect-storefront`).

For a visual request read `references/visual-changes.md`
before investigating. For read-only diagnosis do steps 1-3
before measurements or CSS advice.
Capture at most 25 relevant descendants per region. Summarize repeats
and exceptions. Reuse the capture unless the page or state changed.
Keep the user's chosen browser even if it cannot resize.
Give manual checks for missing widths without proposing a switch.
For nonvisual requests, including ordinary text or menu-only edits, skip
browser discovery, setup and inspection.

## 1. Pick the store

Run `whoami` then `set_scope` without arguments each session.
Ask if unclear. Pin one. Keep routine setup out of replies.

## 2. Resolve ownership before block lookup

Split requests by outcome, placement, device and shopper state.
Menu-only edits change identified items in a named tree. For buttons,
panels, hover or drawers resolve the block and slot. Read
`references/composition.md` for accounts and structural edits.
Trace `account_menu` behavior (including `openOnHover`), panel and
trigger separately. For `signedInTrigger` check `account_identity` mode,
prefix and fallback. Verify each renderer and host input. Preserve drawers.
For each region verify content, layout, style and behavior separately.
Content owner: where the thing lives. A content type and collection, an
entry, a reusable section, a page, a template, or a menu.
Style owner: check native Style and content fields first for one block.
For a shared change, trace the rule or token.
Explain CMS choices despite deployment gaps
(`references/ownership.md`). Proceed with verified parts and report unknowns.
Name which drafts can proceed independently. Reuse confirmed facts.
Products use `references/templates.md`.
For pages read `references/pages.md`. For new pages
follow its five steps even when planning. Match a comparable region.
Plan editable blocks, phone order and crop. Validate slots, active limits
and revisions. After approval use one draft `cms.entries.create` with
initial blocks if supported. Read back, check and preview phone and desktop.

<!-- BEGIN generated blocks -->
### Block map (@aimee.shop/blocks 0.18.0)

Default EPS+. Brackets replace it. E entry,
P product template, S section, H header, + other contexts (see block-parts.md).
Verify live contexts. Never add reserved or renderer-only types.

- text: accordion article_page[EPS] heading[EPSH+] quote tabs text[EPSH+]
- commerce: account_addresses[ES+] account_auth[ES+] account_orders[ES+] account_payment_methods[ES+] account_profile[ES+] account_subscriptions[ES+] cart_lines[+] cart_summary[+] category_nav collection_page countdown cta free_shipping_bar order_actions[ES+] order_summary[ES+] payment_icons[PS+] product_card product_grid promo_banner[EPSH+] review_form reviews_list[EPS] subscription_detail[ES+] wishlist[ES+]
- layout: account_menu[ESH+] breadcrumbs card_grid cart_icon[H] columns[EPSH+] comparison_table[EPS] container[EPSH+] content_list divider[EPSH+] hero logo[H] module[EP+] nav_menu[ESH] search[H] spacer[EPSH+]
- media: carousel gallery[EPS] image[EPSH+] image_hotspots[EPS] video video_lightbox[EPS]
- advanced: chat_widget[renderer-only] code[EPS] contact_form[EPS] custom[reserved] embed[EPS] form_embed[EPS] newsletter
- product: product_buy_box[PS] product_details[PS] product_gallery[PS] product_modules[PS] product_relations[PS+]
- child-only: 54 parts (account_* cart_* order_* product_* subscription_*) go inside their parent block; see block-parts.md.

For collections, entries, menus, sections and templates see `references/cms-reads.md`.
For styling order see `references/style-mapping.md`.
<!-- END generated blocks -->

## 3. Confirm the owner before proposing an edit

- Capability? Check placement and shared use. A verified field on
  the block or parent suffices. Stop searching even with a partial catalog.
  Preserve state. Test behavior before claiming it works.
- Known edit? Go straight to scoped store reads.
- Unfamiliar workflow? Use `search_knowledge` with domain `content` and
  docType `playbook`. If unavailable, use docs.aimee.shop.
- Unknown field or selector? Read only the matching heading or range in
  `references/tokens.md` by token family, `references/style-fields.md` for
  settings or `references/block-parts.md` by type. Keep the package version.
  Else use scoped fields or
  `search_knowledge` (docType `guide`) for the exact type and field or selector.

Verify methods per `references/target.md`. For an existing block,
prefer `inspect_cms` after identifying the content owner or narrowing
the search. Reuse evidence. Check unset controls, parents, children
and references. The selected store's definition wins over packaged references.
Use `cms.blocks.catalog` to choose a type or check a structural edit.
Skip paging for verified fields and pure sibling reorders. Require the
full catalog before ruling out a fit.
For menu-only edits use `cms.navigation.list` and `cms.navigation.getTree`,
with no block lookup. On rename preserve links, order and other items.
Draft the full tree via `cms.navigation.replaceTree` with `expectedRevision`
from that read. For drafts stop after readback.
Clarify shared scope.
For one page, style its `module` placement. Check fields and overrides first.
Scope block CSS to that module. Never copy the section for styling.
Explain shared impact and visibility before approval.

Check image spacing and display size separately. Verify crop at both widths.
Keep intrinsic dimensions. Display size cannot prove fewer transferred
bytes. Use placement alt. Preserve library metadata.
For styling, apply `references/style-mapping.md` to the target and
controlling containers. Follow its draft safeguards.

## 4. Decision tree

Use the first fit. Honor no-code limits.
See `references/decision-steps.md`, `references/theme-import.md`.

1. **Existing content.** Keep a direct edit direct. If no
   single block fits a region, compose standard blocks before steps 4-6:
   inline for one use, one shared section placed by `module` for synced
   content. Never flatten it into custom markup.
2. **Branding or the store stylesheet.** Branding for tokens.
   Reuse rules. Read, `saveDraft`, preview and confirm. Never upload a whole theme.
3. **One block's look.** Style and content fields first, then a branding
   override, then block CSS against `&`. Read the fields of every block you
   will change before the first write. Say which step you used and why each
   earlier step did not fit. Payment pages (cart, checkout) and blocks
   refuse block CSS and the stylesheet: tell the merchant and offer Branding and Style fields.
4. **Custom block.** First name
   the best composition and the exact missing behavior. Reuse a registered
   custom type; otherwise the `custom-block` skill (`/aimee:custom-block`).
5. **Full custom storefront code.** Refer app logic to developers.
6. **Platform gap.** Document why 1-5 failed before `submit_feedback`
   (`missing_capability`).

## 5. Show, approve, write, check

Keep normal merchant replies short. Give findings, the recommended change
and where to make it, what needs approval and what you couldn't verify.
Omit internal steps. For menu-only plans list just navigation operations
from the pinned store. Start with the tree lookup. Skip setup details.

Load this skill before CMS or theme writes.
Run the pre-write checks in `references/target.md`, then
state the confirmed destination, scope and reasoning once. Never probe with
a write. Hold coupled changes together. Otherwise finish the approved
supported edits and report the rest.
Show old and new values and what goes live. Wait for a yes.
Follow `references/write-and-publish.md`.
Block edits write to the draft. `cms.entries.update` goes live on published entries.

Before resubmitting a token, show the user the confirmation
summary and wait for their yes in a later turn. An earlier "publish" does not
skip this. Repeat any side effect you warned about before. If a token expires first, request a new
one and list pending changes.

When blocked on a decision from the user, ask that question
first, in one message, before you continue other work. Do not ask it again
unless you have new information. On long runs post a one-line progress update.

If possible try block CSS on the page before writing it.
Use one change set and at most one correction before saving each block once.

For entries, finish every edit, run `cms.entries.check`
(`references/publish-checks.md`), then share the preview if available
(`cms.entries.generatePreviewToken`). A later edit makes both stale: rerun
them. Product, cart and checkout pages have no preview. Say so.
Compare with the request and reference. Report differences.
Never claim a match with gaps or save another speculative draft.
Give missing checks. Await results before publishing.
Revoke the link when done (`cms.entries.revokePreviewToken`).

Read back via `sdk_read`. If blocked give the admin path.
