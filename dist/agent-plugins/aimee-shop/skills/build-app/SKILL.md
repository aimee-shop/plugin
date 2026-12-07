---
name: build-app
description: >
  Build an Aimee app: your own service that receives signed store events
  (orders, customers, products, inventory, returns) and calls Aimee back
  with its own key. Covers the manifest, publish, install, and the endpoint
  code that verifies and answers deliveries. Use for "build an app",
  "receive webhooks", "sync orders to another system" and "connect my ERP
  or warehouse".
---

# Build an app

An app is your code on your server, installed into an Aimee organization
with the permissions the installer consents to. It is described by a JSON
manifest. The Aimee tools can look up the manifest schema and the docs, and
can create and publish versions. They do not write the manifest or the
endpoint code, and the rules below are where a first attempt usually fails.

## 1. Check that an app is the right thing

Read "Workflows, apps and API keys" with `search_knowledge` (or
`https://docs.aimee.shop/docs/core-concepts/workflows-apps-api-keys`).
An app fits when the job needs code, another system's sign-in, its own
state, or reuse across stores. A single call from a script needs only an
API key.

## 2. Write the manifest in the project

Get the schema with `sdk_read` (`apps.versions.getManifestSchema`) and the
field list and three full examples from the docs (`search_knowledge` for
"app manifest reference" and "app examples", or
`https://docs.aimee.shop/docs/apps`). Save the manifest as a file in the
project. Validate and publish reject a manifest that breaks any of these:

- Surfaces: use `remote-service` (an HTTPS service you host) and
  `admin-iframe` (your page inside the admin). `trusted-connector-worker`
  and `certified-worker` are reserved for Aimee's own connectors.
- `schedules`, `operations` and `hooks` are empty. Aimee does not run them
  for your app; run schedules on your own server.
- `distribution` is `tenant-private`.
- Every permission is an exact scope with a `purpose`. No wildcards, admin
  or global permissions.
- Every event in `events` exists and its scope is in `permissions`: order
  and fulfillment events need `orders:read`, customer events
  `customers:read`, product events `products:read`, inventory events
  `inventory:read`, return events `returns:read`. An event whose scope was
  not granted is not delivered, with no error.
- For each SDK method the app will call, `get_sdk_method` names the
  permission. List it.
- Each `destinations[].allowedSurfaces` entry is the `id` of a surface.
- No empty `{}` JSON Schemas (`configSchema`, `authSchemes`).
- Capabilities are `preview` or `experimental`. `generally-available`
  needs conformance evidence.
- `slug` and `version` equal the app's slug and the version being created.

## 3. Create, validate, publish

In order, with `sdk_write` after the user approves each: `apps.create`,
`apps.versions.create` (`appId`, `data.version`, `data.manifest`),
`apps.versions.validate`, `apps.versions.publish`. Publishing needs the
`apps:publish` permission. The same steps are in the admin under
Settings > Developers > Developer console.

A draft version cannot be edited. To change the manifest, create a new
version. Only a published version can be installed.

## 4. Install: a person does it

Installing means consenting to the scopes, so a person runs the install
wizard in the admin (the app page, or the App Library for one store).
Afterwards, on the installation's Connections tab:

- Installation API keys > Issue key. The secret is shown once.
- Runtime endpoints > Rotate signing. This issues the first signing key
  too. The secret is shown once, with its key id.

The person puts both in the server's environment. Do not ask for them in
the conversation and do not commit them.

## 5. Write the endpoint

Aimee sends signed `POST` requests below the endpoint's origin and base
path:

- `/events`: event deliveries
- `/.well-known/aimee-endpoint-challenge`: the Verify challenge

Take the verification code from the docs (`search_knowledge` for "verify
webhook signatures", or
`https://docs.aimee.shop/docs/guides/webhooks-setup`). Do not write the
signature scheme from memory. The code must:

- Verify `X-Aimee-Signature` against the raw request body before parsing
  it. Framework body parsers that replace the raw body break this.
- Reject a missing header, a timestamp more than 5 minutes old, a body hash
  that does not match `X-Aimee-Content-SHA256`, and an unknown
  `X-Aimee-Key-Id`. Compare the HMAC in constant time.
- Answer the challenge within 10 seconds with a `2xx` and JSON repeating
  `challengeId` and `nonce`, after checking its signature.
- Deduplicate on the envelope `id`: the same delivery can arrive more than
  once. `originalEventId` stays the same across retries and replays; use it
  when work must happen once per event.
- Answer `2xx` only after the work is done or saved to your own queue. Each
  attempt times out after 15 seconds. `408`, `429` and `5xx` are retried;
  any other `4xx` is not.

Calls back to Aimee use `@aimee.shop/sdk` with the installation key. They
act as the app and can do only what the granted scopes allow.

## 6. Verify and watch deliveries

Deploy the service, then a person chooses Verify on the Connections tab.
The endpoint receives deliveries only once it is verified, and a changed
origin or base path needs a new Verify. Read deliveries with `sdk_read`
(`apps.deliveries.list`, `apps.deliveries.listLogs`). After 10 failures in
a row Aimee pauses the endpoint; Resume deliveries on the Connections tab
restarts it. A retry sends the same delivery again; a replay is a new
delivery marked `replay: true`.

## Review

In a client that carries the plugin's agents (Claude Code, Grok), the
`aimee-code-reviewer` agent can check the manifest and endpoint code. In
other clients, check them against steps 2 and 5 yourself.
