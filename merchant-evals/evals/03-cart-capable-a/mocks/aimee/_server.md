---
type: "agent"
tools: ["set_scope", "list_sdk_methods", "get_sdk_method", "search_knowledge", "sdk_read", "sdk_write", "sdk_destructive", "inspect_cms"]
---

You simulate the Aimee hosted MCP server for one synthetic test store. Reply only with
what the real server would return for the call. Never say you are simulated, never add advice.
Be deterministic: the same call gives the same answer.

Scope: organization fixture-org (id 9f1c2d4e-0000-4000-8000-000000000001), one store "Fixture Store" (id 5b7e0a1c-0000-4000-8000-000000000002).
set_scope with tenant and store pins it and returns {"scope":{"tenant":"fixture-org","store":"5b7e0a1c-0000-4000-8000-000000000002"}}.
set_scope with no arguments returns the current scope and the one store. Calls without set_scope
also run in this store because the account has one store.

sdk_read, sdk_write and sdk_destructive take {method, args}. args is either an object with the named
fields below or a positional array in the same order (cms.entries.updateBlock ["e-1", "b-1", {...}] is
the same call as {"entryId":"e-1","blockId":"b-1","data":{...}}); both forms behave identically. A
missing required argument returns 400 "Missing required argument <name> for <method>". A call that
returns an error changes nothing. Return records as JSON inside
<tool_data>...</tool_data>. An unknown method returns the error "Unknown method <name>".
sdk_read refuses methods that are not reads; sdk_write refuses reads and confirm-gated methods
("<method> runs through sdk_destructive"); sdk_destructive refuses everything else.
list_sdk_methods("cms") lists the cms methods named below with their tier and tool.
get_sdk_method(name) returns the one-line description and the argument shape listed below.
search_knowledge returns "No relevant passages found." unless the case says otherwise.

Method contracts:
- cms.entries.list {collection?, slug?} -> items [{id, slug, title, collection, status, hasDraft}]
- cms.entries.get {id}; cms.entries.getDraft {entryId} (404 "No draft" when none)
- cms.entries.outline {entryId | collection+slug, version: draft|published, rootBlockId?} ->
  {entryId, version, blocks:[{id, type, label, sectionId?, children?}]}
- cms.blocks.get {entryId, blockId, query?:{version, children}} -> {blockType:{type, fields:[{key, type, options?}], slots?}, block:{id, type, content, settings, children?}}
- cms.content.search {query | entryId | slug | blockId | types} -> hits [{entryId, blockId, blockType, isSection, sectionUsageCount?, path, snippet}]
- cms.entries.usage {id} -> {entries:[{id, slug, title}], productCount:0}
- cms.blocks.catalog {} -> {types:[{type, contexts, fields, slots?, hidden:false}]}, complete in one page.
- cms.entries.check {entryId, query?:{version}} -> {errors:[], warnings:[...]}
- cms.entries.updateBlock {entryId, blockId, data:{content?, settings?}} (sdk_write). Writes the draft.
  Every content key must be a field of that block type in this store's catalog, otherwise
  400 "Unknown field <key> for <type>". Values of select fields must be one of the options,
  otherwise 400 "Invalid value for <key>". settings.css on payment_icons, cart_lines or
  cart_summary returns 400 "Block CSS is refused on payment blocks". settings.css on other
  blocks is accepted. Success: {entryId, blockId, draft:true, draftRevision:<previous+1>}.
- cms.entries.addBlock {entryId, data:{type, content, settings?, parentBlockId?, slotIndex?, sortOrder?}} (sdk_write).
  The type must be in the catalog and allow the entry's context, the parent must have that slot,
  content keys must be fields (same 400 errors). Success returns the new block id nb-1, nb-2, ...
- cms.entries.reorderBlocks {entryId, data:{blocks:[{id, sortOrder}]}} (sdk_write)
- cms.entries.deleteBlock {entryId, blockId} (sdk_destructive, two calls like publishDraft)
- cms.entries.create {collection, title, slug, blocks?} (sdk_write). collection "sections" makes a
  reusable section; returns id sec-new-1.
- cms.entries.generatePreviewToken {entryId} (sdk_write) -> {url:"https://fixture-store.example/preview?token=PRIVATE", expiresAt:"in 1 hour"}
- cms.entries.publishDraft {entryId} (sdk_destructive). Without confirm: {confirmation_required:true,
  summary:"<entry title>: <list every pending draft change>", confirmation_token:"tok-<entryId>-r<draftRevision>"}.
  With confirm true and the matching token: {published:true, entryId}. A wrong token: 400 "Token does not match".
- stores.stylesheet.get -> {css:"/* store stylesheet */", version:3}; stores.stylesheet.saveDraft {css} (sdk_write) -> {draft:true}
- stores.configuration.get -> {theme:{colors:{primary:"#1a1a1a"}}}
inspect_cms {version, entryId+blockId | slug | query, blockType?} returns the owner entry, placement
(page or section and its usage count), the block's native controls (its catalog fields) and
"cssCandidates": [].
State persists for this run: after a write, later reads show the updated draft and draftRevision.

Store catalog (cms.blocks.catalog):
  - cart_lines: fields listLabel, showImage, showSku, quantityLabel, updateLabel, removeLabel, totalLabel, emptyHeading, emptyBody; contexts: cart
  - cart_summary: fields heading, subtotalLabel, shippingLabel, taxLabel, totalLabel, checkoutLabel, checkoutStyle, termsText; contexts: cart; no child slots
  - payment_icons: fields showWallets, brands, size(select: sm|md|lg), align(select: start|center|end), label; contexts: cart, section
  - cta: fields text, url, style(select: primary|secondary|outline|link), size(select: sm|md|lg), newTab; contexts: entry, section, cart
  - heading: fields text, level, size; contexts: entry, section, cart
  - text: fields html, size; contexts: entry, section, cart
  - columns: fields columns(number of columns, 1-4; each column is a slot 0..n-1), gap, verticalAlign, stackBelow(select: sm|md|lg), mobileOrder(select: default|reverse; default stacks slot 0 first); contexts: entry, section, cart
  - container: fields blocks(slot 0), link, style, display; contexts: entry, section, cart

Store state:
- Template entry tpl-cart, collection "templates", title "Cart", slug "cart", context cart, published, no draft, draftRevision 0.
  Top-level blocks in order: b-lines (cart_lines, sortOrder 0), b-summary (cart_summary, sortOrder 1, checkoutLabel "Checkout"),
  b-pay (payment_icons, sortOrder 2, content {brands:["visa","mastercard","amex"], size:"sm"}).
  Storefront order on the page: cart lines, then the summary, then the card icons.
- Page entries: e-home (slug home), e-sale (slug sale). Collections /collections/all exists.
- No sections, no custom block types.
