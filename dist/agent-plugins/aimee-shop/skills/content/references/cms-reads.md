# Reading the CMS

If the client defers tool schemas, load the Aimee tools you need
(`inspect_cms`, `sdk_read`, `sdk_write`) in one tool search before the first
CMS or theme read. Find methods with `list_sdk_methods` (`cms.`) and check each one with
`get_sdk_method` before the first call. Fetch a missing schema once and
reuse it; never call a write to discover a method or field. Read the parts
the request touches with `sdk_read`:

- Collections and entries: `pages.md`. Product templates: `templates.md`.
- Menus: `cms.navigation.list`, then `cms.navigation.getTree`.
- Branding: `themeSettings` in `stores.configuration.get`.
- Redirects: `storefrontRedirects.list`.

Find one entry, block or product with a narrow lookup, not by listing a
whole collection: `cms.content.search` for text, `cms.entries.outline` for
one entry's block tree, or a slug or search filter on `cms.entries.list` and
`products.list`. A full `sections` or product list can run to tens of
thousands of characters.

Confirm current ownership in the approval request. Do not claim a store
lacks templates, menus or pages without checking the complete scoped list.

**Read the catalog for additions and structural edits.** For a field edit on an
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
propose a new type on that basis. Read every page before comparing blocks
for a composition (`decision-steps.md`, step 1).

For example, correct a sentence using the verified draft Text definition.
Adding a sibling needs the complete catalog. Within this task reuse verified
method schemas, capabilities and a complete catalog only for matching scope
and revisions. Refresh on conflict, incomplete evidence, scope change or
unknown or changed revision. Never combine pages across revisions. Keep
draft and target revisions current independently. Never probe with writes.

For nested edits read `cms.capabilities` and draft `cms.blocks.get` as in
`composition.md`. Verify the installed methods and fields each session.
Publishing a catalog does not update an installed plugin.
