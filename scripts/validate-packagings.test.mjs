import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PLUGIN_SCHEMA,
  MCP_SCHEMA,
  validateJsonSchema,
  validateOpenAiInterface,
  assertHostedMcp,
  findDuplicateSkills,
  findMissingSource,
  scanPrivateContent,
  scanSecretHandling,
  scanStaleOnboarding,
  findBrokenSkillRefs,
  scanSourceSkillSafety,
  validateCursorManifest,
  HOSTED_MCP_URL,
} from "./validate-packagings.mjs";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "packagings");
const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");

test("invalid-schema fixture fails plugin and mcp schema checks", () => {
  const plugin = JSON.parse(readFileSync(join(FIX, "invalid-schema", "plugin.json"), "utf8"));
  const mcp = JSON.parse(readFileSync(join(FIX, "invalid-schema", "mcp.json"), "utf8"));
  const pluginErrors = validateJsonSchema(PLUGIN_SCHEMA, plugin);
  const mcpErrors = validateJsonSchema(MCP_SCHEMA, mcp);
  assert.ok(pluginErrors.some((e) => /\$schema|unexpected property/.test(e)));
  assert.ok(mcpErrors.some((e) => /\$schema|oneOf|unexpected/.test(e)));
  const hosted = assertHostedMcp(mcp, "mcp.json", { requireSchema: true, type: "streamable-http" });
  assert.ok(hosted.length > 0);
});

test("missing-source fixture flags generated skills absent from source", () => {
  const errors = findMissingSource(
    join(FIX, "missing-source", "generated", "skills"),
    join(FIX, "missing-source", "source", "skills"),
  );
  assert.ok(errors.some((e) => e.includes("orphan")));
});

test("duplicate-skill fixture flags shared frontmatter names", () => {
  const errors = findDuplicateSkills(join(FIX, "duplicate-skill", "skills"));
  assert.ok(errors.some((e) => /duplicate skill name setup/.test(e)));
});

test("private-content fixture flags gitlab hosts", () => {
  const text = readFileSync(join(FIX, "private-content", "SKILL.md"), "utf8");
  const hits = scanPrivateContent(text, "SKILL.md");
  assert.ok(hits.some((h) => h.includes("gitlab-url")));
});

test("secret-handling fixture flags public api key and paste-into-prompt", () => {
  const text = readFileSync(join(FIX, "secret-handling", "SKILL.md"), "utf8");
  const hits = scanSecretHandling(text, "SKILL.md");
  assert.ok(hits.some((h) => h.includes("public-api-key")));
  assert.ok(hits.some((h) => h.includes("paste-into-prompt")));
});

test("stale-onboarding fixture flags NPM_TOKEN and private starter", () => {
  const text = readFileSync(join(FIX, "stale-onboarding", "SKILL.md"), "utf8");
  const hits = scanStaleOnboarding(text, "SKILL.md");
  assert.ok(hits.some((h) => h.includes("NPM_TOKEN")));
  assert.ok(hits.some((h) => h.includes("private-starter")));
});

test("source skill cross-references name existing skills", () => {
  const errors = findBrokenSkillRefs(join(dirname(fileURLToPath(import.meta.url)), "..", "aimee-shop", "skills"));
  assert.deepEqual(errors, []);
});

test("source skills pass secret-handling and stale-onboarding scans", () => {
  const errors = scanSourceSkillSafety(join(dirname(fileURLToPath(import.meta.url)), "..", "aimee-shop", "skills"));
  assert.deepEqual(errors, []);
});

test("secret-handling allows a do-not-paste prohibition", () => {
  const hits = scanSecretHandling(
    "Do not paste the API key into the prompt.\nKeep AIMEE_API_KEY server-only.",
    "ok.md",
  );
  assert.equal(hits.length, 0);
});

test("private-content flags reconstructed old brand", () => {
  const brand = "Z-i-f-t-r".replace(/-/g, "");
  const hits = scanPrivateContent(`do not revive ${brand}`, "x.md");
  assert.ok(hits.some((h) => h.includes("old-brand")));
});

test("openai interface rejects unknown category and non-aimee legal urls", () => {
  const errors = validateOpenAiInterface({
    displayName: "Aimee",
    shortDescription: "Store skills",
    longDescription: "Agent-assisted storefront work.",
    developerName: "Aimee",
    category: "Widgets",
    websiteURL: "https://example.com",
    privacyPolicyURL: "https://aimee.shop/privacy",
    termsOfServiceURL: "https://aimee.shop/terms",
    logo: "assets/logo.png",
  });
  assert.ok(errors.some((e) => /category/.test(e)));
  assert.ok(errors.some((e) => /websiteURL/.test(e)));
  assert.ok(errors.some((e) => /logo/.test(e)));
});

test("hosted mcp url must stay pinned", () => {
  const errors = assertHostedMcp(
    {
      $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
      mcpServers: {
        aimee: {
          type: "streamable-http",
          url: HOSTED_MCP_URL,
        },
      },
    },
    "mcp.json",
    { requireSchema: true, type: "streamable-http" },
  );
  assert.deepEqual(errors, []);
});

test("cursor manifest rejects undocumented fields and a missing logo", () => {
  const errors = validateCursorManifest(
    {
      name: "aimee",
      displayName: "Aimee",
      logo: "aimee-shop/assets/missing.png",
      skills: "./dist/agent-plugins/aimee-shop/skills/",
      mcpServers: "./dist/agent-plugins/aimee-shop/mcp.json",
    },
    REPO,
  );
  assert.ok(errors.some((e) => /displayName/.test(e)));
  assert.ok(errors.some((e) => /logo/.test(e)));
  assert.ok(!errors.some((e) => /skills|mcpServers/.test(e)));
});

const SOURCE = join(REPO, "aimee-shop");
const readSource = (...parts) => readFileSync(join(SOURCE, ...parts), "utf8");
// Collapses wrapped Markdown lines so phrases can be matched.
const flat = (text) => text.replace(/\s+/g, " ");
const contentSkill = () => flat(readSource("skills", "content", "SKILL.md"));
const customBlockSkill = () => flat(readSource("skills", "custom-block", "SKILL.md"));

test("[CMSF-01] content skill description names what it triggers on", () => {
  const description = contentSkill().split("---")[1];
  for (const word of ["pages", "sections", "product pages", "menus", "footer", "titles", "redirects", "layout", "styling"]) {
    assert.ok(description.includes(word), word);
  }
});

test("[CMSF-02] content skill reads the CMS before it writes", () => {
  const skill = contentSkill();
  const propose = skill.indexOf("## 4. Make the CMS change");
  assert.ok(propose > 0);
  for (const read of ["cms.contentTypes.list", "cms.entries.get", "product-templates", "cms.navigation.getTree", "themeSettings"]) {
    const at = skill.indexOf(read);
    assert.ok(at > 0 && at < propose, read);
  }
});

test("[CMSF-03] content skill distinguishes a custom component, code work and a platform request", () => {
  const skill = contentSkill();
  assert.match(skill, /Propose a new custom type.*editor-placeable component.*who will build and deploy it/);
  assert.match(skill, /Code \(storefront repo\): layout or spacing beyond CMS and Branding controls/);
  assert.match(skill, /Name the missing block, field or option/);
  assert.match(skill, /request for the Aimee team/);
  assert.match(skill, /do not ask the user to connect or edit their storefront repo/);
});

test("[CMSF-04] content skill carries the CMS, code and platform gap list", () => {
  const list = contentSkill().split("## 3. CMS vs code")[1].split("## 4.")[0];
  const [cms, rest] = list.split("- Code (storefront repo):");
  const [code, gap] = rest.split("- Platform gap:");
  for (const item of ["product page templates", "footer entry", "promo bar", "redirects", "SEO titles", "branding"]) {
    assert.ok(cms.includes(item), item);
  }
  assert.match(cms, /Promo Banner blocks in an optional section assigned above navigation where the storefront supports that placement/);
  assert.match(cms, /If assignment is not supported, check which CMS entry the current storefront reads/);
  for (const item of ["routes that are not CMS pages", "message files", "checkout and account flows", "analytics, consent and A/B testing"]) {
    assert.ok(code.includes(item), item);
  }
  assert.ok(gap.includes("CMS capability that a custom block cannot supply"));
});

test("[CMSF-05] code reviewer flags hardcoded content and names the CMS place", () => {
  const agent = flat(readSource("agents", "aimee-code-reviewer.md"));
  assert.match(agent, /Content in code:.*name the CMS place it belongs/);
  for (const place of ["CMS entry", "footer menu", "footer entry", "product page template"]) {
    assert.ok(agent.includes(place), place);
  }
  assert.match(agent, /Promo Banner block in the optional section assigned above navigation where supported/);
});

test("[CMSF-07] setup, build-storefront and products point to the content skill", () => {
  for (const skill of ["setup", "build-storefront", "products"]) {
    assert.ok(readSource("skills", skill, "SKILL.md").includes("`/aimee:content`"), skill);
  }
});

function assertInOrder(text, phrases) {
  let cursor = 0;
  for (const phrase of phrases) {
    const start = text.indexOf(phrase, cursor);
    assert.notEqual(start, -1, `Missing or out of order: ${phrase}`);
    cursor = start + phrase.length;
  }
}

test("[CBLK-09] content chooses reuse and placement before a new block or page code", () => {
  const skill = contentSkill().split("## 3. CMS vs code")[1].split("- CMS (store data")[0];
  assert.match(skill, /Tell the user which option you chose and why, including the block type and its destination/);
  assertInOrder(skill, [
    "reusable section for shared content",
    "product template for a product page layout", "page for a one-off",
    "cms.blocks.catalog", "Prefer a built-in or a clean composition",
    "Reuse a registered custom type", "Propose a new custom type",
    "none of the above fits", "/aimee:custom-block",
  ]);
});

test("[CBLK-10] custom-block checks for reuse before defining, deploying, uploading and placing", () => {
  const skill = customBlockSkill().split("---").at(-1);
  assertInOrder(skill, [
    "cms.blocks.catalog", "sdk_read", "If an existing block fits, stop here",
    "definition and component together in the storefront repo", "defineCustomBlock",
    "starting with `custom:`", "BlockRenderer.components", "keyed by the exact type",
    "before uploading the definition", "cms.blocks.publish",
    "Wait for the user's confirmation", "call `cms.blocks.publish` via `sdk_write`",
    "Content > Blocks", "Upload definitions", "pick the block",
    "reusable section", "product template", "page for a one-off",
  ]);
  for (const kind of ["short_text", "long_text", "rich_text", "number", "boolean", "date",
    "datetime", "url", "select", "asset_reference", "content_reference", "product_reference", "repeater"]) {
    assert.ok(skill.includes(`\`${kind}\``), kind);
  }
});

test("[CBG-01] both skills exhaust the scoped catalog and handle hidden or unavailable matches", () => {
  const content = contentSkill();
  const custom = customBlockSkill();
  for (const skill of [content, custom]) {
    assertInOrder(skill.toLowerCase(), [
      "cms.blocks.catalog", "catalog_cursor", "top-level", "on the same store until there is no next cursor",
      "concatenate the decoded `fragment` strings", "in order", "parse the combined JSON",
      "full Content > Blocks catalog",
    ].map((phrase) => phrase.toLowerCase()));
    assert.match(skill, /(?:partial catalog is not empty|Do not treat a partial or unavailable catalog as empty)/);
    assert.match(skill, /hidden match is not selectable/);
    assert.match(skill, /(?:not create a duplicate|not a duplicate)/);
    assert.match(skill, /https:\/\/docs\.aimee\.shop\/docs\/sdk\/content\/blocks/);
  }
  assert.match(content, /Check that the authorable fields, behavior, CMS placement and deployed storefront renderer fit/);
  assert.match(content, /do not conclude there is no match or propose a new type on that basis/);
  assert.match(custom, /If neither gives you a complete catalog, say what you could not verify and stop/);
});

const blockChoiceFixtures = [
  {
    request: "Show the same FAQ on three product pages",
    guidance: ["`accordion`", "reusable section", "maintain one copy"],
  },
  {
    request: "Make the landing page button open a video",
    guidance: ["`cta`", "`action: video`", "on that page", "deployed renderer supports"],
  },
  {
    request: "Let editors set the end time on a sale countdown",
    guidance: ["registered and rendered `custom:countdown`", "sale page or shared section",
      "If no suitable type fits", "developer builds and deploys", "editor-supplied datetime"],
  },
  {
    request: "Change what happens when a shopper submits checkout",
    guidance: ["storefront code", "not a CMS block", "to the developer"],
  },
  {
    request: "Add a publishing approval step the CMS does not support",
    guidance: ["platform gap", "ask Aimee for the missing workflow", "rather than building a block"],
  },
];

test("[CBG-02] storefront examples route five requests to the right type, placement or owner", () => {
  const examples = contentSkill().split("Examples (check the target store before acting): ")[1].split(" ## 4.")[0];
  for (const { request, guidance } of blockChoiceFixtures) {
    const example = examples.split(" - ").find((line) => line.includes(`"${request}"`));
    assert.ok(example, request);
    assertInOrder(example, guidance);
  }
  assertInOrder(contentSkill(), [
    "Reuse a registered custom type", "built-ins do not fit", "existing schema and deployed renderer do",
    "map and deploy that type rather than registering a copy", "Propose a new custom type",
    "Name the missing behavior or data shape", "who will build and deploy it",
  ]);
});

test("[CBG-03] custom block guidance separates deployment, schema, visibility and placement", () => {
  const skill = customBlockSkill();
  assertInOrder(skill, [
    "If you lack access", "hand off the proposed type", "Do not upload a definition or place an instance",
    "https://docs.aimee.shop/docs/guides/custom-blocks", "@aimee.shop/blocks/definitions",
    "stable name starting with `custom:` and a nonempty suffix",
    "BlockRenderer.components", "[countdownDefinition.type]: Countdown",
    "Deploy the storefront component and mapping before uploading the definition",
    "## 3. Upload definitions, not code", "Once the storefront deploy is live",
    "Wait for the user's confirmation", "cms.blocks.publish` via `sdk_write",
    "Upload only the schema, never the component source or scripts",
    "## 4. Change picker visibility only if needed",
    "does not remove or stop rendering existing instances or create a schema version",
    "get explicit approval before changing visibility",
    "cms.blocks.setHidden", "`hidden: false` to show it", "`hidden: true` to hide it",
    "Show in picker or Hide from picker", "## 5. Place the registered type",
    "separate approval for placement and publishing", "not approval to add an instance",
    "Preview the authored content and verify it renders on the storefront",
  ]);
});
