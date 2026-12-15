# Reading the CMS

If the client defers tool schemas, load the Aimee tools you need
(`inspect_cms`, `sdk_read`, `sdk_write`) in one tool search before the first
CMS or theme read. Find methods with `list_sdk_methods` (`cms.`) and check each one with
`get_sdk_method` before the first call. Fetch a missing schema once and
reuse it; never call a write to discover a method or field. Read the parts
the request touches with `sdk_read`:

- Collections and entries: `pages.md`. Product templates: `templates.md`.
- Named tree items: `cms.navigation.list`, then `cms.navigation.getTree`.
  For a rename preserve destination, descendants and order. Skip block,
  catalog, browser and project discovery. Keep the current draft and
  revision per `write-and-publish.md`. In a plan start with the scoped
  menu and its tree. Explain the exact change, shared impact, revision
  check and readback. Finish there for a draft. Keep the store check internal unless the
  user must choose a store.
- Branding: `themeSettings` in `stores.configuration.get`.
- Redirects: `storefrontRedirects.list`.

Find one entry, block or product with a narrow lookup, not by listing a
whole collection: `cms.content.search` for text, `cms.entries.outline` for
one entry's block tree, or a slug or search filter on `cms.entries.list` and
`products.list`. A full `sections` or product list can run to tens of
thousands of characters.

Confirm current ownership in the approval request. Do not claim a store
lacks templates, menus or pages without checking the complete scoped list.

**Match the read to the edit.** Reuse verified fields from `inspect_cms`
or fill gaps with `cms.blocks.get`. Skip catalog paging for existing field
edits and pure same-list reorders (`composition.md`). For additions,
other structural changes or an exhaustive no-fit claim, require the full
catalog. Inspect `cms.blocks.catalog` with `get_sdk_method`, then call `sdk_read`
for the pinned store. Follow each
returned `catalog_cursor` as a top-level `sdk_read` input (not in `args`)
on the same store until there is no next cursor. For an oversized record,
concatenate the decoded `fragment` strings for that record in order, then
parse the combined JSON. If a read fails, is incomplete, or the tool is
unavailable, use the full Content > Blocks catalog in admin for that store
(not just the picker). If you cannot verify the catalog, say so. An unread
or partial catalog is not empty: do not conclude there is no match or
propose a new type on that basis. Read every page before comparing blocks
for a composition (`decision-steps.md`, step 1).

For example, correct a sentence using the verified draft Text definition.
Adding a sibling needs the complete catalog. Within this task reuse verified
method schemas, capabilities and a complete catalog only for matching scope
and revisions. Refresh on conflict, incomplete evidence, scope change or
unknown or changed revision. Never combine pages across revisions. Keep
draft and target revisions current independently. Never probe with writes.

For structural edits read `cms.capabilities` and draft `cms.blocks.get` as in
`composition.md`. Verify the installed methods and fields each session.
Publishing a catalog does not update an installed plugin.
