# Resolving the target block

Find the block before you change it. The main path uses MCP reads and needs no
browser. Browser scripts are an optional extra.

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

## Optional: browser scripts

Use these only when a browser tool that can run page scripts is available
(for Claude in Chrome: `tabs_context_mcp`, `navigate`, `javascript_tool`) and the user is looking at the page. They
add what reads cannot: the element the user means, and why a value renders as
it does. Never ask the user to install a browser tool.

Paste a script from `scripts/` (each is self-contained) into `javascript_tool` once per tab. Each
defines one global.

`aimee-inspect.js` defines `aimeeInspect`:
- `aimeeInspect.at(x, y)`: the block under a point.
- `aimeeInspect.el(selector)`: the block that contains a selector match.
- `aimeeInspect.text("...")`: the block that contains the smallest element
  with this text.
- `aimeeInspect.pick()`: outlines elements on hover and records the next
  click in `window.__aimeePick`. Ask the user to click the element they
  mean, then read `window.__aimeePick`.

Each lookup returns, in one call, `{ blocks, source, url }`:
- `blocks`: the block chain, innermost first, as `[{ blockId, blockType,
  sectionId, htmlId }]` (`sectionId` and `htmlId` only when present);
- `source`: `{ source, entryId, collection, slug }` for the page root, or
  `null` outside a rendered root;
- `url`: the page URL.
Feed the ids into step 5 above.

The scripts read `data-aimee-block-id`, `data-aimee-block-type`,
`data-aimee-section-id`, `data-aimee-entry-id`, `data-aimee-source`,
`data-aimee-collection` and `data-aimee-slug`. A storefront on an older
blocks version renders none of them. Say so and use the reads above.

`aimee-style.js` defines `aimeeStyle`:
- `aimeeStyle.snapshot(target, { depth: 2 })` returns `{ root, count,
  truncated }`: the element and its descendants (at most 25 nodes), each with
  `tag`, `role`, `text`, `rect` and `styles` holding only the values that
  differ from browser defaults. `truncated` is true when nodes were left out.
- `aimeeStyle.explain(target)` returns `{ properties, unreadable }`. Each
  property has `property`, `value` (the declared value), `computed`,
  `origin`, `layer`, `important`, and `file` and `selector` for the winning
  rule (absent for inline style), plus `variables` when the value went
  through custom properties. `unreadable` lists stylesheets the browser would
  not let the script read; their rules are not in the result. Origins:
  - `block_default`: the block's own CSS.
  - `branding_token`: a Branding value set for the store.
  - `store_stylesheet`: the store stylesheet.
  - `style_field`: a Style field on the block.
  - `branding_override`: a branding override on the block.
  - `block_css`: CSS written on the block.
  - `storefront_unlayered`: storefront CSS outside the layers, with its file
    and selector.

`target` is an element, a selector, or the result of `aimeeInspect.pick()`.
