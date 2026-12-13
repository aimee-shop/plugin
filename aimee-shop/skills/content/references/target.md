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

## Resolve with reads

Methods marked "after the MCP update" are not on every deployment yet. Check
`list_sdk_methods` first. If one is missing, say so and use the fallback.

1. **Find the entry.**
   - Slug or title: `cms.entries.list` for the collection.
   - Storefront URL: `cms.storefront.resolveUrl` (after the MCP update).
     Until then, take the last path segment as a slug and check it with
     `cms.entries.list`.
2. **Read the block tree, not the entry.**
   - `cms.entries.outline` (after the MCP update) returns a tree:
     `blocks: [{ id, type, label, htmlId, sectionId, styled, hasCss,
     children }]`. Empty values are omitted. It takes an optional
     `rootBlockId` and `depth`.
   - When the tree is over budget, the result has `truncated: true` and the
     nodes that were cut carry `childCount` instead of `children`. Call the
     outline again with `rootBlockId` set to the node you need to open, and
     repeat until the block is in view.
   - Fallback: `cms.entries.get`. On a large entry the result can be cut at
     25,000 characters. Say so instead of guessing at what was cut.
3. **Match.**
   - Block id or `htmlId`: exact match in the tree.
   - Text or heading: compare to `label`. If the tree has no match,
     `cms.content.search` (after the MCP update) across entries and
     sections. Each hit carries `htmlId`, `isSection` and, for a section,
     `sectionUsageCount`.
   - Block type: all blocks of that type on the entry.
4. **Resolve ambiguity.** If more than one block matches, list the
   candidates (type, label, position, `htmlId`) and ask which one. Never
   pick one and write.
5. **Read the one block.** `cms.blocks.get` (after the MCP update), or the
   block from `cms.entries.get`.
6. **Check for a shared section.** A block with a `sectionId` sits in a
   section that other pages place. Take the count from the search hit's
   `sectionUsageCount`, or run `cms.entries.usage` on that section, tell the
   user the count, and ask "everywhere or only this page" before
   writing (`references/style-mapping.md`, "Shared sections").
