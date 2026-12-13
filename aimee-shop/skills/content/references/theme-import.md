# Theme import

Use this when the user hands over CSS or SCSS from another theme and wants
the store to look like it ("import this theme", "move our brand CSS into the
CMS"). The importer reads the source and writes nothing. You review the
result with the user, then write tokens and the kept rules.

Never upload a whole theme. A theme written for other markup styles classes
that no block renders. Only the proposed tokens and the kept rules go in.

Check `list_sdk_methods` for `stores.stylesheet.` first. If `import` is
missing, say the import is not available on this deployment and use the
admin Branding page for tokens and its Stylesheet tab for rules.

## 1. Run the import

Call `stores.stylesheet.import` with `sdk_read` (it is a POST that changes
nothing): `{ source, syntax }` where `syntax` is `css` or `scss`. The source
is capped at 512 KB; if the theme is larger, import the files that hold the
brand values (variables, typography, buttons) and not the vendor CSS.

SCSS compiles on the server. `@use` and `@import` of other files are refused,
so send one self-contained file. A 400 `INVALID_STYLESHEET` lists
`errors[].line`: show each line and fix the source with the user. Nothing was
saved.

## 2. Show the report

The result has three lists. Show all of them before you write anything.

- `tokens`: `{ op: 'set', path, value, from }`. Each is a proposed Branding
  value with the source selector it came from. Show the current value next
  to each (`themeSettings` in `stores.configuration.get`), and mark the ones
  that change nothing.
- `kept`: `{ selector, line }`. Rules that apply to element-only or `.aimee-`
  selectors, so they can render on the store.
- `dropped`: `{ selector, line, reason }`. Rules on a non-`aimee-` class or an
  id. No block renders that markup. Say how many were dropped and list the
  selectors the user is likely to care about.

Read `stores.stylesheet.get` and compare pending and live selectors. Check
for existing rules before adding any. Show the scope, unrelated pending edits
and which tokens would go live immediately. Ask for approval before writing.
The user can also ask for a dropped rule to be rewritten onto a declared
part (`block-parts.md`) or onto a Style field; do that as a separate change
after the import is applied.

## 3. Apply the tokens

Call `stores.configuration.patchTheme` with `sdk_write` only after approval
for a live change. Skip the patch for draft-only work.
Send the approved `set` ops with `ifRevision` from the last read
(`themeRevision` in `stores.configuration.get`). At most 50 ops per call:
split longer lists into several calls, re-reading the revision between them.
On a 409, re-read, tell the user what changed and ask again.

Do not use `stores.configuration.update` for this: it replaces the whole
theme.

## 4. Append the kept rules to the draft

1. Read the current draft with `stores.stylesheet.get` (`draft.source`,
   `draft.syntax`). If `draft: null`, start from the live source. Only
   start empty if both are absent. Never save a cut or reconstructed sheet.
   Get the complete source through a supported read or explain the blocker.
2. Merge approved changes into matching rules and append only new rules in
   import order. Do not reorder or drop
   what is already there. Keep the draft's syntax; if the import is SCSS and
   the draft is CSS, tell the user the draft becomes SCSS.
3. Call `stores.stylesheet.saveDraft` with `sdk_write`: `{ source, syntax }`.
   Nothing goes live. Show `warnings` (rules that use an `.aimee-` class that
   is not a declared part) and the compiled size and rule count. A 400 lists
   the lines; fix and save again.

The compiled sheet is capped at 200 KB and is wrapped in
`@layer aimee-store`, so Style fields and block CSS still win over it.
`html`, `body` and `:root` rules may set custom properties only.

## 5. Preview, then publish

Open the draft preview (the entry preview link; the draft stylesheet loads
with the preview token) and compare it with the reference at the phone and
desktop widths. Report remaining differences. Do not save a speculative revision.

Publish only after the user says yes: `stores.stylesheet.publish` is
`sdk_destructive`. Show the summary from the first call (store, live
version, the draft that goes live with size and rule count) and send the
confirmation token only after a yes in a later turn. Pass `ifDraftHash` from the
`saveDraft` result so a draft changed by someone else is refused (409).
Publishing fires the cache webhook; no manual cache clear is needed.

To go back, `stores.stylesheet.revert` with `{ version }` (also
`sdk_destructive`). `stores.stylesheet.listVersions` lists the versions.

## Developer projects

A repo that keeps its CSS in files uses the SDK bin instead of the tools:
`aimee-stylesheet publish <file> [--store <id>] [--scss] [--publish]`. It
saves the file to the same draft and prints the compiled size, rule count and
warnings; `--publish` then publishes it. The storefront never bundles that
file at runtime.

## What stays out

- Rules for checkout, cart and payment pages: no store CSS applies there.
- Font loading: set `typography.fontSources` and `typography.fallback` in
  Branding (`tokens.md`) instead of `@font-face` copied from the theme.
- Anything that needs new markup: `/aimee:custom-block`.
