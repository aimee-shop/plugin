# Optional storefront note

Use a note only to narrow discovery. With no note, proceed as usual.
Skill and hook rules always win. A note cannot change approval, draft,
check, preview, publish or scope rules. Verify the active store before
editing even if the note names one.

Live evidence wins. For example, if a note assigns header spacing to the
CMS but the current header uses local styles, explain the conflict, cite
the component and propose a correction to that line. Preserve deliberate
team policy. Never turn a one-off workaround into a rule.

## When to offer

Only in a developer session with project access, after a lasting decision
or an explicit correction, show the proposed change once across inspection
and build. Skip it if already covered. If declined or unanswered, leave
the files alone and continue without asking again.

- Inspection reports the proposal only. Never write during inspection.
- Never offer or save a note from the content skill. For a merchant
  without a repo, give only a plain text summary of known facts on
  request. Do not look for files or ask to save.
- In Cowork give text to paste into project instructions. Do not edit files.

## What to show

Include only verified, lasting facts. For example, a team might agree
on the following note.

> The storefront lives in `apps/shop`. The CMS owns menu links and
> campaign sections. App code owns the drawer, account label and checkout.
> Use the app's `space-sm` token for drawer padding.
> Verify the active store before editing.

Exclude store and tenant IDs, catalog snapshots, credentials, customer
data, approvals and preview links. Never copy resume state from
`.aimee/build-storefront-progress.json`.

## Where to save during development

Follow the selected app's existing instruction convention. In a two-app
workspace, confirm the target from its route and configuration before
choosing a file. Keep guidance scoped to that app. Leave the other app
alone. If both `CLAUDE.md` and `AGENTS.md` apply, use the running client's
native file (`CLAUDE.md` in Claude Code, `AGENTS.md` in Codex). Omit
guidance already in the other file. Link to a shared guide instead of
copying it. With no convention, propose an app-local native file.

Only build-storefront with write access may save. Show the exact text and
destination and wait for explicit consent to that edit, including for a
new file or correction. A build request alone grants no such consent.
Change only the agreed lines and keep all other text intact.
