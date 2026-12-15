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

## Build a new page

1. Confirm the audience, goal, approved copy, assets and destinations.
   Take one comparable approved region as a reference for typography,
   spacing, width, imagery and actions (`visual-changes.md`). Use Branding
   if none exists.
2. Plan an editable hierarchy with the most important message first.
   Keep offer, action and terms easy to find. Map the actual blocks,
   children, links and assets. Plan phone reading order and image crop.
3. Validate the complete initial tree per `composition.md`. Verify the
   collection, unused slug, permissions and create schema. Check the
   complete scoped catalog, contexts, slots, required fields and active
   depth and node limits from `cms.capabilities`. Check current revisions
   for the catalog and any referenced sources. A new entry has no prior
   draft or slot revision. Refresh and revalidate on conflict.
4. Show the layout and destination. After approval send the initial
   blocks in one draft `cms.entries.create` when supported. Avoid an
   empty entry followed by individual adds. Never replace an existing tree
   to save calls.
5. Read back the saved tree and links, run `cms.entries.check`, then
   preview the draft on desktop and phone where available. Check order,
   wrapping, crop, terms and action against the reference. Report gaps
   and unverified views. Publication needs separate approval.

Use narrow filters and the method checks in `cms-reads.md`. For synced
content across entries, see reuse in `composition.md`.
