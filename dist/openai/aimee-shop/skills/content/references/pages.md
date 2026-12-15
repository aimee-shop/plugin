# Pages and collections

For a single page or article, resolve the entry by collection and slug.
Edit just its fields or the target block. A collection groups independent
entries. Change its structure only for a shared requirement. For a knowledge
base, plan a type, collection, entries and data-driven list and detail pages.

- Collections and content types: `cms.collections.list`,
  `cms.contentTypes.list`. A store can have its own content types and
  fields, so read them instead of assuming.
- Entries: `cms.entries.list` for the collection, `cms.entries.get` for the
  blocks and fields, `cms.entries.getDraft` for a pending draft.

For search metadata, verify `seoTitle` and `seoDescription` on the entry.
Keep the visible heading, entry title, slug and canonical unchanged unless
requested. Use a narrow `cms.entries.saveDraft` where supported, preserving
unrelated pending work. Verify the saved fields separately from rendered
metadata. Search snippets are outside the store's control.

For a new page plan the shopper's goal, editable hierarchy and mobile
reading order together (`visual-changes.md`). Confirm collection, slug,
links, permissions and method. Validate the complete initial tree per
`composition.md`. After approval include it in one draft `cms.entries.create`
when supported. Read back, check and preview on desktop and mobile
before separate publication approval. Never replace an existing tree to save calls.

Use narrow filters and the method checks in `cms-reads.md`. For synced
content across entries, see reuse in `composition.md`.
