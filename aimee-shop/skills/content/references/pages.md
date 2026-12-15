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

Use narrow filters and the method checks in `cms-reads.md`. For synced
content across entries, see reuse in `composition.md`.
