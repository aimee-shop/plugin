---
name: custom-block
description: >
  Add an editor-placeable widget to an Aimee storefront. Check the store's
  block catalog first; define, render and upload a custom block only when
  the existing blocks cannot provide the requested behavior.
---

# Add a custom block

## 1. Check the store's catalog first

Confirm the store with `whoami` and `set_scope` as in the `setup` skill
(`/aimee:setup`). Look up `cms.blocks.catalog` with `get_sdk_method` and
call it with `sdk_read`. Check both built-in and registered custom blocks:
compare their fields with what editors need to change, including what a
combination of blocks can do. If SDK reads are unavailable, have the user
check Content > Blocks in admin before proceeding.

If an existing block fits, stop here. Name the type, explain why it fits,
and use the `content` skill (`/aimee:content`) for placement. If it is
hidden, point that out instead of creating a duplicate. Only continue if
you can name the behavior the catalog cannot supply.

## 2. Keep the definition and component together in the storefront repo

Follow the storefront's component layout. For example, keep the definition
for `custom:countdown` and its React component under `blocks/countdown/`.
Use `defineCustomBlock` from the storefront's version of the Aimee blocks
package. Give the type a stable name starting with `custom:`. Define only
what editors set; the component implements the behavior. For a countdown,
the editor supplies the end time and the component counts down to it.

The definition has a type, label, description and fields. Use merchant
field kinds: `short_text`, `long_text`, `rich_text`, `number`, `boolean`,
`date`, `datetime`, `url`, `select`, `asset_reference`, `content_reference`,
`product_reference` and `repeater`. For example, a countdown field can be
`{"key":"endsAt","label":"Ends at","type":"datetime","required":true}`.

Pass the storefront component to `BlockRenderer` keyed by the exact type
name from the definition. Without a matching component the block renders
nothing. Deploy the storefront component before uploading the definition.

## 3. Upload definitions, not code

Once the storefront deploy is live, use one upload path for the same store:

- MCP: inspect `cms.blocks.publish` with `get_sdk_method`. Show the user
  the target store, the definitions to add or change, and the effect on
  existing uses of a changed type. Wait for the user's confirmation, then
  call `cms.blocks.publish` via `sdk_write` with `{ definitions: [...] }`.
  This publishes on the first call; do not use it for a preview.
- Admin (also when SDK writes are unavailable): open Content > Blocks,
  choose Upload definitions, select the JSON file containing the
  `definitions` array, review the changes and confirm the upload.

Upload only the schema, never the component source or scripts. Check the
returned types and versions or verify them in Content > Blocks. If the
upload is refused, report the definition errors; do not place the block.

## 4. Place the registered type

In the builder, pick the new block, fill in its fields and preview it. Use
a reusable section for content shared across pages or products, a product
template for a product page layout, or a page for one page. Follow the
`content` skill (`/aimee:content`) for usage checks, drafts and approval:
uploading a definition is not approval to change live content.
