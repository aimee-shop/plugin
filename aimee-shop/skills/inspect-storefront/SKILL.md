---
description: >
  Read-only discovery for an Aimee storefront project. Use for "How is
  this storefront wired?", "Which part of this app controls the header
  spacing?" or when storefront development needs evidence from code.
  Trace a region to CMS data or a code file. Route store-side diagnosis,
  Aimee visual comparisons and menu edits to the content skill.
  Skip unrelated website comparisons.
---

# Trace a storefront region

Report only. Never edit files, save a project note, change store data,
call `sdk_write` or `sdk_destructive`, or submit feedback. Keep source
local. Do not run project code. No setup, prior chat, project note,
framework or renderer is required.

## Choose the route

- For a project question such as "Which part controls the header spacing?",
  trace only the requested region. Use store evidence only when needed
  and authorized.
- For store-side diagnosis or Aimee visual comparison, invoke the `content`
  skill (`/aimee:content`) before any store read or page inspection.
  This applies even for read-only work and when both sources are available.
  Keep merchant work out of the project.
- For a menu rename use `content` alone. Read the scoped menu by handle.
  Skip project, browser and block lookups.
- For an unrelated website comparison, use no Aimee skills or tools.

## Trace the project when authorized

Read project files only within an authorized workspace once the user
requests storefront development or inspection. Start there without a
folder selection prompt. The current directory alone grants no access.
Never read `.env` files, secrets or credential files. Never run broad
scans or open unrelated folders. In a monorepo narrow by route and
configuration. Ask which app only if two plausible targets would change
the answer.

Identify the integration first for each region. Look at the app manifest
and the target route or layout. Follow the data loader to the consuming
component, its registry and nearby styles as needed. Distinguish the Aimee
React renderer, a custom renderer of Aimee CMS data, another CMS and
commerce only. An installed dependency alone proves no binding. Trace
the actual value or style to its use. A note may be stale. Prefer direct
evidence and flag conflicts. Keep code-owned regions in code and suggest
migration only on request.

## Optional project note

Live evidence and skill and hook rules take precedence over project
notes. In a developer session with project access, follow
[the note guide](references/project-note.md) for conflicts, lasting
decisions and explicit corrections. Show the proposal once with the
findings. Never save it here, even with consent. Keep the proposal out
of the paragraph passed to the content skill. Without a repo, give
only a text summary on request.

## Use the evidence available

Before **any** store read, invoke the `content` skill (`/aimee:content`)
for reads only. Follow its session scope checks (`whoami`, `set_scope`).
Confirm the store and environment independently of the project. Respect
denials and report missing evidence. Only `content` may make CMS or theme
changes in a separate approved task.

- **Store only.** Read the relevant menu, entry, template, section or
  styles through `content`. For visual work such as header spacing, follow
  its visual guide for rendered evidence using bundled inspection where
  available or the browser workflow. A catalog type can be hidden or
  unsupported by the deployed frontend. Leave code consumers unverified.
  If only the menu is confirmed, recommend the link edit and report
  the signed-in label and spacing as unknown.
- **Project only.** Report the file and binding, such as a menu handle
  passed to a custom header. Make no store calls. Leave live values,
  catalog support and deployment unverified.
- **Both.** Match the scoped source to the route or component that
  consumes it. Distinguish the local branch, pending draft and deployed
  output. A configured header alone cannot prove this app renders it.
- **Neither.** Mark ownership unknown. Explain what would settle it,
  such as a menu handle or a snippet showing the header styles. Suggest
  an editor-managed page for campaign copy or app code for interactive
  logic. Do not scaffold or require a connection.

## Report one short paragraph per region

Give **Owner** (CMS source by menu handle, entry, section, template,
Branding or stylesheet, a code file, or unknown), **Evidence** (the
specific read or file and how it binds the value) and **Unverified**
(what remains to check). Name the smallest suitable change if requested.
Pass that paragraph to `content` for store work. Never send project
source to the store.

For "Add My Orders to the signed-in menu, show first name with an email
fallback and tighten the spacing", the recommendation depends on the header.

- **CMS header.** Trace the signed-in area to its navigation menu and
  owning Style field. Recommend adding the link in navigation. Verify
  both catalog and deployed support before suggesting an identity child
  with email fallback. Keep identity in the session.
- **Custom header.** The loader reads Aimee menu `account` for links.
  `AccountHeader.tsx` renders the label and its local styles control spacing.
  Recommend navigation for the link and the component for the label.
  Do not add an unused CMS section. Deployment is unverified.
- **External CMS header.** If the component reads links from another
  CMS and uses local styles, point to those sources. Leave Aimee
  navigation alone.

## Review examples

For any framework using `@aimee.shop/sdk`, identify the framework first.
Apply Next.js settings only to Next.js. Always check server-only keys,
checkout, WCAG 2.2 AA and app manifests wherever present. Use the
`build-storefront` skill (`/aimee:build-storefront`) for checkout and
accessibility rules and the `build-app` skill (`/aimee:build-app`) for
manifest rules. Review stays read-only.

Decide separately for each region. Check the renderer only where the
region renders through `@aimee.shop/blocks`. Warn only if a value read
from Aimee CMS is also hardcoded or copied as a fallback. Name the
source field. For code-owned, commerce-only or other-CMS content, stay
silent unless evidence shows an architectural violation.

- **Aimee renderer.** A page passes entry blocks to `BlockRenderer`.
  Check `BlockRenderer.components` for exact custom keys, the blocks
  stylesheet once at the app root, `entryHasOwnH1` before adding a title
  and JSON-LD helpers with `serializeJsonLd`. Warn on a fallback heading
  copied from the page entry title.
- **Custom renderer.** A product view reads Aimee CMS sections directly.
  Skip renderer checks. Warn on a script injecting the same copy and
  point to the product page template or product section.
- **Commerce only.** A mobile cart reads prices via the SDK. Skip renderer
  checks and CMS warnings for its local labels.
- **Another CMS.** The blog reads an external CMS even though the app
  installs blocks. Skip renderer checks and CMS warnings for its posts.
- **Mixed app.** Only the header reads Aimee menu `main` through a custom
  view. Warn on fallback links in that menu. Leave the code-owned footer
  links alone. Skip renderer checks for both regions.
