# Edit one part of a layout

Keep a wording change on its block. Compose standard blocks when the merchant
needs independent parts they can move, replace or remove. Keep a dropdown's
keyboard behavior, focus and state together on its parent.

Favor shallow, meaningful compositions. Nest only when a child area adds
real structure. Prefer sections and existing compound blocks to wrappers.

## Before a structural edit

1. Match the store, country, language, page context and draft owner to the
   request. Stop on a mismatch or ambiguous owner. A screenshot cannot
   distinguish a local block from a shared source.
2. Verify the read and write schemas. Read `cms.capabilities` for this store.
   Require positive integer `blockCompositionMaxDepth` and
   `blockCompositionMaxNodes`. If either limit is missing, invalid or
   conflicts with other evidence, stop the structural edit and report the
   gap. Never substitute a packaged limit or test support with a write.
3. Read the complete scoped catalog (see `cms-reads.md`). Match each
   `nested_blocks` field, context, page restrictions, required parts,
   `minItems`, `maxItems`, per-tree limits and `allowedTypes`.
   A type with `restrictions.childOnly` needs explicit permission on its
   immediate slot, even inside a permissive container. Never use it at root.
   Use insertion defaults only for new blocks. Preserve explicit empty
   optional lists and existing IDs. Give copies fresh IDs throughout.
4. Count the resulting authored tree, including defaults and every branch
   of a moved, copied or restored subtree. Root depth is 1. Add subtree
   height to destination parent depth. Count each block once after the
   change, excluding the section document, slot names, repeater rows and
   runtime repetitions. Check each referenced section separately. Stay
   within the active depth and node limits and never exceed 200 nodes.
   If the tree is incomplete or would overflow, stop before writing.

## Find the exact list

Read the full draft and `cms.blocks.get` with `query.version` set to
`draft`. Verify the entry and full parent `block.id`. Match exactly one
`slots[].path` to the intended field and row, including empty lists.
Use its zero-based `slotIndex`. Never count visible children. Omitting the
index can select slot zero. Send zero only for a confirmed match. Stop
on missing, duplicate or conflicting mappings or missing revisions.

For example, in a two-column layout the first column may be empty.
Confirm the second column by its content and siblings, then match
`content.columns[1].blocks`. Use the returned index even if it differs
from the row number. If identical rows leave the choice unclear, ask.

For an account dropdown, check the current definition and display mode.
When supported, the four paths in catalog order are:

- `content.signedInTrigger` holds the shopper button, such as `account_identity`.
- `content.signedInPanel` holds account links and optional `account_sign_out`.
- `content.signedOutTrigger` holds the guest button, such as `account_label`.
- `content.signedOutPanel` holds guest links.

Keep required triggers populated. To add a named guest menu, verify its
published handle and country rules with `cms.navigation.list` and
`cms.navigation.getTree`. Add `account_links` with `content.menuHandle`
in the guest panel if allowed. Keep the reference. Edit the menu source
only for approved changes across its uses. Never paste its links into
each placement. To change just one placement, use a separate approved
menu. The host supplies identity and actions.

## Make one approved draft change

For `cms.entries.addBlock`, send the owning `entryId`, child type and
content in `data`, plus `data.parentBlockId` from the parent,
`data.slotIndex` from the matched path and `data.expectedSlotRevision`
from `slotRevision`. Set `options.catalogRevision` to the catalog's
`effectiveRevision`. Require support for all these fields. Update a
single existing child by ID. Use `cms.entries.reorderBlocks` only within
each current sibling list. Never replace a parent to change one child.

On conflict, keep the status, field and code. Refresh the draft, catalog
and limits, identify the owner and row again and resolve fresh IDs, index
and revisions. Never replay a stale request. Ask again if scope changed.
Read back the draft and compare IDs, order, settings, empty lists and
untouched siblings against the original. Stop on unexpected differences.

## Reuse and host boundaries

- On a code-owned page with a CMS header, read just the assigned header
  and its references. If absent, keep the host fallback. Leave routing,
  identity, layout, calculations and commerce actions with the host.
- A collection of articles groups distinct entries. Editing one article
  leaves the others alone. A page and a product template can each mix
  local content with a `module` pointing to the same shared footer.
  Inspect the section draft, nested children and all placements first.
  An approved source publication reaches both. Verify local content and
  the product binding survive. For independent content, agree on a copy
  and repoint only that placement. Future source edits skip the copy.
- Read active Branding and per-block settings before suggesting CSS.
  Preserve nested style scope and the host's markup. A custom client can
  map structured values or use defaults without React, Aimee CSS, the
  blocks package or a page template. A web client can use the published
  stylesheet reference where allowed. Keep shopper choices and preview
  data out of shared published content.
