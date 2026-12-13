import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderReferences, staleReferences, REFERENCES_DIR } from "./generate-references.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKILL_DIR = join(ROOT, "aimee-shop", "skills", "content");
const skill = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8");

test("[PLGA-36] SKILL.md carries one ordered decision tree of six steps", () => {
  for (const heading of ["## 2. Resolve the target", "## 4. Decision tree", "## 5. Show, approve, write, check"]) {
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
  assert.match(skill, /patchTheme/);
  assert.match(skill, /after the MCP update/);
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
    assert.ok(skill.includes(needle), needle);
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
  const skill = readFileSync(join(ROOT, "aimee-shop", "skills", "content", "SKILL.md"), "utf8");
  assert.match(skill, /references\/theme-import\.md/);
});

test("[PLGA-31] the theme has one write path: patchTheme, no whole-theme fallback", () => {
  const mapping = readFileSync(join(SKILL_DIR, "references", "style-mapping.md"), "utf8");
  assert.match(skill, /Never send the\s+whole theme with `stores\.configuration\.update`/);
  assert.match(skill, /cannot change Branding yet and stop/);
  assert.doesNotMatch(skill, /send back everything you read/i);
  assert.doesNotMatch(mapping, /whole-theme/i);
  assert.doesNotMatch(mapping, /otherwise/i);
});

test("[CSEA-50] the content skill reads cms.entries.check before every publish and never retries a refused publish unchanged", () => {
  const section = skill.slice(skill.indexOf("### Checks before every publish"));
  assert.ok(section.length > 0 && skill.includes("### Checks before every publish"));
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
  assert.match(skill, /slug of a published entry[\s\S]{0,200}redirect the old path/);
  assert.match(skill, /`redirectOldPath: true`[\s\S]{0,80}`cms\.entries\.update`/);
  const reviewer = readFileSync(join(ROOT, "aimee-shop", "agents", "aimee-code-reviewer.md"), "utf8");
  for (const name of ["entryHasOwnH1", "@aimee.shop/blocks/checks", "articleJsonLd", "faqJsonLd", "breadcrumbJsonLd", "productJsonLd", "@aimee.shop/blocks/seo"]) {
    assert.ok(reviewer.includes(name), name);
  }
});

test("[HDRG-01] the content skill previews a section draft on the page from generatePreviewToken, never at the section slug", () => {
  const start = skill.indexOf("## 5. Show, approve, write, check");
  const next = skill.indexOf("\n## ", start + 1);
  const step = skill.slice(start, next === -1 ? undefined : next);
  assert.match(step, /`cms\.entries\.generatePreviewToken`[\s\S]{0,200}`storefrontPath`/);
  assert.match(step, /shared section[\s\S]{0,300}home page[\s\S]{0,200}first published page that places it/);
  assert.match(step, /Do not build `\/<section slug>`/);
  assert.match(step, /`cms\.entries\.revokePreviewToken`/);
});

test("[PCEQ-01] the content skill checks Style and content fields before block CSS and names the ladder step", () => {
  const mapping = readFileSync(join(SKILL_DIR, "references", "style-mapping.md"), "utf8");
  assert.match(skill, /Before block CSS, read the block[\s\S]{0,200}Style field and content\s+field, sizes included/);
  assert.match(skill, /Say which step you used and, for each earlier step, why it did not\s+fit/);
  assert.match(mapping, /## Say which step/);
  assert.match(mapping, /Read the block's Style and content\s+fields first, sizes included/);
});

test("[PCEQ-02] the content skill requires before/after screenshots, site-wide header and footer, and explains drawer layouts", () => {
  const section = skill.slice(skill.indexOf("### Visual changes"));
  assert.match(section, /Screenshot the region before the first write and again after/);
  assert.match(section, /List every visible difference that remains/);
  assert.match(section, /Never report a match while a difference remains/);
  assert.match(section, /Header and footer sections render on every page, whatever\s+`cms\.entries\.usage` reports/);
  assert.match(section, /drawer layout shows a menu button at every width/);
});

test("[PCEQ-17] the content skill reads block fields, tries CSS live, compares behavior, uses narrow lookups, posts progress and re-requests expired tokens", () => {
  const flat = skill.replace(/\s+/g, " ");
  assert.match(flat, /Read the fields of every block you will change before the first write/);
  assert.match(flat, /use a field over block CSS when one fits/);
  assert.match(flat, /Try block CSS live first[\s\S]{0,250}then write it to the CMS/);
  assert.match(flat, /compare behavior as well as looks before the first write: hover, click, what opens and where each link goes, on both sites/);
  assert.match(flat, /narrow lookup, not by listing a whole collection: `cms\.content\.search`[\s\S]{0,120}`cms\.entries\.outline`/);
  assert.match(flat, /Without a browser tool, write it to the draft, give the user the draft preview link and what to check[\s\S]{0,120}wait for their answer before publishing/);
  assert.match(flat, /post a one-line progress update/);
  assert.match(flat, /If a confirmation token expires before the user answers, request a new one/);
});

test("[PCEQ-18] the content skill shows the confirmation summary and waits for a yes in a later turn before resubmitting a token", () => {
  const flat = skill.replace(/\s+/g, " ");
  assert.match(flat, /show the user the confirmation summary you got back and wait for their yes in a later turn/);
  assert.match(flat, /An earlier "publish" does not skip this/);
  assert.match(flat, /Repeat any side effect you warned about before/);
});

test("[PCEQ-19] the content skill iterates block CSS in the browser and writes it to the CMS once", () => {
  const flat = skill.replace(/\s+/g, " ");
  assert.match(flat, /browser tool that runs page scripts[\s\S]{0,300}until it does what was asked[\s\S]{0,100}write it to the CMS once\. Do not iterate by rewriting the draft/);
});

test("[PCEQ-20] the content skill reads the catalog only to choose a block type to add and uses cms.blocks.get for an existing block", () => {
  const flat = skill.replace(/\s+/g, " ");
  assert.match(flat, /Read the catalog only to choose a block type to add/);
  assert.match(flat, /To change an existing block, read that block with `cms\.blocks\.get`/);
  assert.doesNotMatch(flat, /Read the full catalog/);
});

test("[PCEQ-21] the content skill asks a blocking decision first, in one message, and does not re-ask it", () => {
  const flat = skill.replace(/\s+/g, " ");
  assert.match(flat, /blocked on a decision from the user, ask that question first, in one message, before you continue other work/);
  assert.match(flat, /Do not ask it again unless you have new information/);
});

test("[PBT-02] the content skill names no single browser product and tells the user once when no browser tool is available", () => {
  const flat = skill.replace(/\s+/g, " ");
  assert.doesNotMatch(flat, /with Claude in Chrome,|and Claude in Chrome is available/);
  assert.match(flat, /browser tool \(Claude in Chrome, Playwright MCP or similar\)/);
  assert.match(flat, /tell the user once that a browser tool[\s\S]{0,120}check the result yourself, then carry on with the draft preview link/);
});
