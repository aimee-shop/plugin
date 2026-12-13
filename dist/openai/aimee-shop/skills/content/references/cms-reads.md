# Reading the CMS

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
  defaults (`cms.pageTemplates.listDefaults()`).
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
