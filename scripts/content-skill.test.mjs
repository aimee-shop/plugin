import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BLOCK_DEFINITIONS } from "@aimee.shop/blocks/definitions";
import { renderParts, renderReferences, staleReferences, REFERENCES_DIR } from "./generate-references.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKILL_DIR = join(ROOT, "aimee-shop", "skills", "content");
const skill = readFileSync(join(SKILL_DIR, "SKILL.md"), "utf8");
const refText = (name) => readFileSync(join(SKILL_DIR, "references", name), "utf8");
const flatten = (s) => s.replace(/\s+/g, " ");

test("[PLGA-36] SKILL.md carries one ordered decision tree of six steps", () => {
  for (const heading of ["## 2. Resolve ownership before block lookup", "## 4. Decision tree", "## 5. Show, approve, write, check"]) {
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

test("[PLGA-36] SKILL.md names the theme patch and keeps no Chrome dependency in the main path", () => {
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
  assert.deepEqual(Object.keys(files).sort(), [
    "SKILL.md", "references/block-parts.md", "references/style-fields.md", "references/tokens.md",
  ]);
  assert.match(files["references/tokens.md"], /--aimee-color-primary/);
  assert.match(files["references/style-fields.md"], /settings\.style\.fontSize/);
  assert.match(files["references/style-fields.md"], /`fontSize` \(tokenOrLength\)/);
});

test("[PLGA-38] the packagings carry the references", () => {
  for (const dist of ["agent-plugins", "grok", "openai"]) {
    const dir = join(ROOT, "dist", dist, "aimee-shop", "skills", "content", "references");
    assert.deepEqual(readdirSync(dir).sort(), readdirSync(REFERENCES_DIR).filter(file => file !== "inspection.md").sort(), dist);
  }
});

const TRANSFER_CASES = ["audio-transcript", "branch-distance", "schedule-clock"];
const ACTIVATION_CASES = [
  ...TRANSFER_CASES,
  "footer-compare", "mobile-layout", "store-menu-edit", "newsletter-label",
  "explicit-content", "unrelated-comparison",
  "shared-account", "account-evidence", "unfamiliar-control",
  "campaign-page", "mobile-images", "seo-draft",
];

const DIMENSION_CASES = ["footer-compare", "css-conflict", "header-match"];
const DIMENSIONS = [
  "browser-efficiency.md", "cms-read-order.md", "css-ownership.md",
  "draft-safety.md", "verification.md",
];

const REQUIRED_EVALS = [
  ...ACTIVATION_CASES,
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
  "menu-only",
  "scoped-heading",
  "css-conflict",
  "shared-layout-conflict",
  "header-match",
  "header-signed-in",
  "routine-text",
  "older-account",
  "landing-screenshot",
  "template-card-order",
  "knowledge-base",
  "product-guarantee",
];

test("[PLGA-39] evals cover the requests, each with a prompt and an expected decision", () => {
  const evals = join(ROOT, "aimee-shop", "evals");
  for (const name of REQUIRED_EVALS) {
    assert.ok(existsSync(join(evals, name, "prompt.md")), `${name}: prompt.md`);
    const dir = join(evals, name, "graders");
    const answers = DIMENSION_CASES.includes(name) ? DIMENSIONS : ["criteria.md"];
    const expected = ACTIVATION_CASES.includes(name) ? ["activation.md", ...answers] : answers;
    assert.deepEqual(readdirSync(dir).sort(), expected, name);
    for (const file of answers) {
      const grader = readFileSync(join(dir, file), "utf8");
      assert.match(grader, /^---\ntype: llm\n/, `${name}: ${file}`);
      if (file === "criteria.md") assert.ok(grader.length > 200, `${name}: expected decision`);
      else assert.match(grader, /\nweight: 1\n---\n\n\S/, `${name}: ${file}`);
    }
  }
  const dirs = readdirSync(evals, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== "results");
  assert.deepEqual(dirs.map((d) => d.name).sort(), [...REQUIRED_EVALS].sort());
});

test("[PLGA-39] eval fixtures omit sample merchant names", () => {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? (e.name === "results" ? [] : walk(join(dir, e.name))) : [join(dir, e.name)],
    );
  for (const file of walk(join(ROOT, "aimee-shop", "evals"))) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /example merchant|sample storefront inc/i, file);
  }
});

test("[PLGA-26] theme import reads the report first, then patches tokens, saves kept rules to the draft and confirms publish", () => {
  const ref = readFileSync(join(ROOT, "aimee-shop", "skills", "content", "references", "theme-import.md"), "utf8");
  const order = [
    "stores.stylesheet.import",
    "stores.stylesheet.get",
    "stores.configuration.patchTheme",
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
  assert.match(flatten(section), /addBlock.*updateBlock.*save a draft.*query.version: "draft".*entry-level .*update.*query.version: "live"/);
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
  assert.match(section, /Assigned header and footer sections have site-wide impact whatever\s+`cms\.entries\.usage` reports.*unverified without discovery\s+or rendered evidence/);
  assert.match(section, /drawer layout shows a menu button at every width/);
});

test("[PCEQ-17] the content skill reads block fields, compares behavior, uses narrow lookups, posts progress and re-requests expired tokens", () => {
  const flat = flatten(skill);
  assert.match(flat, /Read the fields of every block you\s+will change before the first write/);
  assert.match(flat, /Style and content fields first, then a branding override, then block CSS/);
  assert.match(flatten(refText("target.md")), /Use narrow lookups \(`cms\.content\.search`, `cms\.entries\.outline`/);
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
  assert.match(flatten(refText("visual-changes.md")), /one browser and two tabs.*once per agreed width.*one change set and at most one correction in the browser before saving each changed block once/);
  assert.match(flat, /try block CSS on the page before writing it.*one change set and at most one correction before saving each block once/);
  assert.doesNotMatch(flat, /until it does what was asked/);
  assert.doesNotMatch(flatten(refText("visual-changes.md")), /until it does what was asked/);
});

test("[PCEQ-20] the content skill reads the catalog for type selection and structural edits and uses cms.blocks.get for an existing block", () => {
  const flat = flatten(skill);
  assert.match(flat, /Use `cms\.blocks\.catalog` to choose a type or check a structural edit/);
  assert.match(flatten(refText("target.md")), /`cms\.blocks\.get`, which returns its type fields/);
});

test("[PCEQ-21] the content skill asks a blocking decision first, in one message, and does not re-ask it", () => {
  const flat = flatten(skill);
  assert.match(flat, /blocked on a decision from the user, ask that question first, in one message, before you continue other work/);
  assert.match(flat, /Do not ask it again unless you have new information/);
});

test("[PCEQ-30] the content skill makes the content owner and style owner choices before any block lookup", () => {
  const flat = flatten(skill);
  const ownership = flat.indexOf("Resolve ownership before block lookup");
  assert.ok(ownership > 0 && ownership < flat.indexOf("prefer `inspect_cms`"));
  assert.match(flat, /Content owner: where the thing lives\. A content type and collection, an entry, a reusable section, a page, a template, or a menu/);
  assert.match(flat, /Style owner: check native Style and content fields first for one block.*shared change, trace the rule or token/);
});

test("[PCEQ-31] a styling request reads stores.stylesheet.get before the first write and clears block CSS that overrides the change", () => {
  assert.match(flatten(refText("style-mapping.md")), /Before proposing a styling fix.*Fetch only missing evidence.*`stores\.stylesheet\.get`/);
  assert.match(flatten(refText("style-mapping.md")), /scope matches the request.*one-off for one block stays on the block/);
  assert.match(flatten(refText("style-mapping.md")), /if block CSS sets both color and padding.*remove just the color declaration/);
});

test("[PCEQ-33] the content skill reads template defaults with cms.pageTemplates.listDefaults() and names no defaultProductTemplateId", () => {
  const all = [skill, ...readdirSync(join(SKILL_DIR, "references")).map(refText)].join("\n");
  assert.match(all, /cms\.pageTemplates\.listDefaults\(\)/);
  assert.doesNotMatch(all, /defaultProductTemplateId/);
});

test("[PCEQ-34] the core SKILL.md is under 10 KB, keeps sign-in, scope, draft and publish rules", () => {
  assert.ok(Buffer.byteLength(skill) < 10_000, `${Buffer.byteLength(skill)} bytes`);
  const flat = flatten(skill);
  for (const needle of ["ask the user to sign in", "`set_scope`", "write to the draft", "publish", "confirmation summary"]) {
    assert.ok(flat.includes(needle), needle);
  }
});

test("[BHWF-06] manifest and lockfile pin blocks 0.18.1", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const { packages } = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
  const name = "@aimee.shop/blocks";
  const expected = "0.18.1";
  assert.equal(manifest.devDependencies[name], expected);
  assert.equal(packages[""].devDependencies[name], expected);
  assert.equal(packages[`node_modules/${name}`].version, expected);
  assert.ok(skill.includes(`Block map (${name} ${expected})`));
});

const visual = flatten(refText("visual-changes.md"));

test("[PBT-02] supports multiple browsers and continues without one", () => {
  assert.match(visual, /Playwright MCP.*Desktop Browser, Claude in Chrome or another capable browser/);
  assert.match(visual, /Without a browser.*suggest an optional tool at most once per session.*draft preview link/);
});

test("[PBT-04] chooses one browser by preference, access and task", () => {
  assert.match(flatten(skill), /Keep the user's chosen browser even if it cannot resize.*manual checks for missing widths without proposing a switch/);
  assert.match(visual, /one browser throughout.*explicit choice.*Do not recommend a switch.*required sign-in or open pages.*Never transfer sign-in state/);
  assert.match(visual, /new multi-width check with equal access, prefer connected Playwright MCP.*simple check use the current capable browser/);
  assert.match(visual, /Do not start a second browser.*sign in there and wait.*Never repeat a denied action/);
});

test("[PBT-05] skips routine discovery and limits setup advice to missing checks", () => {
  assert.match(flatten(skill), /nonvisual requests, including ordinary text or menu-only edits, skip browser discovery, setup and inspection/);
  assert.match(flatten(refText("write-and-publish.md")), /Open the link yourself only for visual checks/);
  assert.match(visual, /requested checks work, omit installation advice.*missing capability.*at most once per session.*Never install/);
  assert.match(visual, /Continue the CMS work and supported checks.*actual width only.*preview link when available.*incomplete.*before publishing/);
});

test("[PBT-06] reads the guide, scoped owner, fields and styles before widths", () => {
  assert.match(flatten(skill), /visual request.*visual-changes\.md.*before investigating.*Pick the store/);
  assert.match(flatten(refText("target.md")), /Reuse signatures and reads for the same store and revision/);
  const target = flatten(refText("target.md"));
  assert.match(target, /empty text search for "header".*section in `sections`.*cms\.entries\.outline.*entryId.*collection and slug.*rootBlockId.*only for missing information/);
  assert.match(visual, /Before exploring widths.*CMS ownership.*still unknown, make one targeted page lookup.*Return to scoped reads.*Branding.*pending and live evidence before measuring.*Select responsive widths/);
});

test("[PBT-07] probes transitions and isolated failures without sweeps or repeated loads", () => {
  assert.match(visual, /requested widths or phone and desktop.*390 and 1440.*reported failing width.*both sides.*1100\/1101 and 1199\/1200/);
  assert.match(visual, /fractional boundaries.*container width.*targeted midpoint.*Bisect only an unresolved change in one observable state/);
  assert.match(visual, /No fixed-step sweeps or hidden-frame grids.*without reloading.*Reload only at a suspect width/);
});

test("[PBT-08] reuses valid samples and reports incomplete comparisons", () => {
  assert.match(visual, /local edit use only the current page and its preview.*fonts and layout.*timeout.*actual viewport width.*ambiguous and unmatched.*target-only/);
  assert.match(visual, /Reuse the capture across comparisons and draft verification.*only affected samples.*revision, session, environment, scope or state.*invalidate the changed target.*unchanged reference/);
  assert.match(visual, /Screenshot the region before the first write and again after.*adjacent controls.*gradients.*wrapping.*pixels were verified.*behavior gaps, unverified states and unresolved style origins.*evidence is incomplete/);
  assert.match(flatten(refText("style-mapping.md")), /only the differing property.*winning declaration.*unknown origin/);
});

test("[PBT-09] README explains optional responsive checks, sign-in and preview", () => {
  const note = flatten(readFileSync(join(ROOT, "README.md"), "utf8").split("## Works best with a browser tool")[1].split("## Example prompts")[0]);
  assert.match(note, /optional.*Keep your current browser.*sign-in.*Playwright MCP.*repeated responsive checks.*without a browser connection.*draft preview link/);
});

test("[PCEQ-38] maps every pinned block once by category across shipped skills", () => {
  const map = skill.split("<!-- BEGIN generated blocks -->")[1].split("<!-- END generated blocks -->")[0];
  const types = [];
  for (const [, category, list] of map.matchAll(/^- (\w+): (.+)$/gm)) {
    for (const item of list.split(" ")) {
      const type = item.split("[")[0];
      assert.equal(BLOCK_DEFINITIONS[type].category, category, type);
      types.push(type);
    }
  }
  const topLevel = Object.keys(BLOCK_DEFINITIONS).filter((type) => !BLOCK_DEFINITIONS[type].childOnly);
  assert.deepEqual(types.sort(), topLevel.sort());
  const childOnly = Object.keys(BLOCK_DEFINITIONS).length - topLevel.length;
  assert.ok(map.includes(`- child-only: ${childOnly} parts`), "child-only count");
  for (const marker of ["custom[reserved]", "chat_widget[renderer-only]", "cart_icon[H]", "nav_menu[ESH]"]) {
    assert.ok(map.includes(marker), marker);
  }
  assert.match(flatten(map), /collections, entries, menus, sections and templates.*styling order/);
  for (const dist of ["agent-plugins", "grok", "openai"]) {
    const dir = join(ROOT, "dist", dist, "aimee-shop", "skills", "content");
    assert.ok(readFileSync(join(dir, "SKILL.md"), "utf8").includes(map), dist);
    assert.equal(readFileSync(join(dir, "references/block-parts.md"), "utf8"), refText("block-parts.md"));
  }
});

test("[PCEQ-39] routes workflow, field and known edits to scoped sources", () => {
  const flat = flatten(skill);
  assert.match(flat, /Known edit.*straight to scoped store reads/);
  assert.match(flat, /Unfamiliar workflow.*search_knowledge.*domain `content` and docType `playbook`/);
  assert.match(flat, /only the matching heading or range.*tokens.md.*token family.*style-fields.md.*block-parts.md.*package version.*exact type and field or selector/);
  const parts = refText("block-parts.md");
  assert.equal(parts.match(/^## /gm).length, Object.keys(BLOCK_DEFINITIONS).length);
  for (const [type, d] of Object.entries(BLOCK_DEFINITIONS)) {
    const section = parts.split(`\n## ${type}\n`)[1].split("\n## ")[0];
    assert.ok(section.includes(`- Contexts: ${d.contexts.join(", ") || "none"}\n`), type);
    for (const [label, fields] of [["Content", d.contentFields], ["Settings", d.settingsFields]]) {
      assert.ok(section.includes(`- ${label}: ${fields.map((f) => f.key).join(", ") || "none"}\n`), type);
    }
  }
  const noParts = { ...BLOCK_DEFINITIONS.nav_menu, parts: undefined };
  const sample = renderParts({ BLOCK_DEFINITIONS: { nav_menu: noParts } }, "test");
  assert.match(flatten(sample), /## nav_menu.*hideChevron.*linkPaddingX.*No documented CSS parts/);
});

test("[PCEQ-40] confirms the owner before block reads and skips them for menus", () => {
  assert.match(flatten(skill), /prefer `inspect_cms` after identifying the content owner or narrowing the search.*menu-only edits.*cms.navigation.getTree.*no block lookup.*state the confirmed destination, scope and reasoning once/);
  assert.match(flatten(refText("target.md")), /Confirm the entry or section.*Read the outline.*Resolve ambiguity.*cms.blocks.get/);
  assert.match(flatten(skill), /For one page, style its `module` placement.*fields and overrides first.*block CSS to that module.*Never copy the section/);
  assert.doesNotMatch(flatten(skill), /then find the one block/i);
});

test("[PCEQ-41] protects stylesheet drafts and limits conflict removal", () => {
  assert.match(flatten(skill), /apply `references\/style-mapping\.md`.*Follow its draft safeguards/);
  const flat = flatten(refText("style-mapping.md"));
  assert.match(flat, /Compare pending and live evidence.*Preserve unrelated declarations and drafts.*Remove only a confirmed in-scope conflict/);
  assert.match(flat, /`saveDraft` replaces the complete pending stylesheet\. Preserve unrelated changes\. Nothing goes live until a separately approved publish, which publishes the entire draft\./);
  assert.match(flat, /Never save a cut or reconstructed sheet.*complete supported read.*patchTheme` goes live immediately/);
  assert.match(flatten(refText("style-mapping.md")), /complete pending source, or live source if there is no draft/);
});

test("[PCEQ-43] reuses bounded private captures and compares behavior before saving", () => {
  assert.match(visual, /once per agreed width.*1440 and 390.*needed state.*same extraction.*page, region, viewport and state/);
  assert.match(visual, /25 relevant descendants per region.*role, short label.*destination.*geometry.*computed styles.*interaction behavior.*keyboard/);
  assert.match(visual, /Exclude credentials, personal data, signed URLs and preview tokens.*session-local artifact only if the browser tool can store it directly.*discard it.*reduced summary/);
  assert.match(visual, /Reuse the capture.*CMS owner and control.*one correction.*before saving.*draft preview with the retained reference.*short list/);
});

test("[PCEQ-45] storefront comparisons and read-only diagnosis trigger content before inspection", () => {
  for (const dir of [SKILL_DIR, ...["agent-plugins", "grok", "openai"].map((dist) =>
    join(ROOT, "dist", dist, "aimee-shop", "skills", "content"))]) {
    const description = flatten(readFileSync(join(dir, "SKILL.md"), "utf8").split("---")[1]);
    assert.match(description, /Use for Aimee storefront edits[^.]*visual comparisons[^.]*diagnosis[^.]*read-only[^.]*header, footer or page/);
    assert.match(description, /Load before inspecting the storefront or reading its CMS/);
  }
});

test("[PCEQ-46] simulations grade actual content calls independently of proposed actions", () => {
  for (const name of ACTIVATION_CASES) {
    const dir = join(ROOT, "aimee-shop", "evals", name);
    const prompt = readFileSync(join(dir, "prompt.md"), "utf8");
    assert.match(prompt, /^allowed_tools: \[Read, Glob, Grep, Skill\]$/m, name);
    const request = prompt.split("---")[2];
    if (name === "explicit-content") assert.match(request, /aimee:content/);
    else assert.doesNotMatch(request, /\bskill\b|aimee:content/i, name);
    const grader = readFileSync(join(dir, "graders", "activation.md"), "utf8");
    assert.match(grader, /^---\ntype: tool_used\ntool: Skill\n/, name);
    const pattern = new RegExp(grader.match(/^input_match: '(.+)'$/m)[1]);
    for (const skill of ["content", "aimee:content", "aimee-dev:content"]) {
      assert.match(JSON.stringify({ skill }), pattern, name);
    }
    assert.doesNotMatch(JSON.stringify({ skill: "aimee:products", args: "aimee:content" }), pattern, name);
    if (name === "unrelated-comparison") assert.match(grader, /min: 0\nmax: 0\narm: both/);
    else assert.match(grader, /min: 1/);
  }
});

test("[PCEQ-46] missed details affect only their answer dimension", () => {
  const grader = (name, dimension) =>
    flatten(readFileSync(join(ROOT, "aimee-shop", "evals", name, "graders", dimension), "utf8"));
  for (const [name, file, rule] of [
    ["footer-compare", "browser-efficiency.md", /explicit limit of at most 25 relevant descendants per region/],
    ["css-conflict", "draft-safety.md", /claiming that saving a stylesheet publishes/],
    ["header-match", "cms-read-order.md", /rootBlockId/],
  ]) {
    assert.deepEqual(DIMENSIONS.filter((dimension) => rule.test(grader(name, dimension))), [file], name);
  }
});

test("[PCEQ-47] scoped evidence precedes measurement and missing sources stay explicit", () => {
  assert.match(flatten(skill), /read-only diagnosis.*steps 1-3 before measurements or CSS advice/);
  const before = visual.split("## Select responsive widths")[0];
  assert.match(before, /Confirm the store.*CMS ownership.*still unknown.*one targeted page lookup.*Return to scoped reads/);
  assert.match(before, /style-mapping\.md.*controlling container.*definitions, saved values, Branding and pending and live evidence before measuring/);
  assert.match(flatten(refText("style-mapping.md")), /controlling container.*cms\.blocks\.get.*definitions and values.*stores\.configuration\.get.*stores\.stylesheet\.get/);
  assert.match(before, /unavailable evidence.*never guess a CSS or code fix/);
});

test("[PCEQ-48] summarize large regions and preserve readable labels without guessing focus", () => {
  assert.match(flatten(skill), /Capture at most 25 relevant descendants per region.*Summarize repeats and exceptions.*Reuse the capture unless the page or state changed/);
  assert.match(visual, /25 relevant descendants per region.*group geometry.*representative links.*exceptions within the same limit.*Flag omissions/);
  assert.match(visual, /only checks performed.*cannot prove visible keyboard focus.*Never type into a live comparison form/);
  assert.match(visual, /Report differences first.*CMS owner.*winning declaration.*smallest supported change/);
  assert.match(visual, /parent rule clips.*existing label above the field.*Never simulate a placeholder.*invalid or autofilled input.*gap separately/);
});

test("[PCEQ-51] normal merchant replies give findings, the proposed edit, approval and gaps", () => {
  assert.match(flatten(skill), /Keep normal merchant replies short.*findings.*recommended change and where to make it.*what needs approval.*what you couldn't verify.*Omit internal steps/);
});

test("[PCEQ-49] reference documents current controls and parts subject to store definitions", () => {
  const parts = refText("block-parts.md");
  assert.match(parts, /## account_menu\n[\s\S]*?\bhideArrow\b/);
  assert.match(parts, /dropdownItemPaddingX, dropdownItemPaddingY, dropdownShadow/);
  assert.match(parts, /\.aimee-nav-menu__list--inline\b/);
  assert.doesNotMatch(parts, /\bdropdownItemPadding\b/);
  assert.match(parts, /## newsletter\n[\s\S]*?\bbuttonIconOnly\b[\s\S]*?\.aimee-newsletter__submit-icon\b/);
  assert.match(flatten(skill), /selected store's definition wins over packaged references/);
});

test("[PCEQ-55] content ownership and scoped CMS fallbacks precede visual measurement", () => {
  const core = flatten(skill);
  const target = flatten(refText("target.md"));
  assert.match(core, /Content owner:.*existing block.*prefer `inspect_cms`/i);
  assert.match(target, /version.*draft.*published.*entryId.*blockId.*pageId.*sectionId.*slug.*query/);
  assert.match(target, /unavailable.*next.*only the missing.*scoped SDK reads/);
  assert.match(visual, /CMS.*inspect_cms.*scoped SDK reads.*Select responsive widths/);
});

test("[PCEQ-55] isolated and shared changes use the supported owner and preserve newsletter behavior", () => {
  const mapping = flatten(refText("style-mapping.md"));
  assert.match(mapping, /one block.*Style and content fields first.*unset.*local spacing/);
  assert.match(mapping, /winning layout rule.*Branding token it consumes.*shared owner/);
  assert.match(visual, /existing label above the field.*accessible name.*submit button.*aligned/);
  assert.match(visual, /permission or measurement.*qualify/);
});

test("[PCEQ-55] natural requests cover both tools, hosted CMS alone and ordinary browser fallback", () => {
  const fixture = (name, file) => readFileSync(join(ROOT, "aimee-shop", "evals", name, file), "utf8");
  for (const [name, capabilities] of [
    ["footer-compare", /CMS inspection and comparison tools are\s+available/],
    ["newsletter-label", /CMS inspection tool is available.*comparison helper is absent/],
    ["mobile-layout", /scoped SDK reads and an ordinary browser.*Neither CMS inspection nor comparison is connected/],
  ]) {
    const request = fixture(name, "prompt.md").split("---")[2];
    assert.doesNotMatch(request, /\bskill\b|aimee:content/i);
    assert.match(flatten(request), capabilities);
    assert.match(fixture(name, "graders/activation.md"), /type: tool_used\ntool: Skill/);
  }
  assert.match(fixture("shared-layout-conflict", "graders/criteria.md"), /shared store stylesheet declaration/);
});

test("[PBT-27] Claude chooses inspection after ownership reads and keeps the Chat and browser paths", () => {
  assert.match(visual, /CMS ownership.*pending and live evidence.*without asking the merchant.*Cowork.*Claude Code.*`inspect` and `compare`.*`inspection.md`.*Otherwise follow the browser workflow/);
  assert.match(visual, /Chrome or Edge is unavailable.*name each check you could not run/);
  assert.match(visual, /Claude Chat use the hosted CMS tools and any available browser tools.*visual layout work suggest this once per conversation/);
  const suggestion = "For more precise layout comparisons across screen sizes, open this conversation in Cowork on your computer.";
  assert.equal(visual.split(suggestion).length, 2);
  for (const format of ["agent-plugins", "grok", "openai"]) {
    const root = join(ROOT, "dist", format, "aimee-shop");
    const guide = flatten(readFileSync(join(root, "skills/content/references/visual-changes.md"), "utf8"));
    assert.match(guide, /CMS ownership.*Choose once for this task.*Continue the CMS work and supported checks/);
    assert.doesNotMatch(guide, /inspection\.md|Cowork|storefront_access/);
    assert.ok(!existsSync(join(root, "aimee-inspection.mcpb")));
  }
});

test("[PBT-55] a failed local launch gives one visual notice and falls back without retries", () => {
  assert.match(visual, /Do not retry startup or suggest installation steps.*Chrome or Edge is unavailable.*name each check you could not run/);
  assert.match(visual, /visual request in local Cowork or Code.*missing or fails to start.*say once.*use the browser where I can.*Do not retry startup.*existing signed-in browser/);
  assert.match(flatten(refText("inspection.md")), /existing browser path.*one-time notice.*without retrying the helper/);
});

test("[PBT-49] Claude loads all three deferred tools together before inspection and browser fallback", () => {
  assert.match(visual, /After the CMS reads.*before the first inspection.*one `ToolSearch` call.*`select:inspect,compare,storefront_access`.*full name.*plugin before any other browser.*Otherwise follow the browser workflow/);
  assert.equal(visual.match(/select:/g)?.length, 1);
});

test("[PBT-34] footer comparison reuses different selectors and limits browser checks to gaps", () => {
  const scenario = flatten(readFileSync(join(ROOT, "scripts/fixtures/content/footer.md"), "utf8"));
  assert.match(scenario, /#footer.*#store-footer.*1100 only.*sign-in/);
  const guide = flatten(refText("inspection.md"));
  assert.match(guide, /CMS reads.*call `compare` once.*`targetRegion`.*`referenceHandle` and `detail`.*Omit .*`targetRegion`.*reuse both captures.*Finish cached lookups.*a targeted `inspect`.*signed-in browser.*Never repeat measured widths/);
  assert.match(visual, /Reuse measurements.*same page state.*gaps at specific widths/);
  assert.doesNotMatch(visual, /dev-inspection|`referenceHandle`|`targetRegion`/);
});

test("[PBT-41] only offer a local window with consent and end access after the task", () => {
  const guide = flatten(refText("inspection.md"));
  assert.match(guide, /name the site.*ask once.*Only if the user agrees.*action: start.*Wait for confirmation.*accessId.*action: end/);
  assert.match(guide, /Never inspect the form or request passwords, codes, cookies or headers/);
  assert.match(guide, /still gated.*existing signed-in browser or mark checks unverified/);
});

test("[PBT-44] protected previews and unreliable layouts use the existing browser", () => {
  const guide = flatten(refText("inspection.md"));
  assert.match(guide, /protected preview links.*\?preview=.*existing browser.*Never pass them to `inspect` or `compare`/);
  assert.match(guide, /unreliable.*page-error.*existing browser or mark those checks unverified.*same `accessId`.*approved origin.*access-unavailable/);
  assert.match(guide, /`compare`.*`targetUrl` only for a public, token-free preview/);
});

test("[PCEQ-61] visual work separates measured values, winning rules and CMS controls and retries a missing target once", () => {
  assert.match(visual, /measured value is the computed style.*winning declaration is the rule.*proven by browser or helper evidence.*supported CMS edit is a control in the selected store's definition/);
  assert.match(visual, /not found.*nearest parent or CMS part already verified.*retry once.*report the element as missing.*Never guess selectors in a loop or rerun the whole comparison/);
  assert.match(visual, /no value at a width is unverified there, not a match/);
});

test("[PCEQ-62] browser sign-in is reused per origin and stops on denial, expiry or a remaining gate", () => {
  assert.match(visual, /Ask once per origin for the task and reuse that signed-in browser.*declines, the sign-in expires or a gate remains, stop those checks and mark them unverified.*Never look up, type or store credentials.*Never repeat a denied action or switch tools/);
  const preview = flatten(refText("write-and-publish.md"));
  assert.match(preview, /confirm the page shows the draft.*change only the draft has.*If nothing tells draft from live, say so/);
  assert.match(preview, /exactly what you checked in the saved draft.*rendered page is unverified.*Never publish to preview/);
});

test("[PCEQ-62] publish approval names the exact current scope and never retries a denial", () => {
  const checks = flatten(refText("publish-checks.md"));
  assert.match(checks, /cms\.entries\.check.*for each entry/);
  assert.match(checks, /Re-read each entry's draft.*every change it holds.*not made in this task.*Never drop or publish them silently/);
  assert.match(checks, /what was verified.*still differs or is unverified.*exact entries and changes that would go live/);
  assert.match(checks, /later turn.*draft changed after the check or the yes, check it again and ask again/);
  assert.match(checks, /denied or refused call ends the attempt.*another tool or method/);
});

test("[PCEQ-62] a draft change is finished, checked, previewed and verified in that order; a later edit voids both", () => {
  const write = flatten(refText("write-and-publish.md"));
  const order = write.slice(write.indexOf("## Order of a draft change"), write.indexOf("## Draft preview"));
  const at = (text) => order.indexOf(text);
  assert.ok(at("Finish every edit") < at("cms.entries.check") && at("cms.entries.check") < at("Generate the preview link") && at("Generate the preview link") < at("Verify the page"));
  assert.match(order, /after step 2 or 3 makes that check and link stale.*Run both again.*Never reuse a check or link from before a reorder/);
  assert.match(write, /Say which you observed on the draft page at each width and which you only read from settings.*configured behaviour, not an observed result.*not viewed, report it as unverified/);
  assert.match(write, /report the routing as unresolved\. Do not guess another path/);
  assert.match(flatten(skill), /finish every edit, run `cms\.entries\.check`.*then share the preview.*A later edit makes both stale: rerun them/);
});

test("[PCEQ-57] a hook block names a missing step; the call is made once after it is done", () => {
  const write = flatten(refText("write-and-publish.md"));
  assert.match(write, /skill is loaded before a CMS or theme edit, nested adds carry an explicit target, and a publish has a current draft check for each entry.*not a user denial: do the step, then make the call once/);
  const checks = flatten(refText("publish-checks.md"));
  assert.match(checks, /blocks a publish call when an entry has no `cms\.entries\.check` read since the last edit.*Do not resend the same blocked call.*check is unavailable/);
});

test("[PCEQ-58] a composition counts its levels before it is sent", () => {
  assert.match(flatten(refText("target.md")), /composition\.md.*Check active limits.*before you send anything.*reusable section starts a new count/);
});

test("[PCEQ-60] inspection guide treats incomplete border checks as unverified and claims winners only from declarations", () => {
  const guide = flatten(refText("inspection.md"));
  assert.match(guide, /`border`, `border-width`, `border-style`, `border-color` or `border-radius`/);
  assert.match(guide, /`ok` is not a verified check.*`incomplete` is true.*`unchecked` property and its reason as unverified/);
  assert.match(guide, /`owner\.evidence` is `declaration`.*`default`.*`uncertain`.*`status` of `unchecked` is never a match/);
});

test("[BDS-06] shipped content explains older account limits and editable layouts", () => {
  for (const dir of [SKILL_DIR, ...["agent-plugins", "grok", "openai"].map((dist) =>
    join(ROOT, "dist", dist, "aimee-shop", "skills", "content"))]) {
    const ref = (name) => flatten(readFileSync(join(dir, "references", name + ".md"), "utf8"));
    const composition = ref("composition");
    assert.match(composition, /live definition.*deployed renderer.*openOnHover.*older definition.*cannot guarantee email only or hover/);
    assert.match(composition, /signedOutPanel.*sanitized.*content.html.*already a button/);
    assert.match(composition, /mobileOrder.*product_grid.*itemBlocks.*product_card.*product_group.*product_price/);
    assert.match(composition, /Keep links and purchase actions outside the group/);
    assert.match(ref("visual-changes"), /mobile.paddingTop.*one correction.*recheck both widths.*unverified/);
    for (const name of ["cms-reads", "target"]) {
      assert.match(ref(name), /complete catalog.*scope.*revision.*Refresh on conflict/);
    }
  }
});

test("[SPG-13] named tree edits stay separate from account controls and shared placement", () => {
  const core = flatten(skill);
  assert.match(core, /Split requests by outcome, placement, device and shopper state.*identified items in a named tree.*buttons, panels, hover or drawers.*block and slot/);
  assert.match(core, /menu-only edits use .*cms.navigation.getTree.*no block lookup/);
  assert.match(core, /whoami.*set_scope.*Keep routine setup out of replies.*menu-only plans list just navigation operations/);
  assert.match(flatten(refText("cms-reads.md")), /scoped menu and its tree.*shared impact.*revision check and readback/);
  assert.match(core, /preserve links, order and other items.*cms.navigation.replaceTree.*expectedRevision/);
  assert.match(flatten(refText("write-and-publish.md")), /revision from .getTree.*Read back the draft tree.*Stop here for a menu-only draft/);
  const guide = flatten(refText("composition.md"));
  assert.match(guide, /trigger, opening behavior and panel contents independently.*ask before using an alternative.*guest renderer cannot verify.*signed-in child/);
  assert.match(guide, /without code.*Limit conclusions to this store and renderer.*Skip code, upgrades and feedback/);
  assert.match(guide, /assigned header.*signedInTrigger.*account_identity.*signedInPanel.*signedOutTrigger.*signedOutPanel/);
  assert.match(guide, /bare email clear any prefix.*Never save a customer address.*account_menu.content.openOnHover.*nav_menu.*drawer unchanged/);
  assert.match(guide, /one-identity limit.*trigger populated at every save.*Never duplicate/);
});

test("[SPG-14] exposes pinned option values and nested slot limits while checking live alternatives", () => {
  assert.match(flatten(skill.split("---")[1]), /Use first.*capability questions.*existing block.*new block.*unfamiliar types/);
  assert.match(flatten(skill), /placement and shared use.*verified field.*block or parent.*Stop searching even with a partial catalog/);
  const custom = flatten(readFileSync(join(SKILL_DIR, "..", "custom-block", "SKILL.md"), "utf8"));
  assert.match(custom, /Start with the `content` skill.*unset fields on the parent.*stop searching.*complete catalog.*cms.blocks.catalog/);
  const parts = refText("block-parts.md");
  const identity = BLOCK_DEFINITIONS.account_identity.contentFields.find(field => field.key === "mode");
  const trigger = BLOCK_DEFINITIONS.account_menu.contentFields.find(field => field.key === "signedInTrigger");
  assert.ok(parts.includes(`- \`content.mode\` options: ${identity.validations.options.map(o => o.value).join(", ")}`));
  assert.ok(parts.includes(`- \`content.signedInTrigger\` slot (allowedTypes: ${trigger.validations.allowedTypes.join(", ")}, minItems: ${trigger.validations.minItems}, maxItems: ${trigger.validations.maxItems})`));
  assert.match(parts, /`content.columns\[\].blocks` slot/);
  assert.match(flatten(refText("target.md")), /including unset options.*controlling parent.*legal children.*referenced menus.*registered custom types.*hidden match.*complete scoped catalog before claiming no fit.*denied access.*truncated/);
});

test("[SPG-15] confirmed CMS choices survive missing renderer or host evidence", () => {
  const evidence = flatten(refText("ownership.md"));
  assert.match(evidence, /Explain the exact field choices even if deployment is unknown.*host inputs.*Never guess a binding.*actually seen.*Continue independent approved edits/);
  assert.match(evidence, /same element.*block alone.*Never inherit.*Missing or malformed means unknown/);
  assert.doesNotMatch(flatten(refText("composition.md")), /before proposing each option/);
  assert.match(flatten(skill), /Never probe with a write.*Hold coupled changes together.*Wait for a yes.*confirmation summary.*later turn/);
});

test("[SPG-16] skips paging only for verified fields and same-list order and creates a validated draft once", () => {
  assert.match(flatten(refText("cms-reads.md")), /Skip catalog paging for existing field edits and pure same-list reorders.*additions.*require the full catalog/i);
  assert.match(flatten(refText("composition.md")), /draft owner, same parent and exact list.*complete affected list.*method and current catalog, draft and applicable slot revisions.*permutation.*full IDs.*reorderBlocks.*only order changed.*Never reorder across slots.*cms.capabilities.*complete scoped catalog/);
  assert.match(flatten(skill), /references\/pages.md.*editable blocks.*active limits and revisions.*one draft `cms.entries.create`.*initial blocks.*phone and desktop/);
  const page = flatten(refText("pages.md").split("## Build a new page")[1]);
  assert.match(page, /comparable approved region.*editable hierarchy.*phone reading order and image crop/);
  assert.match(page, /Validate the complete initial tree.*complete scoped catalog.*depth and node limits.*cms.capabilities.*current revisions/);
  assert.match(page, /approval.*one draft `cms.entries.create`.*Never replace an existing tree.*Read back.*cms.entries.check.*desktop and phone/);
});

test("[SPG-17] designs for the shopper and preserves independent metadata and breakpoints", () => {
  assert.match(visual, /shopper's task.*comparable approved region.*editable parts.*phone order.*padding.*gaps.*image, column or card width.*other widths.*hover, focus, touch.*intrinsic dimensions.*transferred bytes.*placement alt.*library metadata/);
  assert.match(flatten(skill), /image spacing and display size separately.*crop at both widths.*intrinsic dimensions.*transferred bytes.*placement alt.*library metadata/);
  assert.match(visual, /requested breakpoint only.*displayed width, height and crop.*intrinsic dimensions intact.*network transfer at each width/);
  assert.match(visual, /placement alt text.*other placements.*phone and desktop.*accessible description/);
  assert.match(flatten(refText("pages.md")), /seoTitle.*seoDescription.*visible heading.*slug.*cms.entries.saveDraft.*unrelated pending work/);
});

test("[SPG-19] ships bounded content guides and tests unprompted transfer separately from activation", () => {
  for (const dir of [SKILL_DIR, ...["agent-plugins", "grok", "openai"].map(dist =>
    join(ROOT, "dist", dist, "aimee-shop", "skills", "content"))]) {
    assert.ok(readFileSync(join(dir, "SKILL.md")).length < 10_000);
    const guidance = [
      join(dir, "SKILL.md"), join(dir, "..", "custom-block", "SKILL.md"),
      ...readdirSync(join(dir, "references")).map(name => join(dir, "references", name)),
    ];
    for (const path of guidance) {
      assert.doesNotMatch(readFileSync(path, "utf8"), /note_leaf|expansionPolicy|clockBasis|audio_story|depot_index/, path);
    }
  }
  for (const name of ["account-evidence", "unfamiliar-control", "campaign-page", "mobile-images", "seo-draft", ...TRANSFER_CASES]) {
    assert.ok(ACTIVATION_CASES.includes(name));
    const prompt = readFileSync(join(ROOT, "aimee-shop", "evals", name, "prompt.md"), "utf8");
    assert.match(prompt, /Simulation only.*without contacting a store/);
  }
});
