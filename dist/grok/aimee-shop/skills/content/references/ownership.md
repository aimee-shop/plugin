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
  confirmed menu edit after approval. Report frontend use, identity and
  spacing as unverified where evidence is missing. Never scan source.
