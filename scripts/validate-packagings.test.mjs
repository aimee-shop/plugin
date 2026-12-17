import { zipPlugin } from "./build-inspection.mjs";
import { test } from "node:test";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import assert from "node:assert/strict";
import { cpSync, symlinkSync, readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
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
  scanTreePrivateContent,
  scanSecretHandling,
  scanStaleOnboarding,
  findBrokenSkillRefs,
  scanSourceSkillSafety,
  validateCursorManifest,
  HOSTED_MCP_URL,
  DEV_MCP_URL,
  scanTrackedDevHost,
  validateGeneratedRepo,
  validateClaudeArchive,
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
// The core skill file followed by its reference files, in reading order.
const contentRefs = ["cms-reads.md", "decision-steps.md", "write-and-publish.md", "visual-changes.md", "publish-checks.md"];
const contentCore = () => flat(readSource("skills", "content", "SKILL.md"));
const contentRef = (name) => flat(readSource("skills", "content", "references", name));
const contentSkill = () => [contentCore(), ...contentRefs.map(contentRef)].join(" ");
const customBlockSkill = () => flat(readSource("skills", "custom-block", "SKILL.md"));

test("[CMSF-01] content skill description names what it triggers on", () => {
  const description = contentSkill().split("---")[1];
  for (const word of ["pages", "sections", "product pages", "menus", "footer", "titles", "redirects", "layout", "styling"]) {
    assert.ok(description.includes(word), word);
  }
});

test("[CMSF-02] content skill reads the CMS before it writes", () => {
  const core = contentCore();
  const link = core.indexOf("references/cms-reads.md");
  assert.ok(link > 0 && link < core.indexOf("## 5. Show, approve, write, check"));
  const reads = ["cms-reads.md", "pages.md", "templates.md"].map(contentRef).join(" ");
  for (const read of ["cms.contentTypes.list", "cms.entries.get", "product-templates", "cms.navigation.getTree", "themeSettings"]) {
    assert.ok(reads.includes(read), read);
  }
});

test("[CMSF-03] content skill distinguishes a custom component, code work and a platform request", () => {
  const skill = contentSkill();
  assert.match(skill, /Custom block\.\*\* An editor-placeable component.*who will build and deploy it/);
  assert.match(skill, /Full custom storefront code\.\*\* Routing and app behavior.*layout or spacing beyond CMS and Branding controls/);
  assert.match(skill, /Name the missing block, field or option/);
  assert.match(skill, /log it\s+with the `submit_feedback` tool/);
  assert.match(skill, /do not ask the user to connect or edit their storefront repo/);
});

test("[CMSF-04] content skill carries the CMS, code and platform gap list", () => {
  const list = contentRef("decision-steps.md");
  const [, rest] = list.split("5. **Full custom storefront code.**");
  const [code, gap] = rest.split("6. **Platform gap.**");
  const cms = list.split("What the CMS holds")[1];
  for (const item of ["product page templates", "footer entry", "promo bar", "redirects", "SEO titles", "branding"]) {
    assert.ok(cms.includes(item), item);
  }
  assert.match(cms, /Per region.*Code or another CMS is valid.*Report unknown owners separately/);
  assert.match(cms, /Promo Banner blocks in an optional section assigned above navigation where the storefront supports that placement/);
  assert.match(cms, /If assignment is not supported, check which CMS entry the current storefront reads/);
  for (const item of ["routes that are not CMS pages", "message files", "checkout and account flows", "analytics, consent and A/B testing"]) {
    assert.ok(code.includes(item), item);
  }
  assert.ok(gap.includes("Nothing above fits and every store would need it"));
  assert.ok(gap.includes("`submit_feedback`"));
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
  const skill = contentSkill();
  assert.match(skill, /Tell the user which step you chose and why/);
  assertInOrder(skill, [
    "cms.blocks.catalog", "## 4. Decision tree", "Prefer a built-in block or a clean composition",
    "reusable section for shared content",
    "product template for a product page layout", "page for a one-off",
    "Reuse a registered custom type first", "/aimee:custom-block",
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
    request: "Let editors place a shipping estimator",
    guidance: ["catalog and composition", "registered estimator", "matching renderer", "Editors control placement", "app owns calculations"],
  },
  {
    request: "Build a standalone app form with its own submission flow",
    guidance: ["validation and submission in app code", "Skip CMS writes"],
  },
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
    guidance: ["platform gap", "call `submit_feedback`", "do not build a block for it"],
  },
];

test("[CBG-02] storefront examples route seven requests to the right type, placement or owner", () => {
  const examples = contentSkill().split("## 4. Decision tree")[1].split("What the CMS holds")[0];
  for (const { request, guidance } of blockChoiceFixtures) {
    const example = examples.split(" - ").find((line) => line.includes(`"${request}"`));
    assert.ok(example, request);
    assertInOrder(example, guidance);
  }
  assertInOrder(contentSkill(), [
    "Reuse a registered custom type first", "its schema and deployed renderer fit",
    "map and deploy that type rather than registering a copy", "hand off to `/aimee:custom-block`",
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

// --- dev pack (PLGD) --------------------------------------------------------

const DEV_PACK = join(REPO, ".dev-pack");
const DEV_PLUGIN = join(DEV_PACK, "aimee-dev");

function buildDev() {
  execFileSync(process.execPath, ["scripts/build-packagings.mjs", "--dev"], {
    cwd: REPO,
    stdio: "pipe",
  });
}

function listFiles(dir, base = dir, acc = []) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) listFiles(p, base, acc);
    else acc.push(relative(base, p));
  }
  return acc.sort();
}

test("[PCEQ-38] --dev rejects stale references and a stale embedded map before copying", (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "content-build-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  for (const dir of ["scripts", ".claude-plugin", "aimee-shop"]) {
    cpSync(join(REPO, dir), join(tmp, dir), { recursive: true });
  }
  symlinkSync(join(REPO, "node_modules"), join(tmp, "node_modules"), "junction");
  const build = () => execFileSync(process.execPath, ["scripts/build-packagings.mjs", "--dev"], {
    cwd: tmp, stdio: "pipe",
  });
  const content = join(tmp, "aimee-shop", "skills", "content");
  for (const [file, needle] of [["references/tokens.md", "--aimee-color-primary"], ["SKILL.md", "cart_icon[H]"]]) {
    const path = join(content, file);
    const original = readFileSync(path, "utf8");
    writeFileSync(path, original.replace(needle, "stale"));
    assert.throws(build, (error) => error.status === 1 && error.stderr.toString().includes(`stale: ${file}`));
    writeFileSync(path, original);
  }
  assert.ok(!readdirSync(tmp).includes(".dev-pack"));
});

test("[PLGD-01] --dev writes an aimee-dev marketplace and plugin with every MCP url on the dev gateway", () => {
  buildDev();
  const market = JSON.parse(readFileSync(join(DEV_PACK, ".claude-plugin", "marketplace.json"), "utf8"));
  const plugin = JSON.parse(readFileSync(join(DEV_PLUGIN, ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(market.name, "aimee-dev");
  assert.equal(market.plugins.length, 1);
  assert.equal(market.plugins[0].name, "aimee-dev");
  assert.equal(market.plugins[0].source, "./aimee-dev");
  assert.equal(plugin.name, "aimee-dev");
  const mcp = JSON.parse(readFileSync(join(DEV_PLUGIN, ".mcp.json"), "utf8"));
  const urls = Object.values(mcp.mcpServers).map((s) => s.url);
  assert.ok(urls.length > 0);
  for (const url of urls) assert.equal(url, DEV_MCP_URL);
  // No file of the pack points at the public gateway.
  for (const f of listFiles(DEV_PACK)) {
    if (!/\.(md|json)$/.test(f)) continue;
    assert.ok(!readFileSync(join(DEV_PACK, f), "utf8").includes(HOSTED_MCP_URL), f);
  }
});

test("[PLGD-02] dev pack carries the public skills, agents and references with local configuration", () => {
  buildDev();
  const rename = (text) =>
    text
      .replaceAll("/aimee:", "/aimee-dev:")
      .replaceAll("aimee@aimee", "aimee-dev@aimee-dev")
      .replaceAll(HOSTED_MCP_URL, DEV_MCP_URL);
  for (const dir of ["skills", "agents", "assets", "hooks"]) {
    const src = join(REPO, "aimee-shop", dir);
    const dev = join(DEV_PLUGIN, dir);
    const files = listFiles(src);
    const devFiles = listFiles(dev);
    assert.deepEqual(devFiles, files);
    for (const f of files) {
      const a = readFileSync(join(src, f));
      const b = readFileSync(join(dev, f));
      if (/\.(md|json|js|mjs|txt)$/.test(f)) {
        assert.equal(b.toString("utf8"), rename(a.toString("utf8")), f);
      } else assert.ok(a.equals(b), f);
    }
  }
});

test("[PLGD-03] the dev folder is gitignored, ignored by --check and the validator, and a tracked dev host fails validation", () => {
  buildDev();
  // check-ignore exits 1, and execFileSync throws, when the path is not ignored.
  execFileSync("git", ["check-ignore", "-q", ".dev-pack/aimee-dev/.mcp.json"], { cwd: REPO });
  const status = execFileSync("git", ["status", "--porcelain", "--", ".dev-pack"], { cwd: REPO, encoding: "utf8" });
  assert.equal(status.trim(), "");
  // validateGeneratedRepo walks the tree: the dev pack's dev host must not trip it.
  assert.ok(validateGeneratedRepo(REPO).ok);

  // A tracked file naming the dev host is reported; fixtures are exempt.
  const tmp = mkdtempSync(join(tmpdir(), "plgd03-"));
  try {
    const git = (...args) => execFileSync("git", args, { cwd: tmp, stdio: "pipe" });
    git("init", "-q");
    mkdirSync(join(tmp, "scripts", "fixtures"), { recursive: true });
    writeFileSync(join(tmp, "notes.md"), `use ${DEV_MCP_URL}\n`);
    writeFileSync(join(tmp, "scripts", "fixtures", "ok.md"), `${DEV_MCP_URL}\n`);
    writeFileSync(join(tmp, "clean.md"), "nothing here\n");
    git("add", "-A");
    assert.deepEqual(scanTrackedDevHost(tmp), [`notes.md: dev-mcp-host (the dev pack is local-only)`]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("[PBT-33] Dev ZIP contains a portable inspection bundle beside hosted MCP", () => {
  buildDev();
  const archive = readFileSync(join(DEV_PACK, "aimee-dev.zip"));
  const files = unzipSync(archive);
  const plugin = JSON.parse(strFromU8(files[".claude-plugin/plugin.json"]));
  const market = JSON.parse(readFileSync(join(DEV_PACK, ".claude-plugin", "marketplace.json"), "utf8"));
  assert.equal(plugin.version, JSON.parse(readSource(".claude-plugin", "plugin.json")).version);
  assert.equal(plugin.version, market.plugins[0].version);
  assert.deepEqual(archive, readFileSync(join(DEV_PACK, `aimee-dev-${plugin.version}.zip`)));
  assert.deepEqual(Object.keys(files).sort(), listFiles(DEV_PLUGIN));
  assert.equal(plugin.mcpServers, "./aimee-inspection.mcpb");
  const bundle = unzipSync(files["aimee-inspection.mcpb"]);
  const notices = strFromU8(bundle["THIRD_PARTY_NOTICES.txt"]);
  for (const name of ["@aimee.shop/blocks", "@modelcontextprotocol/sdk", "zod"]) {
    assert.ok(notices.includes(name + "@"), name);
  }
  const pin = JSON.parse(readFileSync(join(REPO, "package.json"))).devDependencies["playwright-core"];
  assert.match(pin, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(strFromU8(bundle["node_modules/playwright-core/package.json"])).version, pin);
  assert.ok(!strFromU8(bundle["server/index.cjs"]).includes(REPO));
  assert.ok(!Object.keys(bundle).some(file => file.endsWith(".ts")));
  const validate = changes => validateClaudeArchive(zipSync({ ...files, ...changes }, { level: 0 }), {
    dev: true, version: plugin.version, bundle: files["aimee-inspection.mcpb"],
  });
  const absolute = { ...plugin, mcpServers: "/local.mcpb" };
  assert.throws(() => validate({ ".claude-plugin/plugin.json": strToU8(JSON.stringify(absolute)) }), /bundle path/);
  assert.throws(() => validate({ ".mcp.json": strToU8('{"mcpServers":{}}') }), /hosted connection/);
  delete bundle["server/parts.json"];
  assert.throws(() => validate({ "aimee-inspection.mcpb": zipSync(bundle, { level: 0 }) }), /parts\.json/);
});

test("[PBT-51] Claude ships the launchers and notices without Node or browsers", () => {
  const payload = readFileSync(join(SOURCE, "aimee-inspection.mcpb"));
  const files = unzipSync(payload);
  const { server } = JSON.parse(strFromU8(files["manifest.json"]));
  const { darwin, win32 } = server.mcp_config.platform_overrides;
  assert.equal(darwin.command, "/bin/sh");
  assert.deepEqual(darwin.args, ["${__dirname}/runtime/mac.sh", "${__dirname}/server/index.cjs"]);
  assert.deepEqual(win32, { command: "${__dirname}/runtime/launcher.exe", args: [] });
  const launcher = Buffer.from(files["runtime/launcher.exe"]);
  assert.equal(launcher.toString("ascii", 0, 2), "MZ");
  assert.ok(launcher.length < 64 * 1024);
  assert.ok(launcher.includes(Buffer.from(".NETFramework,Version=v4.8")));
  assert.deepEqual(Object.keys(files).filter(name => name.startsWith("runtime/")).sort(),
    ["runtime/LICENSE", "runtime/launcher.exe", "runtime/mac.sh", "runtime/probe.cjs"]);
  assert.match(strFromU8(files["runtime/LICENSE"]), /Node.js contributors/);
  assert.ok(payload.length < 5 * 1024 * 1024);
  const { targets } = JSON.parse(readFileSync(join(REPO, "scripts/inspection-release.json")));
  for (const [target, pins] of Object.entries(targets)) {
    for (const value of Object.values(pins)) {
      if (target.startsWith("win")) {
        if (typeof value === "string") assert.ok(launcher.includes(Buffer.from(value, "utf16le")), target);
        else {
          const size = Buffer.alloc(4);
          size.writeUInt32LE(value);
          assert.ok(launcher.includes(size));
        }
      } else assert.ok(strFromU8(files["runtime/mac.sh"]).includes(String(value)), target);
    }
    assert.match(pins.url, /^https:\/\/nodejs\.org\/dist\//);
  }
});

test("[PBT-28] marketplace and internal archive install the same helper as Dev with production MCP", () => {
  buildDev();
  const market = JSON.parse(readFileSync(join(REPO, ".claude-plugin/marketplace.json")));
  const entry = market.plugins[0];
  assert.equal(entry.source, "./aimee-shop");
  const manifest = JSON.parse(readSource(".claude-plugin", "plugin.json"));
  assert.equal(entry.version, manifest.version);
  assert.equal(manifest.mcpServers, "./aimee-inspection.mcpb");
  const files = unzipSync(zipPlugin(SOURCE));
  assert.deepEqual(JSON.parse(strFromU8(files[".mcp.json"])), {
    mcpServers: { aimee: { type: "http", url: HOSTED_MCP_URL } },
  });
  assert.deepEqual(Object.keys(files).sort(), listFiles(DEV_PLUGIN));
  const bundle = files["aimee-inspection.mcpb"];
  assert.ok(readFileSync(join(DEV_PLUGIN, "aimee-inspection.mcpb")).equals(bundle));
  const nested = unzipSync(bundle);
  for (const file of ["LICENSE", "NOTICE", "ThirdPartyNotices.txt"]) {
    const path = "node_modules/playwright-core/" + file;
    assert.ok(readFileSync(join(REPO, path)).equals(nested[path]), path);
  }
  assert.deepEqual(files.LICENSE, nested.LICENSE);
  assert.ok(nested["THIRD_PARTY_NOTICES.txt"].length);
  execFileSync("git", ["check-ignore", "-q", ".public-pack/aimee.zip"], { cwd: REPO });
});

test("[PBT-28] Claude rejects alternate servers, private configuration and changed nested files", () => {
  const files = unzipSync(zipPlugin(SOURCE));
  const manifest = JSON.parse(strFromU8(files[".claude-plugin/plugin.json"]));
  const bundle = files["aimee-inspection.mcpb"];
  const nested = unzipSync(bundle);
  const local = JSON.parse(strFromU8(nested["manifest.json"]));
  const encoded = value => strToU8(JSON.stringify(value));
  const validate = changes => validateClaudeArchive(zipSync({ ...files, ...changes }, { level: 0 }), {
    dev: false, version: manifest.version, bundle,
  });
  const checkNested = changes => validate({ "aimee-inspection.mcpb": zipSync({ ...nested, ...changes }, { level: 0 }) });
  validate({});
  for (const mcpServers of ["/tmp/local.mcpb", "../other.mcpb", { local: { command: "node" } }]) {
    assert.throws(() => validate({ ".claude-plugin/plugin.json": encoded({ ...manifest, mcpServers }) }), /bundle path/);
  }
  for (const extra of [{ headers: {} }, { token: "private" }, { env: {} }, { url: DEV_MCP_URL }]) {
    const aimee = { type: "http", url: HOSTED_MCP_URL, ...extra };
    assert.throws(() => validate({ ".mcp.json": encoded({ mcpServers: { aimee } }) }), /hosted connection/);
  }
  const server = { ...local.server, mcp_config: { ...local.server.mcp_config, env: {} } };
  assert.throws(() => checkNested({ "manifest.json": encoded({ ...local, server }) }), /local inspection/);
  assert.throws(() => checkNested({ "server/index.cjs": strToU8("/Users/person/testing/") }), /checkout/);
  for (const name of ["runtime/node.exe", "runtime/arm64.tar.xz", "server/chrome"]) {
    assert.throws(() => checkNested({ [name]: encoded("extra") }), /Unexpected bundled runtime/);
  }
  assert.throws(() => checkNested({ "server/extra.cjs": strToU8("extra") }), /pinned build/);
  assert.throws(() => checkNested({ "node_modules/playwright-core/NOTICE": new Uint8Array() }), /NOTICE/);
  assert.throws(() => validate({ "extra.mcpb": bundle }), /Unexpected Claude asset/);
});

test("[PBT-21] the dev pack selects the inspection workflow at runtime with browser fallback", () => {
  buildDev();
  const refs = join(DEV_PLUGIN, "skills", "content", "references");
  const guide = flat(readFileSync(join(refs, "visual-changes.md"), "utf8"));
  assert.match(guide, /After the CMS reads above.*`inspect` and `compare`.*`inspection\.md`.*Otherwise follow the browser workflow below/);
  const workflow = flat(readFileSync(join(refs, "inspection.md"), "utf8"));
  assert.match(workflow, /sampled differences.*`referenceHandle` and `detail`/);
  assert.match(workflow, /before the first write to check hover, click, what opens and where links go on both sites/);
  assert.match(workflow, /Verify the draft with `compare`, passing `referenceHandle`/);
  assert.match(workflow, /existing browser path if the helper is unavailable/);
  assert.ok(!listFiles(DEV_PLUGIN).some((file) => file.endsWith("mcp-server.ts")));
  assert.ok(validateGeneratedRepo(REPO).ok);
});

test("[PBT-29] styling proposals check CMS controls and neighbouring CSS and target inspection gaps", () => {
  const ownerCheck = contentCore().split("## 3. Confirm the owner before proposing an edit")[1].split("## 4. Decision tree")[0];
  assert.match(ownerCheck, /For styling, apply `references\/style-mapping\.md` to the target and controlling containers/);

  const ladder = contentRef("style-mapping.md").split("## Cascade")[0];
  assertInOrder(ladder, [
    "Before proposing a styling fix", "definition, content and Style fields",
    "Branding overrides (`settings.style.overrides`) and custom CSS (`settings.css`)",
    "`cms.blocks.get` for definitions and values", "`stores.configuration.get` for Branding",
    "`stores.stylesheet.get` for pending and live styles", "Check the CSS that positions neighbouring parts",
    "anchors absolutely positioned parts", "Choose a supported control and keep those parts aligned",
  ]);

  const workflow = contentRef("inspection.md");
  assertInOrder(workflow, [
    "Finish cached lookups", "a targeted `inspect` on the unresolved element at the affected widths",
    "missing properties with `include`", "measurements of the element alone",
    "set `region` to its selector and `element` to `0`", "measurements between parts, such as overlap",
    "smallest shared container as `region`", "nonzero ordinal", "Report the measurement as unverified",
    "A successful standalone `inspect` replaces the saved reference", "Name each measurement that remains unverified",
  ]);
});

test("[PBT-21] public validation rejects unapproved local servers and inspection files", (t) => {
  const config = { mcpServers: { aimee: { type: "http", url: HOSTED_MCP_URL }, local: { command: "node" } } };
  assert.match(assertHostedMcp(config, ".mcp.json").join("\n"), /only define the hosted aimee server/);

  const tmp = mkdtempSync(join(tmpdir(), "public-pack-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  writeFileSync(join(tmp, "bundle.mcpb"), Buffer.from([0xff]));
  writeFileSync(join(tmp, "dev-inspection.md"), "private workflow");
  writeFileSync(join(tmp, "plugin.json"), JSON.stringify({ mcpServers: "./local.mcpb" }));
  writeFileSync(join(tmp, "loader.ts"), "export function readCfAccessToken() {}");
  assert.deepEqual(scanTreePrivateContent(tmp), [
    "bundle.mcpb: private-content dev-inspection",
    "dev-inspection.md: private-content dev-inspection",
    "loader.ts: private-content dev-inspection",
    "plugin.json: private-content dev-inspection",
  ]);
});

test("[GAPR-07] content and custom-block skills call submit_feedback and tell the merchant the report id", () => {
  for (const skill of [contentSkill(), customBlockSkill()]) {
    const text = flat(skill);
    assert.match(text, /`submit_feedback`/);
    assert.match(text, /`kind` `missing_capability`/);
    assert.match(text, /`wanted`.*`triedSteps`/);
    assert.match(text, /I logged this as a platform gap \(id \.\.\.\) so Aimee can look at it/);
    assert.match(text, /do not retry/);
  }
});

test("[PCEQ-09] content skill checks the storefront folder or asks before using the CSS classes setting", () => {
  const text = flat(contentSkill());
  assert.match(text, /Before putting class names in a block's CSS classes setting \(`cssClass`\)/);
  assert.match(text, /running in the storefront's code folder/);
  assert.match(text, /ask the user which class names the storefront supports/);
  assert.match(text, /use block fields and block CSS/);
});

test("[PCEQ-55] comparison detail exhausts cached evidence before a targeted measurement", () => {
  const workflow = contentRef("inspection.md");
  assertInOrder(workflow, [
    "call `compare` once", "requested widths", "the same target URL, region and state",
    "`referenceHandle` and `detail`", "Finish cached lookups", "a targeted `inspect`",
    "replaces the saved reference",
  ]);
  assert.match(workflow, /unreadable stylesheet.*Never repeat a whole sweep/);
});
