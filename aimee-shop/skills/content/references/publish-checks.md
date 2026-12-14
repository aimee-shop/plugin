# Checks before every publish

Before anything that makes an entry live (`cms.entries.publish`,
`publishDraft`, `approve`, a bulk publish-draft, or `revertToVersion` on a
published entry), save the draft and read `cms.entries.check` with
`sdk_read` for each entry (`query.version: "draft"`). It returns `issues`,
each with `rule`, `severity`, `path` (the block path or entry field) and
`message`. The platform owns the rules: act on the result, do not check the
rules yourself.

- Errors block publish. Fix each one in the draft, then read the check
  again. Show what you wrote in the approval for the change.
  - `img-alt`: write alt text from what the image shows and what the page
    says around it (the block's text, the entry title, the product name).
    A short phrase; no "image of" and no file names. When you cannot tell
    what the image is for, ask the user. Set the image's decorative flag
    only for pure ornament (a divider, a texture, a pattern that carries no
    information), never to clear the error.
  - `name-empty`: put back a name that says what the control does, such as
    "Open menu" or "Search".
  - `form-label`: write the label the field asks for.
- Warnings do not block publish. Before the publish confirmation, tell the
  user each one in plain words: what is wrong, which block or field (not the
  raw path), and the fix you suggest. For example: two main headings on the
  page, a heading that jumps from level 2 to level 4, a link that only says
  "read more", an SEO title or description that is too short or too long,
  no share image, text too light on its background. Fix a warning only when
  the user agrees; they decide whether to publish with it.
- A refused publish (400 `CONTENT_CHECKS_FAILED`) lists each error's block
  path and rule. Fix those and read the check again before you publish
  again. Never resend a refused publish unchanged.
- A publish that succeeds can return `checks.warnings`. Tell the user any
  you have not already reported.
- On a published entry, `addBlock` and `updateBlock` save a draft. Check it
  with `query.version: "draft"` and get approval before publishing.
- An entry-level `update` can change live content immediately. After a live
  change, check with `query.version: "live"` and report what it finds.
- If `cms.entries.check` is not in `list_sdk_methods`, say so, publish with
  the confirmation, and report any refusal or warnings from the publish.

On Claude Code a local hook blocks a publish call when an entry has no
`cms.entries.check` read since the last edit. That block is a missing step,
not a user denial. Finish the edits, read the check for each entry, report
it, get the user's yes, then publish once. Do not resend the same blocked
call. If `cms.entries.check` is not in `list_sdk_methods`, the hook lets the
publish through: say that the check is unavailable.

## Ask for approval of the exact scope

Publishing a draft makes everything in it live. Before asking:

- Re-read each entry's draft (outline or draft hash) and list every change
  it holds, including changes not made in this task. Name unrelated changes
  and ask whether to include them. Never drop or publish them silently.
- For a reusable section, list every placement that goes live and say
  which ones (product, cart, checkout) could not be previewed.
- Give what was verified (widths, states, draft or live), what still
  differs or is unverified, and the exact entries and changes that would go
  live. For example: "The draft has the button and two recommendations. I
  could not verify a filled cart on mobile. Publishing would also include a
  pending heading change."
- Wait for a yes in a later turn. If the draft changed after the check or
  the yes, check it again and ask again with the new scope.
- A denied or refused call ends the attempt. Do not retry it, use another
  tool or method for the same result, or narrow or widen the scope without
  asking.

If the site still shows the old content, check that the entry is published,
that no country or device limit hides it, and that the storefront cache is
cleared (`stores.configuration.clearStorefrontCache`).

For compositions see `composition.md`. Get separate publish approval for
the exact checked sources and describe affected placements. Draft edit
approval alone never authorizes publication. Verify the published uses
and unchanged local content after publication.
