# Preview and write notes

## Order of a draft change

On Claude Code a local hook enforces three rules: this skill is loaded
before a CMS or theme edit, nested adds carry an explicit target, and a
publish has a current draft check for each entry. A block from the hook
names a missing step, not a user denial: do the step, then make the call
once.

`sdk_write` makes the change on the first call. For `sdk_destructive`
show the summary from the first call and confirm only after approval.
`updateBlock`, `addBlock`, `deleteBlock` and `reorderBlocks` write to the draft.

For structural edits follow `composition.md` before writing. The hook
cannot see the complete tree or active limits. After draft readback,
preview supported placements in the intended country and session state.
Check both triggers, keyboard access and focus where available. Report
unverified states. Never promise a product, cart or checkout preview.

1. Finish every edit: add, update, delete and reorder blocks, on every
   entry in scope.
2. Read `cms.entries.check` with `query.version: "draft"` for each entry.
3. Generate the preview link for the entry you changed where supported.
4. Verify the page, then report.

An edit after step 2 or 3 makes that check and link stale. Run both again
before you tell the user what you saw or ask to publish. Never reuse a check
or link from before a reorder.

## Draft preview

Draft preview: call `cms.entries.generatePreviewToken` with the id of the
entry you drafted. Give the user the store's domain plus the `storefrontPath`
it returns. For a page it is the page itself. For a
shared section (the header, the footer, or a section in `sections` placed on
pages) it is a page that shows the section: the home page for the header,
the footer and sections the storefront shows on every page, otherwise the
first published page that places it. Do not build `/<section slug>`: that is
not a page. The link works for 24 hours and shows the held draft of every
published entry in the store, so check the draft before publishing.
The returned path is what the store serves: use it as given. If it does
not load, or differs from the path you expected (for example `/homepage`
where the storefront serves the home page at `/`), report the routing as
unresolved. Do not guess another path.
Open the link yourself only for visual checks with a connected browser.
Nothing goes live until the publish. Before treating a check as draft
verification, confirm the page shows the draft: find a change only the draft
has, such as the new text or block. If nothing tells draft from live, say so.
Product, cart and checkout pages have no preview. If a section shows only
there, tell the user it cannot be previewed before you publish, and say
exactly what you checked in the saved draft (tree, fields, links) and that
the rendered page is unverified. Never publish to preview a change. When the user is done, turn the
link off with `cms.entries.revokePreviewToken`.

## Write notes

If a value does not change on the page and a browser tool that can run page
scripts is available, find the block by its `data-aimee-block-id` and
`data-aimee-block-type` attributes and its block CSS in the
`style[data-aimee-block-css]` element for that block, then read the block
with `cms.blocks.get`.

- On a published entry, `addBlock` and `updateBlock` write to the draft.
  `cms.entries.update` changes the live site at once. To prepare a change first, use
  `cms.entries.saveDraft`, then `cms.entries.publishDraft` after the user
  approves. A `blocks` list in a draft replaces all blocks, so send every
  block, and send each existing block's `id` back with it (after the MCP
  update) so block ids stay stable. A block without an `id` is a new block.
  Prefer the single-block writes (`updateBlock`, `addBlock`) when one block
  changes.
- Create a page with its validated initial blocks where supported
  (`pages.md`). Use `cms.entries.publish` only after separate approval.
- Changing the slug of a published entry moves its URL. Ask whether to
  redirect the old path to the new one, so links and search results keep
  working. On yes, send `redirectOldPath: true` with the new `slug` in the
  same `cms.entries.update` (it needs `redirects:create`), and tell the user
  the redirect from `slugRedirect` in the response. On no, leave the flag
  out. Do not create the redirect separately.
- A reusable section changes every page and product that uses it. Check
  `cms.entries.usage` first. For a one-page change, change that page's
  `module` placement, not the section.
- After a composition write, read back the draft tree with
  `cms.entries.outline` and check links, order and visibility at phone and
  desktop widths. Say which you observed on the draft page at each width and
  which you only read from settings (for example `mobileOrder` set to
  `reverse`). A setting is configured behaviour, not an observed result. If a
  width was not viewed, report it as unverified.
- A product template changes every product that uses it. To change one
  product, use its sections. `products.sections.replace` replaces the whole
  list.
- Start from the current menu draft or live tree if none. Save menu edits
  as a draft. Send the full tree to `cms.navigation.replaceTree`
  with the revision from `getTree` as `expectedRevision`. Preserve unchanged items.
  Read back the draft tree. Stop here for a menu-only draft.
  Before publishing, check a `cms.entries.generatePreviewToken` preview link for
  a page showing the menu. Run `cms.entries.check` on the page. Publish only
  after the user approves the summary. Use `cms.navigation.publishDraft` for
  one menu alone. With entry drafts, publish together in one
  `cms.entries.bulkUpdateStatus` call with action `publish-draft`,
  `navigationIds` and `entryIds`.
- `stores.configuration.patchTheme` changes Branding immediately. Use one `set` or `remove`
  op per changed path, at most 50 ops per call, `ifRevision` from the last
  read (`themeRevision`); on a 409 re-read and ask again. Never send the
  whole theme with `stores.configuration.update`, which replaces it. If
  `patchTheme` is not in `list_sdk_methods`, tell the user the connector
  cannot change Branding yet and stop; write nothing.
- `stores.stylesheet.saveDraft` replaces the stylesheet draft, so read it with
  `stores.stylesheet.get` first. Preserve unrelated edits in the complete draft
  (or live source if no draft). Never save truncated or reconstructed source.
  Nothing goes live until publish. `stores.stylesheet.publish` is `sdk_destructive`: show the summary
  (size, rule count, the live version it replaces) and wait for a yes in a later turn.

Read the change back with `sdk_read`. If a write tool is not available, tell
the user which Content or Store settings page of the admin to use.
