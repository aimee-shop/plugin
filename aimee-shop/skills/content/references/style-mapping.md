# Style ladder

The detail for steps 2 and 3 of the decision tree in `SKILL.md`. Take the
first step that fits. Steps 1 and 5 below are tree step 2 (site-wide) and
steps 2 to 4 are tree step 3 (one block). When a browser tool that can run page scripts is available,
run `aimeeStyle.explain` on the element first (`references/target.md`): the origin
of the current value tells you which step controls it.

Names that exist are in `tokens.md` (Branding variables), `style-fields.md`
(Style panel fields and token sets) and `block-parts.md` (inner classes of
each block). The store's own catalog (`cms.blocks.catalog`) is the truth for
what a given store has.

## Cascade, weakest to strongest

1. Block defaults.
2. Branding tokens.
3. Store stylesheet.
4. Style fields.
5. Block CSS.

Storefront CSS outside these layers beats all of them. Branding overrides on
a block are inline custom properties on that block's wrapper, so they beat any
layer on the wrapper itself.

## Steps

1. **Branding token.** The value is site-wide: a color, a type scale step, a
   button size or look, the corner radius, the page width. Change it in
   `themeSettings`. Use `stores.configuration.patchTheme`.
   Examples: "all buttons larger", "h2 is too small everywhere".
2. **Style field.** The change is on one block and the block has a field for
   it: padding, margin, width, background, text color, font size, border,
   shadow, alignment, and the phone twins under `style.mobile`. Heading
   `size` and hero sizes are fields too. Write only that field with
   `cms.entries.updateBlock`.
3. **Branding override.** One block holds nested headings or buttons whose
   look must differ from the store. Set the Branding variable on that block
   under `settings.style.overrides`, for example a `--aimee-cta-primary-*`
   size or color.
4. **Block CSS** (after the MCP update). Read the block's Style and content
   fields first, sizes included (`style-fields.md`, `block-parts.md`).
   Fields and tokens cannot express it:
   letter spacing, text transform, a hover effect, an inner part. Write rules
   against the block root with `&`, for example
   `& { letter-spacing: .02em }`. Limits: 4,000 characters per block. Every
   selector starts at `&`. No fixed positioning. Not on payment blocks.
   When you move a property into block CSS, clear the Style field that set
   it, because block CSS wins.
5. **Store stylesheet.** A site-wide rule that is not a token: a rule for a
   class used across many blocks, or rules brought in from another theme
   (`references/theme-import.md`). Read the draft with
   `stores.stylesheet.get`, write the whole new source with
   `stores.stylesheet.saveDraft`, preview, then `stores.stylesheet.publish`
   (a confirmation). It applies to every page, so ask first. Compiled size is
   capped at 200 KB and `html`, `body` and `:root` rules may set custom
   properties only. Font loading is Branding (`typography.fontSources`), not
   `@font-face`. A developer project publishes a repo file with
   `aimee-stylesheet publish <file>`.
A change that needs new markup or behavior is a custom block, and routing or
app behavior is storefront code: steps 4 and 5 of the decision tree in
`SKILL.md`. Never write storefront CSS for a brand value.

If a step is marked "after the MCP update" and the method is not in
`list_sdk_methods`, say it is not available yet and offer the closest earlier
step.

## Say which step

State the step you used and why each earlier step did not fit, for example
"Branding has no token for it, the block has no letter spacing field, so
block CSS." Do this before the first write.

## Shared sections

A block inside a section entry changes every page that places the section.
Check `cms.entries.usage` on the section and tell the user the count. Ask
"everywhere or only this page".
- Everywhere: write to the block inside the section.
- Only this page: write block CSS on that page's `module` block (the block
  that places the section), reaching in with a selector such as
  `& .aimee-heading { font-size: 28px }`. A Style field on the section's
  block cannot do this.

## Values that do not change

If the draft preview still shows the old value and a browser tool that can run page
scripts is available, run `aimeeStyle.explain`:
- `storefront_unlayered`: storefront CSS outside the layers wins. Report the
  file and selector. It is a storefront code change.
- `block_css` while you wrote a Style field: block CSS wins. Move the change
  into the block CSS or clear it.
- `branding_override` while you changed the store token: the block overrides
  it. Change the override.
- `store_stylesheet` while you wrote a block default: use a Style field.

## Features that are off

A link or block tied to a store feature (reviews, subscriptions, loyalty,
wishlist) is controlled by the store setting, not by deleting markup. If the
feature is off and the page still shows the link, the link is in storefront
code: say so. Blocks the read marks `inactive` (after the MCP update) are hidden from
shoppers already. Offer to remove them and write
only after approval.

## Header

A header or footer section renders on every page, whatever
`cms.entries.usage` reports. A drawer-layout `nav_menu` shows a menu button
at every width, desktop included.

A store's header is a section made of blocks. Restoring sign in and sign up
is one block write: add an `account_menu` block to the header section, or set
`showSignUp` on the existing one. If the catalog has no `account_menu`, say
the header blocks are not on this store yet.
