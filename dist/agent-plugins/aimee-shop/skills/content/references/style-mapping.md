# Style ladder

Before proposing a styling fix, check the target and controlling container's
definition, content and Style fields, Branding overrides
(`settings.style.overrides`) and custom CSS (`settings.css`). Reuse
`inspect_cms` evidence. Fetch only missing evidence with `cms.blocks.get`
for definitions and values, `stores.configuration.get` for Branding and
`stores.stylesheet.get` for pending and live styles. A published stylesheet
hash can indicate a difference. Use rendered evidence for the live rule.
A filtered stylesheet excerpt is never safe to save.

For one block, check native Style and content fields first. An unset value
can still have a supported control. Use local spacing for a one-off.
Distinguish the winning layout rule from the Branding token it consumes.
For a shared fix, edit the shared owner that matches the requested scope.

Check the CSS that positions neighbouring parts, including the element
that anchors absolutely positioned parts. Choose a supported control
and keep those parts aligned at the affected widths.

For an observed difference, trace only the differing property at the
affected widths using the retained capture. Distinguish the CMS location,
the winning declaration and the proposed edit. If a sheet is inaccessible
or a condition uncertain, report the computed value and unknown origin.
Never add a competing rule on a guess.

Check only the relevant heading in `tokens.md`, `style-fields.md` or
`block-parts.md`. Verify support on the selected store.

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
   `themeSettings` with `stores.configuration.patchTheme`. This goes live
   immediately. For draft-only work stop at the proposal.
   Examples: "all buttons larger", "h2 is too small everywhere".
2. **Store stylesheet.** Reuse a matching rule.
   - A rule that already styles the target is edited there only when its
     scope matches the request: a request for the whole site or for every
     block of that kind edits the shared rule. A one-off for one block stays
     on the block.
   - A site-wide rule that is not a token, or rules brought in from another
     theme (`references/theme-import.md`), go here too. Start from the complete pending
     source, or live source if there is no draft. `stores.stylesheet.saveDraft`
     replaces the full source. Preserve unrelated drafts and declarations.
     Never reconstruct or save a cut sheet. Get a complete supported read
     or explain the blocker. Preview and flag any other pending edits that
     `stores.stylesheet.publish` would also release. Confirm in a later turn.
     Compiled size is capped at 200 KB and `html`, `body` and
     `:root` rules may set custom properties only. Font loading is Branding
     (`typography.fontSources`), not `@font-face`. A developer project
     publishes a repo file with `aimee-stylesheet publish <file>`.
3. **Style and content fields.** The change is on one block and the block
   has a field for it: padding, margin, width, background, text color, font
   size, border, shadow, alignment, the phone twins under `style.mobile`,
   heading `size`, hero sizes, a logo's maximum height, `nav_menu`
   `hideChevron`. Write only that field with `cms.entries.updateBlock`.
4. **Branding override.** One block holds nested headings or buttons whose
   look must differ from the store. Set the Branding variable on that block
   under `settings.style.overrides`, for example a `--aimee-cta-primary-*`
   size or color.
5. **Block CSS, last.** Read the block's Style and content fields first,
   sizes included (`style-fields.md`, `block-parts.md`). Use it when fields
   and tokens cannot express it: letter spacing, text transform, a hover
   effect, an inner part. Write rules against the block root with `&`, for
   example `& { letter-spacing: .02em }`. Limits: 4,000 characters per block.
   Every selector starts at `&`. No fixed positioning. Not on payment blocks.
   Use CSS only for the remaining property. Explain why it needs CSS.

Remove only a confirmed in-scope conflict in the approved edit. For example,
if block CSS sets both color and padding and overrides a new color field,
remove just the color declaration. Preserve padding and unrelated rules.

A change that needs new markup or behavior is a custom block, and routing or
app behavior is storefront code: steps 4 and 5 of the decision tree in
`SKILL.md`. Never write storefront CSS for a brand value.

## Say which step

State the step you used and why each earlier step did not fit, for example
"Branding has no token for it, the block has no letter spacing field, so
block CSS." Include this in the single pre-write request.

## Shared sections

A block inside a section entry changes every page that places the section.
Check `cms.entries.usage` on the section and tell the user the count. Ask
"everywhere or only this page".
- Everywhere: write to the block inside the section.
- Only this page: check fields and overrides on the page's `module` block
  first. For a remaining property, scope CSS to that placement, for example
  `& .aimee-heading { font-size: 28px }`. A field on the shared section would
  affect every use.

## Values that do not change

If the preview differs, report the winning layer and a proposed next step.
Check storefront CSS, block CSS, branding overrides and shared selectors.
Do not clear a rule or save another speculative draft.

## Features that are off

A link or block tied to a store feature (reviews, subscriptions, loyalty,
wishlist) is controlled by the store setting, not by deleting markup. If the
feature is off and a link remains, trace its actual source before editing. Blocks the read marks `inactive` (after the MCP update) are hidden from
shoppers already. Offer to remove them and write
only after approval.

Compare pending and live evidence. Preserve unrelated
declarations and drafts. Remove only a confirmed in-scope conflict.
`saveDraft` replaces the complete pending stylesheet. Preserve
unrelated changes. Nothing goes live until a separately approved publish,
which publishes the entire draft. Never save a cut or reconstructed sheet.
Get a complete supported read or explain the blocker.
`stores.configuration.patchTheme` goes live immediately.

## Header

Assigned header and footer sections have site-wide impact whatever
`cms.entries.usage` reports. Frontend use is unverified without discovery
or rendered evidence (see `ownership.md`). A drawer-layout `nav_menu` shows a menu button
at every width, desktop included.

For a verified CMS header, inspect its section blocks. For account links,
check the display mode and active `account_menu` fields (`composition.md`).
Check relevant alternatives per `target.md` before ruling out a fit.
A missing account type alone says nothing about other header blocks.
