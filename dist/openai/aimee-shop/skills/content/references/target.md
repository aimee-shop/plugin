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

Use context first. Ask one material question only if ambiguity remains.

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

## Find a supported control

Start with the exact placement, state, ID, type and slot path. Inspect
applicable fields and allowed values, including unset options. For each verified fit,
stop discovery even if unrelated catalog pages remain. Name the owner,
setting and effect. Check shared impact. Distinguish initial state
from later interactions. Leave every already correct value untouched.
For advice identify the placement, shared effects and the smallest
setting change. Describe the interaction that would verify it. A matched
deployment supports an option. Only an observation confirms the result.
For each unresolved part follow
the controlling parent, legal children (even empty slots), sibling actions
and referenced menus, sections or data sources.
If the current layout falls short, check legal built-in compositions and
reusable content, then registered custom types. A hidden match needs
approval to expose it. Never duplicate it. Require the complete scoped
catalog before claiming no fit. Distinguish denied access from a truncated
read and both from a verified restriction. For deployment gaps see
`ownership.md`.

For a verified field or pure same-list reorder skip catalog paging.
Additions and structural moves require the complete catalog (`cms-reads.md`).
Reuse verified schemas, capabilities and complete catalog data only
in this task while scope and revisions match. Refresh on conflict, gaps or scope or revision changes.
Confirm fresh draft and target revisions before writing even if the catalog
is unchanged. Never test support with a write.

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
   on that section. Tell the user the count. If scope is unclear ask
   "everywhere or only this page" before writing (`references/style-mapping.md`, "Shared sections").

## Pre-write checks

Before any write, confirm each applicable item from evidence you already
have. Fetch only what is missing. Preserve unrelated draft work and IDs.

1. **Scope.** The pinned store and the entry, section, template or menu
   the user confirmed.
2. **Full ids.** A short or truncated id (a prefix, or an id cut in a
   summary) is not a write target. Resolve the full id from the outline,
   a search hit or `cms.blocks.get` and check it matches one block.
3. **Method and store support.** The method is in `list_sdk_methods` and
   its input schema came from `get_sdk_method`. If the schema is missing,
   fetch it once. Each field you send is in the selected store's
   definition for that block type. Never send a write to find out whether
   a field or method works.
4. **Child slots and contexts.** For a pure sibling reorder verify the list
   per `composition.md`. For structural edits follow `composition.md`.
   Check active limits, parent, row, slot and revisions before you send
   anything. A reusable section starts a new count. A `module`
   cannot go inside a section.
5. **Shared impact.** Before approval, name the smallest shared source,
   material impact, CMS placements and known code consumers from discovery.
   Without project evidence say code consumers are unknown. A rename needs
   one line, for example "Account menu link changes in the CMS footer and
   custom header reading account." CMS usage can miss that header. For a
   section check `cms.entries.usage`, its count, assignments and whether
   the user chose "everywhere" or "only this page". Apply `ownership.md`
   even for zero usage. Check affected templates for a wider change.
   Target a menu by handle, section entry, page or article entry, collection,
   product template, Branding token, stylesheet rule or individual block.
   A block cannot be referenced across entries. A section cannot reference
   another section. Check alternatives before reporting a gap.
6. **Page rules.** Cart and checkout pages refuse block CSS and the store
   stylesheet. Product, cart and checkout pages have no preview.

For a composition, write down the parent, its ordered children, the slot
for each and any section references, and match each to the scoped
definitions. After writing, read back the saved draft tree and check links,
order and visibility at mobile and desktop widths.

Partial evidence proves neither support nor absence for an unread field. Say what is
unverified and do not write on a guess. On a request with several parts,
make the approved supported edits, then report each part you could not do
and why.
