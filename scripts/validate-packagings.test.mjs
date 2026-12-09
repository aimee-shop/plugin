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

test("[CMSF-03] content skill names the gap as a platform request, not repo work", () => {
  const skill = contentSkill();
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
  for (const item of ["routes that are not CMS pages", "message files", "checkout and account flows", "analytics, consent and A/B testing"]) {
    assert.ok(code.includes(item), item);
  }
  assert.ok(gap.includes("video lightbox"));
});

test("[CMSF-05] code reviewer flags hardcoded content and names the CMS place", () => {
  const agent = flat(readSource("agents", "aimee-code-reviewer.md"));
  assert.match(agent, /Content in code:.*name the CMS place it belongs/);
  for (const place of ["CMS entry", "footer menu", "footer entry", "product page template"]) {
    assert.ok(agent.includes(place), place);
  }
});

test("[CMSF-07] setup, build-storefront and products point to the content skill", () => {
  for (const skill of ["setup", "build-storefront", "products"]) {
    assert.ok(readSource("skills", skill, "SKILL.md").includes("`/aimee:content`"), skill);
  }
});
