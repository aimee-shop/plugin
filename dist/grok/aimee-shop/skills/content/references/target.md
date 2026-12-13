# Resolving the target block

Find the block before you change it. The main path uses MCP reads and needs no
browser.

## Accepted references

The user can name the block any of these ways, alone or together:
- a block id;
- the block's `htmlId` (the anchor id);
- an entry slug or title, plus the block's text or heading;
- a block type ("the hero", "the promo banner"), with the page;
- a storefront URL plus the block's text.

If the user gives nothing precise ("the button"), ask which page and which
text, once.

## Prefer the scoped CMS inspection

After confirming the store, use `inspect_cms` for existing blocks when
available. Choose `version` (`draft` for pending changes, `published` for live
content). Pass `entryId` and `blockId` together when known. Otherwise use
`pageId`, `sectionId`, `slug` (with optional `collection`) or `query` with
an optional `blockType`. Confirm owner and placement separately. If several
candidates fit, narrow the lookup or ask which one.

Reuse the returned blocks, usage, controls, Branding and stylesheet
evidence for that store and revision. Check the returned version,
`unavailable`, `truncated` and `next`. Fetch only the missing facts needed
for the request. If the tool is absent, use the scoped SDK reads below.
Honor denied reads. Flag gaps that remain.

## Resolve with scoped reads

Find methods with `list_sdk_methods`, check each with `get_sdk_method`
before first use and read with `sdk_read` (`cms-reads.md`). Reuse signatures
and reads for the same store and revision. Use narrow lookups
(`cms.content.search`, `cms.entries.outline`). Follow pages in the pinned
store where needed. Partial reads cannot prove absence.

1. **Confirm the entry or section.** Filter `cms.entries.list` by slug or
   title within the collection. For a URL use `cms.storefront.resolveUrl`
   if available, or verify the last path segment as a slug. An empty text
   search for "header" says nothing about the shared header. Check the
   section in `sections`. For an unresolved visual target only, use the
   single source lookup in `visual-changes.md`, then confirm in the CMS.
2. **Read the outline.**
   - Call `cms.entries.outline` with `entryId` or collection and slug.
     Match on id, type, label, `htmlId` and `sectionId`.
   - When the tree is over budget, the result has `truncated: true` and the
     nodes that were cut carry `childCount` instead of `children`. Call the
     outline again with `rootBlockId` set to the node you need to open, and
     repeat until the block is in view.
   - Read a whole entry with `cms.entries.get` only for missing information.
     If cut, say what is missing. Never reconstruct the omitted data.
3. **Match.**
   - Block id or `htmlId`: exact match in the tree.
   - Text or heading: compare to `label`. If the tree has no match,
     `cms.content.search` across entries and
     sections. Each hit carries `htmlId`, `isSection` and, for a section,
     `sectionUsageCount`.
   - Block type: all blocks of that type on the entry.
4. **Resolve ambiguity.** If more than one block matches, list the
   candidates (type, label, position, `htmlId`) and ask which one. Never
   pick one and write.
5. **Read each implicated existing block** still missing from the evidence
   with `cms.blocks.get`, which returns its type fields and values. Missing saved values do not rule out a field.
   If unavailable, flag the missing evidence and defer control or CSS advice.
6. **Check for a shared section.** A block with a `sectionId` sits in a
   section that other pages place. Use the returned usage, take the count
   from the search hit's `sectionUsageCount`, or run `cms.entries.usage`
   on that section. Tell the user the count, and ask "everywhere or only this page" before
   writing (`references/style-mapping.md`, "Shared sections").
