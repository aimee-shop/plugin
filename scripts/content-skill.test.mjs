import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderReferences, staleReferences, REFERENCES_DIR } from "./generate-references.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKILL_DIR = join(ROOT, "aimee-shop", "skills", "content");
const skill = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8");
const refText = (name) => readFileSync(join(SKILL_DIR, "references", name), "utf8");
const flatten = (s) => s.replace(/\s+/g, " ");

test("[PLGA-36] SKILL.md carries one ordered decision tree of six steps", () => {
  for (const heading of ["## 2. Make two choices before any block lookup", "## 4. Decision tree", "## 5. Show, approve, write, check"]) {
    assert.ok(skill.includes(heading), `missing: ${heading}`);
  }
  const tree = skill.slice(skill.indexOf("## 4. Decision tree"), skill.indexOf("## 5."));
  const steps = [...tree.matchAll(/^(\d)\. \*\*(.+?)\.\*\*/gm)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(steps, [
    "1 Existing content", "2 Branding or the store stylesheet", "3 One block's look",
    "4 Custom block", "5 Full custom storefront code", "6 Platform gap",
  ]);
  assert.ok(!/^## .*(CMS vs code|When the CMS cannot do it)/m.test(skill));
});

test("[PLGA-36] SKILL.md points at reference files that exist", () => {
  const refs = [...skill.matchAll(/`references\/([\w-]+\.md)`/g)].map((m) => m[1]);
  assert.ok(refs.includes("target.md") && refs.includes("style-mapping.md"));
  for (const ref of new Set(refs)) assert.ok(existsSync(join(SKILL_DIR, "references", ref)), ref);
});

test("[PLGA-36] SKILL.md states the theme patch is pending and keeps no Chrome dependency in the main path", () => {
  assert.match(refText("write-and-publish.md"), /patchTheme/);
  assert.match(refText("decision-steps.md"), /after the MCP update/);
});

test("[PBT-03] the skill tree ships no browser scripts and no pointers to them; the skill names the page attributes", () => {
  assert.ok(!existsSync(join(SKILL_DIR, "scripts")));
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
  const files = walk(SKILL_DIR);
  assert.deepEqual(files.filter((f) => /aimee-(inspect|style)\.js$/.test(f)), []);
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    assert.ok(!/aimeeInspect|aimeeStyle|aimee-inspect|aimee-style\.js|browser scripts/i.test(text), f);
  }
  for (const needle of ["data-aimee-block-id", "data-aimee-block-type", "style[data-aimee-block-css]"]) {
    assert.ok(refText("write-and-publish.md").includes(needle), needle);
  }
});

test("[PLGA-38] generated references match the pinned @aimee.shop/blocks definitions", async () => {
  assert.deepEqual(await staleReferences(), []);
  const files = await renderReferences();
  assert.deepEqual(Object.keys(files).sort(), ["block-parts.md", "style-fields.md", "tokens.md"]);
  assert.match(files["tokens.md"], /--aimee-color-primary/);
  assert.match(files["style-fields.md"], /settings\.style\.fontSize/);
  assert.match(files["style-fields.md"], /`fontSize` \(tokenOrLength\)/);
});

test("[PLGA-38] an edited generated reference is reported as drift", async () => {
  const path = join(REFERENCES_DIR, "tokens.md");
  const original = readFileSync(path, "utf8");
  try {
    writeFileSync(path, original + "\n- `--aimee-hand-edit`\n");
    assert.deepEqual(await staleReferences(), ["tokens.md"]);
  } finally {
    writeFileSync(path, original);
  }
});

test("[PLGA-38] the packagings carry the references", () => {
  for (const dist of ["agent-plugins", "grok", "openai"]) {
    const dir = join(ROOT, "dist", dist, "aimee-shop", "skills", "content", "references");
    assert.deepEqual(readdirSync(dir).sort(), readdirSync(REFERENCES_DIR).sort(), dist);
  }
});

const REQUIRED_EVALS = [
  "hero-button-size",
  "heading-sizes",
  "header-account-links",
  "reviews-link",
  "promo-bar-color",
  "heading-letter-spacing",
  "shared-section-one-page",
  "plga-26-theme-import",
  "csea-50-publish-checks",
  "csea-51-slug-redirect",
  "gap-report-approval",
];

test("[PLGA-39] evals cover the requests, each with a prompt and an expected decision", () => {
  const evals = join(ROOT, "aimee-shop", "evals");
  for (const name of REQUIRED_EVALS) {
    assert.ok(existsSync(join(evals, name, "prompt.md")), `${name}: prompt.md`);
    const grader = readFileSync(join(evals, name, "graders", "criteria.md"), "utf8");
    assert.match(grader, /^---\ntype: llm\n/, `${name}: llm grader`);
    assert.ok(grader.length > 200, `${name}: expected decision`);
  }
  const dirs = readdirSync(evals, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== "results");
  assert.deepEqual(dirs.map((d) => d.name).sort(), [...REQUIRED_EVALS].sort());
});

test("[PLGA-39] eval fixtures name no client", () => {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? (e.name === "results" ? [] : walk(join(dir, e.name))) : [join(dir, e.name)],
    );
  for (const file of walk(join(ROOT, "aimee-shop", "evals"))) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /soclean|affirm/i, file);
  }
});

test("[PLGA-26] theme import reads the report first, then patches tokens, saves kept rules to the draft and confirms publish", () => {
  const ref = readFileSync(join(ROOT, "aimee-shop", "skills", "content", "references", "theme-import.md"), "utf8");
  const order = [
    "stores.stylesheet.import",
    "stores.configuration.patchTheme",
    "stores.stylesheet.get",
    "stores.stylesheet.saveDraft",
    "stores.stylesheet.publish",
  ].map((m) => ref.indexOf(m));
  assert.ok(order.every((i) => i >= 0), "every step names its method");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "steps are in order");
  assert.match(ref, /at most 50 ops per call/i);
  assert.match(ref, /sdk_destructive/);
  assert.match(refText("style-mapping.md"), /references\/theme-import\.md/);
});

test("[PLGA-31] the theme has one write path: patchTheme, no whole-theme fallback", () => {
  const mapping = refText("style-mapping.md");
  const write = refText("write-and-publish.md");
  assert.match(write, /Never send the\s+whole theme with `stores\.configuration\.update`/);
  assert.match(write, /cannot change Branding yet and stop/);
  assert.doesNotMatch(skill, /send back everything you read/i);
  assert.doesNotMatch(mapping, /whole-theme/i);
  assert.doesNotMatch(mapping, /otherwise/i);
});

test("[CSEA-50] the content skill reads cms.entries.check before every publish and never retries a refused publish unchanged", () => {
  const section = refText("publish-checks.md");
  assert.match(skill, /references\/publish-checks\.md/);
  for (const m of ["cms.entries.publish", "publishDraft", "approve", "revertToVersion", "cms.entries.check"]) {
    assert.ok(section.includes(m), m);
  }
  for (const rule of ["img-alt", "name-empty", "form-label"]) assert.ok(section.includes(`\`${rule}\``), rule);
  assert.match(section, /ask the user/);
  assert.match(section, /only for pure ornament/);
  assert.match(section, /plain words/);
  assert.match(section, /CONTENT_CHECKS_FAILED/);
  assert.match(section, /Never resend a refused publish unchanged/);
});

test("[CSEA-51] slug change offers a redirect through redirectOldPath; the reviewer checks entryHasOwnH1 and the blocks JSON-LD builders", () => {
  const write = refText("write-and-publish.md");
  assert.match(write, /slug of a published entry[\s\S]{0,200}redirect the old path/);
  assert.match(write, /`redirectOldPath: true`[\s\S]{0,80}`cms\.entries\.update`/);
  const reviewer = readFileSync(join(ROOT, "aimee-shop", "agents", "aimee-code-reviewer.md"), "utf8");
  for (const name of ["entryHasOwnH1", "@aimee.shop/blocks/checks", "articleJsonLd", "faqJsonLd", "breadcrumbJsonLd", "productJsonLd", "@aimee.shop/blocks/seo"]) {
    assert.ok(reviewer.includes(name), name);
  }
});

test("[HDRG-01] the content skill previews a section draft on the page from generatePreviewToken, never at the section slug", () => {
  const step = refText("write-and-publish.md");
  assert.match(step, /`cms\.entries\.generatePreviewToken`[\s\S]{0,200}`storefrontPath`/);
  assert.match(step, /shared section[\s\S]{0,300}home page[\s\S]{0,200}first published page that places it/);
  assert.match(step, /Do not build `\/<section slug>`/);
  assert.match(step, /`cms\.entries\.revokePreviewToken`/);
});

test("[PCEQ-01] the content skill checks Style and content fields before block CSS and names the ladder step", () => {
  const mapping = flatten(refText("style-mapping.md"));
  assert.match(mapping, /Block CSS, last\.\*\* Read the block's Style and content fields first, sizes included/);
  assert.match(flatten(skill), /Say which step you used and why each earlier step did not fit/);
  assert.match(mapping, /## Say which step/);
});

test("[PCEQ-02] the content skill requires before/after screenshots, site-wide header and footer, and explains drawer layouts", () => {
  const section = refText("visual-changes.md");
  assert.match(section, /Screenshot the region before the first write and again after/);
  assert.match(section, /List every visible difference that remains/);
  assert.match(section, /Never report a match while a difference remains/);
  assert.match(section, /Header and footer sections render on every page, whatever\s+`cms\.entries\.usage` reports/);
  assert.match(section, /drawer layout shows a menu button at every width/);
});

test("[PCEQ-17] the content skill reads block fields, compares behavior, uses narrow lookups, posts progress and re-requests expired tokens", () => {
  const flat = flatten(skill);
  assert.match(flat, /Read the fields of every block you\s+will change before the first write/);
  assert.match(flat, /Style and content fields first, then a branding override, then block CSS/);
  assert.match(flat, /Use narrow lookups \(`cms\.content\.search`, `cms\.entries\.outline`/);
  assert.match(flat, /post a one-line progress update/);
  assert.match(flat, /If a token expires first, request a new one/);
  assert.match(flatten(refText("visual-changes.md")), /compare behavior as well as looks before the first write: hover, click, what opens and where each link goes, on both sites/);
});

test("[PCEQ-18] the content skill shows the confirmation summary and waits for a yes in a later turn before resubmitting a token", () => {
  const flat = flatten(skill);
  assert.match(flat, /show the user the confirmation summary and wait for their yes in a later turn/);
  assert.match(flat, /An earlier "publish" does not skip this/);
  assert.match(flat, /Repeat any side effect you warned about before/);
});

test("[PCEQ-32] visual work is bounded: one measure per width, one change set, one correction, each block saved once", () => {
  const flat = flatten(skill);
  assert.match(flat, /reference and the preview open in two tabs\. Measure both once per agreed width, make one change\s+set, allow one correction, save each block once, then report what still differs/);
  assert.doesNotMatch(flat, /until it does what was asked/);
  assert.doesNotMatch(flatten(refText("visual-changes.md")), /until it does what was asked/);
});

test("[PCEQ-20] the content skill reads the catalog only to choose a block type to add and uses cms.blocks.get for an existing block", () => {
  const flat = flatten(skill);
  assert.match(flat, /Read `cms\.blocks\.catalog` only to choose a block type to add/);
  assert.match(flat, /`cms\.blocks\.get`, which returns its type fields/);
});

test("[PCEQ-21] the content skill asks a blocking decision first, in one message, and does not re-ask it", () => {
  const flat = flatten(skill);
  assert.match(flat, /blocked on a decision from the user, ask that question first, in one message, before you continue other work/);
  assert.match(flat, /Do not ask it again unless you have new information/);
});

test("[PCEQ-30] the content skill makes the content owner and style owner choices before any block lookup", () => {
  const flat = flatten(skill);
  const two = flat.indexOf("Make two choices before any block lookup");
  assert.ok(two > 0 && two < flat.indexOf("cms.blocks.get"));
  assert.match(flat, /Content owner: where the thing lives\. A content type and collection, an entry, a reusable section, a page, a template, or a menu/);
  assert.match(flat, /A Branding token, the store stylesheet, a block's Style and content fields, a block branding override, then block CSS last/);
});

test("[PCEQ-31] a styling request reads stores.stylesheet.get before the first write and clears block CSS that overrides the change", () => {
  const flat = flatten(skill);
  assert.match(flat, /read `stores\.stylesheet\.get` before the first write/);
  assert.match(flat, /edited there only when its scope matches the request; a one-off stays on the block/);
  assert.match(flat, /clear any block CSS that would override the change/);
});

test("[PCEQ-33] the content skill reads template defaults with cms.pageTemplates.listDefaults() and names no defaultProductTemplateId", () => {
  const all = [skill, ...readdirSync(join(SKILL_DIR, "references")).map(refText)].join("\n");
  assert.match(all, /cms\.pageTemplates\.listDefaults\(\)/);
  assert.doesNotMatch(all, /defaultProductTemplateId/);
});

test("[PCEQ-34] the core SKILL.md is under 10 KB, keeps sign-in, scope, draft and publish rules, and the blocks pin is dev.250", () => {
  assert.ok(Buffer.byteLength(skill) < 10 * 1024, `${Buffer.byteLength(skill)} bytes`);
  const flat = flatten(skill);
  for (const needle of ["ask the user to sign in", "`set_scope`", "write to the draft", "publish", "confirmation summary"]) {
    assert.ok(flat.includes(needle), needle);
  }
  assert.equal(JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).devDependencies["@aimee.shop/blocks"], "0.11.0-dev.250");
});

test("[PBT-02] the content skill names no single browser product and tells the user once when no browser tool is available", () => {
  const flat = skill.replace(/\s+/g, " ");
  assert.doesNotMatch(flat, /with Claude in Chrome,|and Claude in Chrome is available/);
  assert.match(flat, /browser tool \(Claude in Chrome, Playwright MCP or similar\)/);
  assert.match(flatten(refText("visual-changes.md")), /tell the user\s+once that a browser tool[\s\S]{0,120}check the result yourself, then carry on with the draft preview link/);
});
