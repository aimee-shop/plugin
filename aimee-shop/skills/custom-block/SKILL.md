---
name: custom-block
description: >
  Define, render and upload a new editor-placeable widget for an Aimee
  storefront after confirming a gap. Route questions about existing
  blocks and whether a new block is needed to the content skill first.
---

# Add a custom block

## 1. Establish what is missing

Start with the `content` skill (`/aimee:content`). Check the placement,
shared use and relevant controls, including unset fields on the parent.
If a verified field covers the request, stop searching. Leave unrelated
catalog pages unread. Explain the control and how to test it. Missing
deployment evidence calls for verification of that renderer.

Before concluding a new type is necessary, require the complete catalog.
Reuse it within this task for the same pinned store and revision.
Otherwise confirm scope with `whoami` and `set_scope` per the `setup` skill
(`/aimee:setup`). Look up `cms.blocks.catalog` with `get_sdk_method` and
call it with `sdk_read`. Follow each returned `catalog_cursor` as a
top-level `sdk_read` input on the same store until there is no next cursor.
Concatenate the decoded `fragment` strings for each split record in order,
then parse the combined JSON. If the SDK read fails, is incomplete, or is
unavailable, use the full Content > Blocks catalog in admin, beyond the
picker. If neither gives you a complete catalog, say what you could not
verify and stop. Do not treat a partial or unavailable catalog as empty.

A button that adds a product to the cart is built in: the `cta` block with
`action: add_to_cart`. Do not make a custom block for it; use the `content`
skill (`/aimee:content`).

Prefer a fitting built-in or clean composition, then a registered custom
type with a deployed renderer. Compose first: break the request into
visible pieces, layout, mobile order, actions, dynamic data and reuse
scope. If a near-fit block lacks a control, check its siblings, its allowed
child slots and a shared parent. For example, a hero that takes one button
becomes a `columns` block with an `image` in one column and a `heading`, a
`text` and two `cta` blocks in the other, with `mobileOrder` setting which
column stacks first. Content shared by several pages is one reusable
section placed with `module` blocks, never a custom block per page. Never
flatten a region into custom markup, HTML or CSS. Check authorable fields,
behavior and CMS placement, using the
[Content Blocks reference](https://docs.aimee.shop/docs/sdk/content/blocks)
and the storefront's installed version. If an existing block fits, stop
here: name the type and destination and use the `content` skill
(`/aimee:content`) for placement. A hidden match is not selectable; discuss
visibility (step 4), not a duplicate. If the matching custom type has no
deployed renderer, ask a developer to map and deploy that exact type.

Only continue for a new editor-placeable component. Name the best
composition you checked and the exact behavior or data shape the catalog
cannot supply. An incomplete catalog or definition read leaves support
unverified: say so instead of building. For checkout or other code-owned
behavior, use the `content` skill (`/aimee:content`) to route the request
instead.

If the request needs something the platform cannot do for any store, such as
unsupported publishing, and a custom block cannot supply it, call `submit_feedback`
with `kind` `missing_capability`, once for that gap, only after you have checked
the decision-tree steps and written down why each did not fit. Send `wanted` in the merchant's words with no name or
email, `triedSteps` (up to 5 `{ step, tried, whyNotFit }` entries for the
decision-tree steps you checked) and `blockTypes` and `fields` when they
apply. Tell the merchant: "I logged this as a platform gap (id ...) so Aimee
can look at it." If the tool is missing or fails, say it was not logged, still
explain the gap, and do not retry.

If you lack access to the storefront repo or a developer who can deploy,
hand off the proposed type, fields, behavior and placement to the storefront
developer. Do not upload a definition or place an instance; offer an
existing CMS option only if it meets the merchant's needs.

## 2. Keep the definition and component together in the storefront repo

Follow the storefront's component layout. For example, keep the definition
for `custom:countdown` and its React component under `blocks/countdown/`.
Follow the runnable
[countdown example](https://docs.aimee.shop/docs/guides/custom-blocks) for the
definition, component, renderer map and upload JSON. Check that the
storefront's version supports `defineCustomBlock` from
`@aimee.shop/blocks/definitions`. Give the type a stable name starting with
`custom:` and a nonempty suffix. A namespaced type is not the legacy
bare `custom` block. Define only what editors set in `block.content`;
display settings are separate and the component implements the behavior.

The definition has a type, label, description and fields. Use merchant
field kinds: `short_text`, `long_text`, `rich_text`, `number`, `boolean`,
`date`, `datetime`, `url`, `select`, `asset_reference`, `content_reference`,
`product_reference` and `repeater`. For example, a countdown field can be
`{"key":"endsAt","label":"Ends at","type":"datetime","required":true}`.

Use the server-side `BlockRenderer.components` map keyed by the exact type
from the definition, for example `components={{ ...components, [countdownDefinition.type]: Countdown }}`.
Preserve existing renderer props and mappings. Without a matching component
the block renders nothing. Deploy the storefront component and mapping
before uploading the definition.

If the guide is unavailable, this minimal countdown works in a React
storefront with custom block support. Put the definition beside the client
component, then import both at the server-side renderer:

```ts
import { defineCustomBlock } from '@aimee.shop/blocks/definitions';

export const countdownDefinition = defineCustomBlock({
  type: 'custom:countdown',
  label: 'Countdown',
  description: 'Counts down to an editor-set end time.',
  fields: [{ key: 'endsAt', label: 'Ends at', type: 'datetime', required: true }],
});
```

```tsx
'use client';

import { useEffect, useState } from 'react';
import type { BlockComponentProps } from '@aimee.shop/blocks';

export function Countdown({ content }: BlockComponentProps) {
  const end = typeof content.endsAt === 'string' ? Date.parse(content.endsAt) : NaN;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!Number.isFinite(end) || now === null) return null;
  const seconds = Math.ceil((end - now) / 1000);
  return <p>{seconds > 0 ? `Ends in ${seconds} seconds` : 'Ended'}</p>;
}
```

Map the component using the exact key above. For upload, serialize
`{ definitions: [countdownDefinition] }` to JSON, not component code.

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

## 4. Change picker visibility only if needed

Hidden custom types are not selectable for new placements. Hiding a
registered custom type does not remove or stop rendering existing
instances or create a schema version. Explain the store, type and effect
and get explicit approval before changing visibility.

- MCP: look up `cms.blocks.setHidden` with `get_sdk_method`, then call
  `sdk_write` with `{ type, hidden }` for the same store. Use `hidden: false`
  to show it, or `hidden: true` to hide it. The write is immediate.
- Admin: use Show in picker or Hide from picker in Content > Blocks.

Read back the catalog or check the admin status. Do not reupload a schema
just to change visibility.

## 5. Place the registered type

Follow the `content` skill (`/aimee:content`) for usage checks and separate
approval for placement and publishing. Approval to register a schema or
change picker visibility is not approval to add an instance or change live
content. After placement is approved, pick the block in the builder and
fill in its fields: use a reusable section for shared content, a product
template for a product page layout, or a page for a one-off. Preview the
authored content and verify it renders on the storefront; a registry
receipt does not prove rendering works.
