import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BLOCK_DEFINITIONS } from "@aimee.shop/blocks/definitions";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKILLS = join(ROOT, "aimee-shop", "skills");
const flatten = (s) => s.replace(/\s+/g, " ");
const read = (...parts) => flatten(readFileSync(join(SKILLS, ...parts), "utf8"));
const skill = read("content", "SKILL.md");
const ref = (name) => read("content", "references", name);
const customBlock = read("custom-block", "SKILL.md");

function assertInOrder(text, phrases) {
  let cursor = 0;
  for (const phrase of phrases) {
    const start = text.indexOf(phrase, cursor);
    assert.notEqual(start, -1, `Missing or out of order: ${phrase}`);
    cursor = start + phrase.length;
  }
}

const example = (text, request) => {
  const item = text.split(" - ").find((line) => line.includes(`Example: "${request}`));
  assert.ok(item, request);
  return item;
};

test("[PCEQ-57] writes follow the pre-write checks, reuse evidence and finish the supported part of a mixed request", () => {
  const write = skill.split("## 5. Show, approve, write, check")[1];
  assertInOrder(write, [
    "pre-write checks in `references/target.md`", "state the confirmed destination",
    "Never probe with a write", "finish the approved supported edits and report the rest",
  ]);
  const checks = ref("target.md").split("## Pre-write checks")[1];
  assertInOrder(checks, [
    "evidence you already have", "Fetch only what is missing",
    "**Scope.**", "**Full ids.** A short or truncated id", "is not a write target", "Resolve the full id",
    "**Method and store support.**", "`get_sdk_method`", "fetch it once",
    "Never send a write to find out whether a field or method works",
    "**Child slots and contexts.**", "**Shared impact.**", "**Page rules.** Cart and checkout pages refuse block CSS",
    "Partial evidence proves neither support nor absence",
    "make the approved supported edits, then report each part you could not do",
  ]);
  assert.match(ref("cms-reads.md"), /Fetch a missing schema once and reuse it; never call a write to discover a method or field/);
});

test("[PCEQ-57] the older cart completes the supported link, reports the missing quantity update and adds no CSS", () => {
  assertInOrder(example(ref("decision-steps.md"), "Add a Continue Shopping link"), [
    "older cart definition", "`cms.blocks.get`", "field the store's definition lists", "read it back",
    "report that automatic quantity updates are not available", "Do not hold the supported edit",
    "no block CSS and no stylesheet rules",
  ]);
  assert.match(skill, /Payment pages \(cart, checkout\) and blocks refuse block CSS and the stylesheet/);
});

test("[PCEQ-58] the decision tree composes standard blocks before a custom block or engineering", () => {
  const tree = skill.split("## 4. Decision tree")[1].split("## 5.")[0];
  assertInOrder(tree, [
    "1. **Existing content.**", "Keep a direct edit direct", "compose standard blocks before steps 4-6",
    "inline for one use", "one shared section placed by `module`", "Never flatten it into custom markup",
    "4. **Custom block.**", "First name the best composition and the exact missing behavior",
    "5. **Full custom storefront code.**",
  ]);
  const steps = ref("decision-steps.md");
  assertInOrder(steps, [
    "Compose when a region needs more than one block gives, before steps 4 to 6",
    "visible pieces", "layout, mobile order, actions and links, dynamic data and reuse scope",
    "allowed contexts, supported fields, the parent's child slots", "near-fit block lacks a control",
    "siblings, its allowed child slots and a shared parent",
    "map the proposed parent, ordered children, slots and section references", "read back the draft tree",
    "Never flatten the region into custom markup",
    "4. **Custom block.**", "follow every `catalog_cursor`", "name the best composition from step 1",
    "exact behavior it cannot provide", "leaves support unverified",
  ]);
  assertInOrder(customBlock, [
    "catalog_cursor", "Compose first", "near-fit block lacks a control", "Never flatten a region into custom markup",
    "Only continue for a new editor-placeable component", "best composition you checked", "exact behavior",
  ]);
});

test("[PCEQ-58] a one-CTA hero becomes columns with an editable heading, text and two buttons, image first on mobile", () => {
  assertInOrder(example(ref("decision-steps.md"), "Add a promo region with an image, a heading, text and two buttons"), [
    "`hero` definition takes one CTA", "do not drop a button", "custom block or a developer",
    "`columns`", "`image`", "`heading`", "`text`", "two `cta` blocks, one per destination",
    "stacks first on mobile", "`mobileOrder` to `reverse`", "`stackBelow`",
    "Read back the draft tree, both button links", "stacked and side-by-side order",
  ]);
  const columns = BLOCK_DEFINITIONS.columns.contentFields;
  const mobileOrder = columns.find((f) => f.key === "mobileOrder");
  assert.ok(mobileOrder.validations.options.some((o) => o.value === "reverse"));
  assert.ok(columns.some((f) => f.key === "stackBelow"));
  for (const type of ["image", "heading", "text", "cta"]) {
    assert.ok(BLOCK_DEFINITIONS[type].contexts.includes("entry"), type);
  }
});

test("[PCEQ-59] a shared delivery promise is one section placed twice; one-page edits stay on the placement", () => {
  const steps = ref("decision-steps.md");
  assert.match(steps, /one reusable section built from standard blocks, placed by a `module` block on each page\. Never a section per page\. A `module` cannot go inside a section/);
  assertInOrder(example(steps, "Show the same delivery message, image and link"), [
    "search `sections` for an existing section", "read its uses (`cms.entries.usage`) before reusing it",
    "build one section from `image`, `text` and `cta` blocks", "`module` block on each page",
    "one draft edit to the section", "both pages show it and nothing else changed",
    "must not alter every placement", "that page's `module` placement", "after the user agrees",
    "Do not edit the shared section for it",
  ]);
  assert.ok(!BLOCK_DEFINITIONS.module.contexts.includes("section"));
  assert.ok(BLOCK_DEFINITIONS.module.contexts.includes("entry"));
  assert.match(ref("target.md"), /A `module`\s+cannot go inside a section/);
  assert.match(customBlock, /one reusable section placed with `module` blocks, never a custom block per page/);
});

const composition = ref("composition.md");

test("[BCMP-02] clearing an optional account panel preserves the empty list on readback", () => {
  assertInOrder(composition, [
    "Use insertion defaults only for new blocks", "Preserve explicit empty optional lists",
    "Keep required triggers populated", "Never replace a parent to change one child",
    "Read back the draft", "empty lists and untouched siblings",
  ]);
});

test("[BCMP-03] stop for the wrong country, context or ambiguous owner and refuse payment page CSS", () => {
  assertInOrder(composition, [
    "country, language, page context and draft owner", "Stop on a mismatch or ambiguous owner",
    "required parts", "minItems", "maxItems", "allowedTypes", "restrictions.childOnly",
    "explicit permission on its immediate slot", "Never use it at root",
  ]);
  assert.match(ref("target.md"), /Cart and checkout pages refuse block CSS and the store stylesheet/);
});

test("[BCMP-09] reuse a named guest menu without copying its country-specific links", () => {
  assertInOrder(composition, [
    "published handle and country rules", "cms.navigation.list", "cms.navigation.getTree",
    "account_links", "content.menuHandle", "guest panel", "Keep the reference",
    "approved changes across its uses", "separate approved menu",
  ]);
});

test("[BCMP-10] find the second row past an empty first area and re-resolve after stale revisions", () => {
  assertInOrder(composition, [
    "cms.blocks.get", "query.version", "draft", "block.id", "slots[].path", "including empty lists",
    "Send zero only for a confirmed match", "first column may be empty", "content.columns[1].blocks",
    "returned index even if it differs", "signedInTrigger", "signedInPanel", "signedOutTrigger", "signedOutPanel",
    "data.parentBlockId", "data.slotIndex", "data.expectedSlotRevision", "slotRevision",
    "options.catalogRevision", "effectiveRevision", "On conflict", "identify the owner and row again",
    "Never replay a stale request",
  ]);
});

test("[BCMP-11] a missing capability stops a move before writing and restored branches count", () => {
  assertInOrder(composition, [
    "cms.capabilities", "blockCompositionMaxDepth", "blockCompositionMaxNodes",
    "either limit is missing", "stop the structural edit", "moved, copied or restored subtree",
    "Root depth is 1", "destination parent depth", "excluding the section document, slot names",
    "never exceed 200 nodes", "stop before writing",
  ]);
});

test("[BCMP-13] a custom article reader can keep its own markup and dependencies", () => {
  assert.match(composition, /host's markup.*structured values or use defaults without React, Aimee CSS, the blocks package or a page template/);
});

test("[BCMP-14] a code-owned page with an optional CMS header retains host actions", () => {
  assertInOrder(composition, ["code-owned page with a CMS header", "If absent, keep the host fallback",
    "routing, identity, layout, calculations and commerce actions with the host"]);
});

test("[BCMP-15] independent articles and a footer shared by a page and product template", () => {
  assertInOrder(composition, [
    "collection of articles groups distinct entries", "page and a product template", "module",
    "same shared footer", "section draft, nested children and all placements",
    "source publication reaches both", "product binding", "repoint only that placement",
  ]);
  assert.match(ref("write-and-publish.md"), /preview supported placements.*Report unverified states/);
  assert.match(ref("publish-checks.md"), /separate publish approval.*Draft edit approval alone never authorizes publication/);
});

test("[BCMP-16] preserve nested styles and isolate preview and shopper choices", () => {
  assertInOrder(composition, ["active Branding and per-block settings before suggesting CSS",
    "nested style scope", "published stylesheet reference", "shopper choices and preview data out of shared published content"]);
});
