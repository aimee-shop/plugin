# Edit one part of a layout

Keep a wording change on its block. Compose standard blocks when the merchant
needs independent parts they can move, replace or remove. Keep a dropdown's
keyboard behavior, focus and state together on its parent.

Favor shallow, meaningful compositions. Nest only when a child area adds
real structure. Prefer sections and existing compound blocks to wrappers.

## Reorder existing siblings only

For a pure reorder skip catalog pagination and structural discovery.
Confirm the pinned scope, current draft owner, same parent and exact
list (root or matched slot and row below). Read the complete affected
list including hidden siblings. Verify the method and current catalog,
draft and applicable slot revisions independently. Stop for missing or
stale evidence. Send only a permutation of the current full IDs via
`cms.entries.reorderBlocks` with the required revisions. Read back and
check only order changed. On conflict resolve that list and revisions
again. Never reorder across slots or parents.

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

For structural changes read the full draft and `cms.blocks.get` with
`query.version` set to `draft`. Verify the entry and full parent `block.id`. Match exactly one
`slots[].path` to the intended field and row, including empty lists.
Use its zero-based `slotIndex`. Never count visible children. Omitting the
index can select slot zero. Send zero only for a confirmed match. Stop
on missing, duplicate or conflicting mappings or missing revisions.

For example, in a two-column layout the first column may be empty.
Confirm the second column by its content and siblings, then match
`content.columns[1].blocks`. Use the returned index even if it differs
from the row number. If identical rows leave the choice unclear, ask.

Distinguish navigation submenus and mobile drawers from an account
dropdown. Verify the assigned header, display mode and current definition.
Match the audience and device before tracing the exact trigger or panel.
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

## Account controls

Check the live definition and deployed renderer independently
(`ownership.md`). Explain available CMS choices even if rendering is
unverified. Never save a change to discover support.
Resolve the trigger, opening behavior and panel contents independently.
For each, name the exact supported choice or explain the local restriction
and ask before using an alternative. A guest renderer cannot verify the
signed-in child, its parent or the host's customer data. Leave authentication
and other devices alone. Continue approved menu edits independently.
For mixed requests explain the menu draft first. Check which devices
use the dropdown before inferring any effect on a separate drawer.

When asked what works without code, lead with the answer. Limit
conclusions to this store and renderer. For each request state the
restriction, the supported alternative and what would be different.
Ask for approval for each alternative, including unchanged behavior.
Stop at the options. Skip code, upgrades and feedback. Avoid a write
plan until the merchant chooses. Reuse verified evidence.

1. Verify `content.display` is `dropdown`. Resolve `signedInTrigger`
   and its `account_identity` separately from the dropdown. Keep the
   child ID and existing `content.label` fallback.
   For a button labeled Account in label mode, change `content.mode` from `label`
   to `identity` for first name, then email, then Account. Where exposed,
   keep `emailFirst` and `showBoth` false for that order. Use `email` for
   email then Account, or `name` for first name then Account. For bare
   email clear any prefix through the supported method. Never save a
   customer address. Verify name present, missing name and guest states
   where relevant. Check the host supplies the needed data. For mouse
   preview turn on `account_menu.content.openOnHover` on the dropdown
   (off by default). Pause over the button, move into the panel and
   click the button to keep the preview open. Check that another click
   or Escape closes it. Test touch, keyboard, focus and sign-out. Keep
   the separate `nav_menu` mobile drawer unchanged.
   An older definition with only label, name and identity and no hover
   control supports the name-first fallback but cannot guarantee email
   only or hover. A shopper with a first name would see it even when
   an email is present. Explain that limit for this store. Offer the supported
   fallback and click behavior for approval. Never silently substitute
   another value or fake disclosure with CSS.
2. For a guest panel containing only a support link, verify Text is
   permitted in the header and `content.signedOutPanel` and that visible
   copy and the guest trigger are both visible for the target country
   and device. Use one `text` child with sanitized
   `content.html` such as `<p><a href="/help">Get <strong>help</strong></a></p>`
   after confirming the route. Check the link survives and works. An
   empty paragraph or spacer alone cannot open it. Never nest a link in
   the trigger because it is already a button. If Text is excluded, offer
   a supported menu reference for a plain link with separate approval.
   Keep identity out of visitor content. For a fixed signed-in
   `account_label` trigger with identity in the signed-in panel, verify
   both slots and the one-identity limit. Check the effect on the panel
   and a legal move or replacement method that keeps the trigger populated
   at every save. Never duplicate the identity or use sibling reorder.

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

## Build from editable parts

Use supplied project guidance only where it agrees with current store
and renderer evidence. Without it, use scoped reads, active Branding and
a comparable approved section. No project files or extra agent are needed.

- Landing section from a screenshot. Match the existing section's spacing
  tokens on the `columns` wrapper (outer padding in `settings.style`,
  gutter in `content.gap`). Put Heading and Text in the first column
  and Image in the second. Match the brand type scale on the individual
  text blocks using their supported font settings. Set `content.stackBelow`
  to the verified breakpoint and `content.mobileOrder` to `normal` for
  copy before image. Check wrapping, crop and reading order. Editors can
  still change the headline, body and image independently.
- Product template grid. Confirm the template binding and affected products.
  Keep selection and column count on `product_grid`. Follow
  `content.itemBlocks` to the existing `product_card`, then its
  `content.blocks`. If both parts are inside a supported `product_group`,
  use that group's `content.blocks` instead. For price immediately below
  title, move `product_price` after `product_title` in their shared list.
  Keep links and purchase actions outside the group. Preserve image,
  rating, link and action IDs and check the same order when cards stack.
  Style the title on its own block. Editors retain control of each part
  across cards while the store supplies prices and handles purchases.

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
