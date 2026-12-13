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

## 2. Make two choices before any block lookup

Content owner: where the thing lives. A content type and collection, an
entry, a reusable section, a page, a template, or a menu. A request that
repeats across items ("add a guarantee to every product", "add a knowledge
base") belongs to a collection, section or template, not to one block.

Style owner (styling requests only): take the first that fits. A Branding
token, the store stylesheet, a block's Style and content fields, a block
branding override, then block CSS last. Detail: `references/style-mapping.md`.

Tell the user both choices and why. Then find the one block
(`references/target.md`): by block id, `htmlId`, entry slug or title plus its
text, block type, or a storefront URL plus its text. Ask which one when more
than one matches, and check for a shared section (`cms.entries.usage`): ask
"everywhere or only this page" before you write.

## 3. Read the CMS before you propose anything

Find methods with `list_sdk_methods` and check each with `get_sdk_method`
before the first call. Read the parts the request touches with `sdk_read`:
collections, content types, entries, templates (`cms.pageTemplates.listDefaults()`
for the defaults), menus, Branding, redirects. The list is in
`references/cms-reads.md`. Use narrow lookups (`cms.content.search`,
`cms.entries.outline`, a slug or search filter), not whole collections.

For a styling request, read `stores.stylesheet.get` before the first write.
A rule there that already styles the target is edited there only when its
scope matches the request; a one-off stays on the block. Read the block
(`cms.blocks.get`, which returns its type fields) and clear any block CSS that
would override the change.

Read `cms.blocks.catalog` only to choose a block type to add (paging steps in
`references/cms-reads.md`). An unread or partial catalog is not empty.

Tell the user where the thing lives now. Do not say a store has no templates,
menus or pages without having listed them.

## 4. Decision tree

Take the first step that fits. Tell the user which step you chose and why.
Do not say a change has to be done in code until steps 1 to 3 are ruled out.
Steps 1, 4, 5 and 6: `references/decision-steps.md`. Steps 2 and 3:
`references/style-mapping.md`, `references/theme-import.md`, and the generated
`tokens.md`, `style-fields.md` and `block-parts.md`.

1. **Existing content.** Text, an image, a link, the order or structure of
   blocks, or a block built from built-in blocks, in a page, section,
   template or menu.
2. **Branding or the store stylesheet.** The change is site-wide: a Branding
   token, or a stylesheet rule (read, `saveDraft`, publish with a
   confirmation). Never upload a whole theme.
3. **One block's look.** Style and content fields first, then a branding
   override, then block CSS against `&`. Read the fields of every block you
   will change before the first write. Say which step you used and why each
   earlier step did not fit. Payment pages and payment blocks refuse block CSS
   and the stylesheet: tell the merchant and offer Branding and Style fields.
   Before putting class names in a block's CSS classes setting (`cssClass`),
   ask the user which class names the storefront supports. If they do not
   know, use block fields and block CSS. Even when running in the
   storefront's code folder, never inspect local files in a merchant
   workflow.
4. **Custom block.** A component the catalog cannot provide. Reuse a
   registered custom type first; otherwise `/aimee:custom-block`.
5. **Full custom storefront code.** Routing, app behavior, message files,
   checkout. Tell the user it is a change for their developer. Never write
   storefront CSS for a brand value.
6. **Platform gap.** Nothing above fits. Log it with `submit_feedback`
   (`missing_capability`) after steps 1 to 5 are written down; do not offer
   code as the fix.

## 5. Show, approve, write, check

Write a draft, open the draft preview (`cms.entries.generatePreviewToken`,
`references/write-and-publish.md`), run `cms.entries.check`
(`references/publish-checks.md`), publish with one confirmation, then read
the block back. Product, cart and checkout pages have no preview: say so.
Turn the preview link off with `cms.entries.revokePreviewToken` when done.

Tell the user what you will write: the entry, menu or setting, what it says
now, what it will say, and whether it goes live at once. Wait for a yes.
`sdk_write` makes the change on the first call. `sdk_destructive` takes two
calls: show the summary from the first, confirm after the user approves.
`updateBlock`, `addBlock`, `deleteBlock` and `reorderBlocks` write to the
draft; `cms.entries.update` on a published entry goes live at once.

Before you resubmit any confirmation token (publish, bulk publish,
destructive change), show the user the confirmation summary and wait for
their yes in a later turn. An earlier "publish" does not skip this. Repeat any
side effect you warned about before. If a token expires first, request a new
one and tell the user which changes are still waiting.

When the work is blocked on a decision from the user, ask that question
first, in one message, before you continue other work. Do not ask it again
unless you have new information. During a long run of tool calls, post a
one-line progress update.

Visual work is bounded (`references/visual-changes.md`). With a browser tool
(Claude in Chrome, Playwright MCP or similar), keep the reference and the
preview open in two tabs. Measure both once per agreed width, make one change
set, allow one correction, save each block once, then report what still
differs. Do not loop until it matches, and do not iterate by rewriting the
draft. Never report a match while a difference remains. Without a browser
tool, say the result was not checked on screen, give the draft preview link
and what to check, and wait for the answer before publishing.

Read the change back with `sdk_read`. If a write tool is not available, tell
the user which Content or Store settings page of the admin to use.
