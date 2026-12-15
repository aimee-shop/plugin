# Who controls this region?

Use scoped store evidence and any supplied discovery findings. For each
region identify the source of content, layout, style and behavior. Code
and another CMS are valid owners. Leave those regions in place unless
migration is requested. Never send a merchant to code for CMS-owned copy.
Report missing evidence as unknown and continue with the verified part.

Prefer CMS composition for editor-managed layouts, structured content
with a custom view for fixed designs, and app code for stateful flows.
Ask who edits the result only if it changes the choice. Check native Style
and content fields for a block, or trace the shared rule or token. Require
evidence for a renderer upgrade in this integration.

## What the evidence supports

Lead with what can proceed independently, what depends on another
change and which results remain unverified. If a merchant identifies
a named source and consumer, use that stated relationship. Distinguish
it from an observed rendering. Leave code consumers untouched. A missing
preview or unknown renderer elsewhere does not block an approved draft
on a confirmed source.

- **CMS.** Match the assigned source, placement and live controls per
  `target.md`. Explain the exact field choices even if deployment is unknown.
  Ordinary copy or link edits to a confirmed source need no renderer proof.
- **Deployment.** Verify the renderer for each owner and its required host
  inputs from a matched deployment, supplied discovery or observed behavior.
  Never guess a binding. Distinguish a known mismatch from an unknown one.
  State exactly which implementation, input or state needs checking.
  Do not recommend code or an upgrade on missing evidence.
- **Observation.** Report only behavior actually seen in the requested
  state, viewport and environment. A guest page cannot verify signed-in
  output. Use an authorized preview when available. Continue independent
  approved edits. Hold dependent changes that would leave a broken result.

In an existing capture use optional `owner.renderer` or read
`data-aimee-renderer` on the same element as the matched block ID and type.
Report a valid `blocks@<version>` (including prerelease) for that block alone.
Never inherit a parent's marker. Check each child separately. Missing or
malformed means unknown. Compare the exact release with its generated
options and slots. A match supports implementation of a listed control,
never host data, permission or a visible result. With different versions
seek release-specific evidence. Version order, the plugin pin, CMS format
and catalog revision cannot identify deployed behavior.

## Header binding

Treat any edit to an assigned header, footer or other site-wide section as
site-wide regardless of usage counts. Verify frontend consumption separately
with discovery or rendered evidence that ties the region to its source.
Matching labels alone prove nothing. State which parts it uses, or say
consumption is unverified. Check only the sources needed for the request.

For a signed-in menu link, first name with email fallback and tighter spacing:

- CMS header: read the assigned section, referenced menu and relevant
  block definitions. Propose the link in navigation and spacing in Style
  where supported. Verify identity display and fallback in both the catalog
  and deployed renderer. Keep personal values in the session.
- Custom header reading menu `account`: read that menu by handle. Propose
  only the link there. Leave identity and spacing to the host component
  and its styles. Skip section edits.
- External CMS header: when discovery ties links to that CMS and behavior
  and spacing to the app, point to those owners. Skip Aimee reads and writes.
- Store only: verify the requested menu and assignment. Proceed with the
  confirmed menu edit after approval. Explain confirmed fields. Report
  frontend use, identity and spacing as unverified where evidence is
  missing. Never scan source.
