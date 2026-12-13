#!/usr/bin/env node
// Generates the Agent Plugins 1.0, Grok Build, Cursor, and OpenAI packagings
// of the aimee plugin from the single source of truth in aimee-shop/.
//
//   node scripts/build-packagings.mjs          regenerate dist/ + marketplace packs
//   node scripts/build-packagings.mjs --check  exit 1 if outputs are stale
//   node scripts/build-packagings.mjs --dev    write the local-only dev pack to
//                                  .dev-pack/ (gitignored): the same skills,
//                                  agents and assets, plugin and marketplace
//                                  named aimee-dev, MCP at the dev gateway.
//                                  AIMEE_INSPECTION_TESTING_DIR opts in to
//                                  the private local inspection server.
//
// Outputs (committed to the repo so git-based installs work from main):
//   dist/agent-plugins/aimee-shop/ Agent Plugins 1.0 (Cursor, Codex, VS Code,
//                                  Copilot, Kiro): plugin.json, mcp.json,
//                                  skills/ only -- agents are not in the spec
//   dist/grok/aimee-shop/          Grok Build: .grok-plugin/plugin.json,
//                                  .mcp.json, skills/, agents/
//   dist/openai/                   ChatGPT/Codex adapter: portable AP 1.0 +
//                                  extensions.com.openai, Codex compatibility
//                                  overlay, local marketplace
//   .grok-plugin/marketplace.json  makes this repo a Grok marketplace
//   .cursor-plugin/plugin.json     Cursor / Grok Bot marketplace pack
//                                  (skills + MCP from dist/agent-plugins)
//   .agents/plugins/marketplace.json  ChatGPT desktop / Codex repo marketplace

import { readFileSync, readdirSync, rmSync, mkdirSync, writeFileSync, copyFileSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateGeneratedRepo, HOSTED_MCP_URL, DEV_MCP_URL } from "./validate-packagings.mjs";
import { staleReferences, writeReferences } from "./generate-references.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC = join(ROOT, "aimee-shop");

// Agent Skills spec: unknown top-level frontmatter keys are nonconforming and
// cause clients to skip the skill, so anything else is folded into metadata.
const AGENT_SKILLS_KEYS = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
]);

const fail = (msg) => {
  console.error(`build-packagings: ${msg}`);
  process.exit(1);
};

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path, obj) => write(path, JSON.stringify(obj, null, 2) + "\n");
const write = (path, content) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};

const plugin = readJson(join(SRC, ".claude-plugin", "plugin.json"));

// Derive the hosted MCP URL from the source .mcp.json so the packagings can
// never drift from it. No packaging sets headers: Claude Desktop lists a
// header in .mcp.json as a required field and blocks the install.
const srcMcp = readJson(join(SRC, ".mcp.json"));
const rawUrl = srcMcp.mcpServers.aimee.url;
if (srcMcp.mcpServers.aimee.headers) {
  fail("aimee-shop/.mcp.json must not set headers");
}
// The MCP server key (`aimee`) is an internal id.
const MCP_URL = rawUrl;
if (!/^https:\/\/[\w.-]+\/mcp$/.test(MCP_URL)) {
  fail(`unexpected MCP url in aimee-shop/.mcp.json: ${rawUrl}`);
}
if (MCP_URL !== HOSTED_MCP_URL) {
  fail(`hosted MCP url must stay ${HOSTED_MCP_URL}, got ${MCP_URL}`);
}
const marketplace = readJson(join(ROOT, ".claude-plugin", "marketplace.json"));
if (marketplace.plugins[0].version !== plugin.version) {
  fail(
    `version mismatch: marketplace.json has ${marketplace.plugins[0].version}, ` +
      `plugin.json has ${plugin.version} -- bump both together`,
  );
}

// --- frontmatter handling -------------------------------------------------

// Splits a SKILL.md into frontmatter entries and body. Entries keep their raw
// lines (including folded/indented continuations) so output stays verbatim.
function parseSkill(path) {
  const text = readFileSync(path, "utf8");
  const lines = text.split("\n");
  if (lines[0] !== "---") fail(`${path}: missing frontmatter`);
  const end = lines.indexOf("---", 1);
  if (end === -1) fail(`${path}: unterminated frontmatter`);
  const entries = [];
  for (const line of lines.slice(1, end)) {
    const m = line.match(/^([A-Za-z][\w-]*):(.*)$/);
    if (m) entries.push({ key: m[1], lines: [line] });
    else if (entries.length) entries[entries.length - 1].lines.push(line);
    else fail(`${path}: frontmatter does not start with a key`);
  }
  return { entries, body: lines.slice(end + 1).join("\n") };
}

const renderSkill = (entries, body) =>
  ["---", ...entries.flatMap((e) => e.lines), "---", body].join("\n");

// Source skills reference each other as "the `<name>` skill (`/aimee:<name>`)"
// (or ", `/aimee:<name>`" inside parentheses). The slash form is Claude Code
// UX; strip it for packagings whose clients have no /plugin:skill syntax.
const stripSlashRefs = (body) =>
  body
    .replace(/, `\/aimee:[a-z-]+`/g, "")
    .replace(/\s*\(`\/aimee:[a-z-]+`\)/g, "");

// Conforms frontmatter to the Agent Skills spec for the Agent Plugins output.
function toAgentSkillsFrontmatter(entries, skillName, path) {
  const out = [];
  const extras = [];
  if (!entries.some((e) => e.key === "name")) {
    out.push({ key: "name", lines: [`name: ${skillName}`] });
  }
  for (const e of entries) {
    if (AGENT_SKILLS_KEYS.has(e.key)) out.push(e);
    else extras.push(e);
  }
  if (extras.length) {
    let metadata = out.find((e) => e.key === "metadata");
    if (metadata && metadata.lines[0].trim() !== "metadata:") {
      fail(`${path}: inline metadata flow not supported by this generator`);
    }
    if (!metadata) {
      metadata = { key: "metadata", lines: ["metadata:"] };
      out.push(metadata);
    }
    for (const e of extras) {
      const value = e.lines
        .map((l, i) => (i === 0 ? l.slice(e.key.length + 1) : l).trim())
        .filter(Boolean)
        .join(" ");
      metadata.lines.push(`  ${e.key}: ${JSON.stringify(value)}`);
    }
  }
  const name = out.find((e) => e.key === "name").lines[0].slice(5).trim();
  if (name !== skillName) fail(`${path}: frontmatter name ${name} != dir ${skillName}`);
  if (!out.some((e) => e.key === "description")) fail(`${path}: missing description`);
  return out;
}

// Files that sit next to a SKILL.md (references/, scripts/) ship with it.
// Markdown gets the same slash-reference stripping as the skill body.
function copySkillExtras(skill, destSkillDir) {
  const srcDir = join(SRC, "skills", skill);
  const walk = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (p !== join(srcDir, "SKILL.md")) {
        const dest = join(destSkillDir, relative(srcDir, p));
        if (ent.name.endsWith(".md")) write(dest, stripSlashRefs(readFileSync(p, "utf8")));
        else {
          mkdirSync(dirname(dest), { recursive: true });
          copyFileSync(p, dest);
        }
      }
    }
  };
  walk(srcDir);
}

// --- dev pack --------------------------------------------------------------

// Claude Code marketplace + plugin named aimee-dev, so it installs next to the
// public aimee@aimee plugin. Skills, agents and references are the source
// files, with a visual workflow that checks whether the inspection tools are connected.
const DEV_NAME = "aimee-dev";
const DEV_ROOT = join(ROOT, ".dev-pack");

const toDev = (text) =>
  text
    .replaceAll("/aimee:", `/${DEV_NAME}:`)
    .replaceAll("aimee@aimee", `${DEV_NAME}@${DEV_NAME}`)
    .replaceAll(HOSTED_MCP_URL, DEV_MCP_URL);

function copyDevTree(srcDir, destDir) {
  for (const ent of readdirSync(srcDir, { withFileTypes: true })) {
    const src = join(srcDir, ent.name);
    const dest = join(destDir, ent.name);
    if (ent.isDirectory()) {
      copyDevTree(src, dest);
    } else if (/\.(md|json|js|mjs|txt)$/.test(ent.name)) {
      write(dest, toDev(readFileSync(src, "utf8")));
    } else {
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(src, dest);
    }
  }
}

function inspectionServer(testingDir) {
  const root = resolve(testingDir);
  const args = [
    join(root, "node_modules", "ts-node", "dist", "bin.js"),
    join(root, "scripts", "studio", "inspection", "mcp-server.ts"),
  ];
  if (args.some((file) => !statSync(file, { throwIfNoEntry: false })?.isFile())) {
    fail("AIMEE_INSPECTION_TESTING_DIR must point to the testing checkout with the inspection server and its dependencies installed.");
  }
  // The pack is local. Keep the paths usable after Desktop copies the plugin
  // into its cache and use the same Node binary even if Desktop has a different PATH.
  return { type: "stdio", command: process.execPath, args, env: { AWS_PROFILE: "aimee-dev" } };
}

function buildDevPack() {
  const mcpServers = { aimee: { type: "http", url: DEV_MCP_URL } };
  const testingDir = process.env.AIMEE_INSPECTION_TESTING_DIR;
  if (testingDir) mcpServers["aimee-inspection"] = inspectionServer(testingDir);
  // Use the next patch for this dev skill, with separate cache versions for
  // the two MCP configurations.
  const [major, minor, patch] = plugin.version.split(".");
  const previewVersion = `${major}.${minor}.${Number(patch) + 1}`;
  const version = testingDir ? previewVersion : `${previewVersion}-browser`;

  rmSync(DEV_ROOT, { recursive: true, force: true });
  const pluginDir = join(DEV_ROOT, DEV_NAME);
  for (const dir of ["skills", "agents", "assets", "hooks"]) {
    copyDevTree(join(SRC, dir), join(pluginDir, dir));
  }
  copyFileSync(join(SRC, "LICENSE"), join(pluginDir, "LICENSE"));
  writeJson(join(pluginDir, ".claude-plugin", "plugin.json"), {
    ...plugin,
    name: DEV_NAME,
    version,
    displayName: "Aimee Dev",
    description: `${plugin.description} Dev pack: MCP at ${DEV_MCP_URL}. Local only.`,
  });
  writeJson(join(pluginDir, ".mcp.json"), { mcpServers });
  const references = join(pluginDir, "skills", "content", "references");
  copyFileSync(join(ROOT, "scripts", "dev-inspection.md"), join(references, "dev-inspection.md"));
  const visualGuide = join(references, "visual-changes.md");
  const browserHeading = "## Choose once for this task";
  const guide = readFileSync(visualGuide, "utf8");
  if (!guide.includes(browserHeading)) fail(`missing heading in visual guide: ${browserHeading}`);
  write(visualGuide, guide.replace(browserHeading,
    "## Measure with the inspection tools\n\n" +
    "After the CMS reads above, if `inspect` and `compare` from the Aimee\n" +
    "inspection server are available, follow `dev-inspection.md`. Otherwise\n" +
    "follow the browser workflow below.\n\n" + browserHeading));
  const { name: _n, displayName: _d, description: _desc, ...entry } = marketplace.plugins[0];
  writeJson(join(DEV_ROOT, ".claude-plugin", "marketplace.json"), {
    ...marketplace,
    name: DEV_NAME,
    metadata: { description: "Local dev pack of the Aimee plugin, pointed at the dev MCP gateway." },
    plugins: [
      {
        ...entry,
        name: DEV_NAME,
        version,
        displayName: "Aimee Dev",
        description: `Dev pack of the Aimee plugin. MCP at ${DEV_MCP_URL}. Local only.`,
        source: `./${DEV_NAME}`,
      },
    ],
  });
  console.log(`built dev pack ${DEV_NAME} ${version} in ${DEV_ROOT}`);
}

if (process.argv.includes("--dev")) {
  const stale = await staleReferences();
  if (stale.length) fail(`stale: ${stale.join(", ")}. Run node scripts/build-packagings.mjs`);
  buildDevPack();
  process.exit(0);
}

// --- build ----------------------------------------------------------------

await writeReferences();

const DIST = join(ROOT, "dist");
rmSync(DIST, { recursive: true, force: true });

const skillDirs = readdirSync(join(SRC, "skills"), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
const agentFiles = readdirSync(join(SRC, "agents")).filter((f) => f.endsWith(".md")).sort();

const generatedNote = (edit) =>
  `<!-- GENERATED by scripts/build-packagings.mjs -- do not edit. Edit ${edit} and regenerate. -->\n`;

// Agent Plugins 1.0 package
const AP = join(DIST, "agent-plugins", "aimee-shop");
writeJson(join(AP, "plugin.json"), {
  $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  name: plugin.name,
  version: plugin.version,
  description: plugin.description,
  author: plugin.author,
  homepage: plugin.homepage,
  repository: plugin.repository,
  license: plugin.license,
  keywords: plugin.keywords,
});
writeJson(join(AP, "mcp.json"), {
  $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  mcpServers: { aimee: { type: "streamable-http", url: MCP_URL } },
});
for (const skill of skillDirs) {
  const path = join(SRC, "skills", skill, "SKILL.md");
  const { entries, body } = parseSkill(path);
  write(
    join(AP, "skills", skill, "SKILL.md"),
    renderSkill(toAgentSkillsFrontmatter(entries, skill, path), stripSlashRefs(body)),
  );
  copySkillExtras(skill, join(AP, "skills", skill));
}

// Grok Build package (Claude-compatible layout under .grok-plugin/)
const GROK = join(DIST, "grok", "aimee-shop");
const { $schema: _schema, ...grokManifest } = plugin;
writeJson(join(GROK, ".grok-plugin", "plugin.json"), grokManifest);
// The Grok manifest keeps `icon`, so the file it names ships with the pack.
mkdirSync(join(GROK, "assets"), { recursive: true });
copyFileSync(join(SRC, "assets", "logo.png"), join(GROK, "assets", "logo.png"));
writeJson(join(GROK, ".mcp.json"), {
  mcpServers: { aimee: { type: "http", url: MCP_URL } },
});
for (const skill of skillDirs) {
  const path = join(SRC, "skills", skill, "SKILL.md");
  const { entries, body } = parseSkill(path);
  write(
    join(GROK, "skills", skill, "SKILL.md"),
    renderSkill(entries, stripSlashRefs(body)),
  );
  copySkillExtras(skill, join(GROK, "skills", skill));
}
for (const agent of agentFiles) {
  write(join(GROK, "agents", agent), readFileSync(join(SRC, "agents", agent), "utf8"));
}

for (const dir of [AP, GROK]) {
  write(
    join(dir, "README.md"),
    generatedNote("aimee-shop/") +
      "\n# aimee (generated packaging)\n\n" +
      "Generated from the `aimee-shop/` source in\n" +
      "https://github.com/aimee-shop/plugin. See the repository README\n" +
      "for per-client install instructions. Plugin id is `aimee`.\n\n" +
      "## Tenant / store scope\n\n" +
      `This packaging pins the hosted MCP server (${MCP_URL})\n` +
      "with no headers. The organization and store come from sign-in and\n" +
      "the `set_scope` tool.\n",
  );
}

// Grok marketplace manifest at the repo root
writeJson(join(ROOT, ".grok-plugin", "marketplace.json"), {
  name: marketplace.name,
  description: marketplace.metadata.description.replace("Claude Code", "Grok"),
  owner: marketplace.owner,
  plugins: [
    {
      name: plugin.name,
      description: marketplace.plugins[0].description,
      category: marketplace.plugins[0].category,
      homepage: plugin.homepage,
      keywords: plugin.keywords,
      source: { type: "local", path: "./dist/grok/aimee-shop" },
    },
  ],
});

// Cursor / Grok Bot marketplace pack. Skills and MCP come from the Agent
// Plugins package so this repo can be submitted at
// cursor.com/marketplace/publish without a second skills tree. Only fields in
// Cursor's plugin reference; the logo resolves against the public GitHub repo.
writeJson(join(ROOT, ".cursor-plugin", "plugin.json"), {
  name: plugin.name,
  version: plugin.version,
  description: plugin.description,
  author: plugin.author,
  homepage: plugin.homepage,
  repository: plugin.repository,
  license: plugin.license,
  keywords: plugin.keywords,
  logo: "aimee-shop/assets/logo.png",
  skills: "./dist/agent-plugins/aimee-shop/skills/",
  mcpServers: "./dist/agent-plugins/aimee-shop/mcp.json",
});

// OpenAI / ChatGPT / Codex adapter. Portable Agent Plugins 1.0 at the plugin
// root (docs, 2026-09-18) plus a .codex-plugin compatibility overlay (the
// layout live directory examples still ship). No .app.json: public submission
// sends the MCP URL, not a registered ChatGPT integration id.
const OPENAI_ROOT = join(DIST, "openai");
const OPENAI = join(OPENAI_ROOT, "aimee-shop");
const openaiInterface = {
  displayName: marketplace.plugins[0].displayName || "Aimee",
  shortDescription:
    "Build and operate an Aimee store from a coding agent. Hosted OAuth MCP, catalog, and Next.js storefront skills.",
  longDescription:
    "Aimee is a headless commerce platform. This plugin packages reusable skills with a remote OAuth MCP server at https://mcp.aimee.shop/mcp so ChatGPT and Codex can look up the SDK, pin tenant and store scope, manage catalog, and scaffold a Next.js storefront.\n\n" +
    "Signup, payment card, legal terms, Stripe Connect, DNS, and production launch are human takeovers in the browser. This is agent-assisted Next.js scaffolding plus catalog skills, not a no-code hosted storefront. The plugin does not skip OAuth and does not embed API keys.\n\n" +
    "There is no license fee; Aimee charges a percent of GMV. Knowledge and live store tools require an Aimee account and an authenticated MCP session. A local or source install of this package is not an approved Plugins Directory listing.",
  developerName: "Aimee",
  category: "Developer Tools",
  capabilities: ["Read", "Write"],
  websiteURL: "https://aimee.shop",
  privacyPolicyURL: "https://aimee.shop/privacy",
  termsOfServiceURL: "https://aimee.shop/terms",
  defaultPrompt: [
    "Connect Aimee MCP, run whoami, and set up my store. Stop for signup, card, and legal terms.",
    "Add five products to my Aimee catalog using the products skill.",
    "Build a storefront with the build-storefront skill through local preview and sandbox test checkout. Do not take a production payment on a sandbox store.",
  ],
  brandColor: "#0066F7",
  composerIcon: "./assets/composer-icon.svg",
  logo: "./assets/logo.png",
};
const srcLogo = join(SRC, "assets", "logo.png");
const srcIcon = join(SRC, "assets", "composer-icon.svg");
if (!existsSync(srcLogo) || !existsSync(srcIcon)) {
  fail("aimee-shop/assets/logo.png and composer-icon.svg are required for the OpenAI pack");
}

writeJson(join(OPENAI, "plugin.json"), {
  $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  name: plugin.name,
  version: plugin.version,
  description: plugin.description,
  author: plugin.author,
  homepage: plugin.homepage,
  repository: plugin.repository,
  license: plugin.license,
  keywords: plugin.keywords,
  extensions: { "com.openai": { interface: openaiInterface } },
});
writeJson(join(OPENAI, "mcp.json"), {
  $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  mcpServers: { aimee: { type: "streamable-http", url: MCP_URL } },
});
writeJson(join(OPENAI, ".mcp.json"), {
  mcpServers: { aimee: { type: "http", url: MCP_URL } },
});
writeJson(join(OPENAI, ".codex-plugin", "plugin.json"), {
  name: plugin.name,
  version: plugin.version,
  description: plugin.description,
  author: plugin.author,
  homepage: plugin.homepage,
  repository: plugin.repository,
  license: plugin.license,
  keywords: plugin.keywords,
  skills: "./skills/",
  mcpServers: "./.mcp.json",
  interface: openaiInterface,
});
mkdirSync(join(OPENAI, "assets"), { recursive: true });
copyFileSync(srcLogo, join(OPENAI, "assets", "logo.png"));
copyFileSync(srcIcon, join(OPENAI, "assets", "composer-icon.svg"));
for (const skill of skillDirs) {
  const path = join(SRC, "skills", skill, "SKILL.md");
  const { entries, body } = parseSkill(path);
  write(
    join(OPENAI, "skills", skill, "SKILL.md"),
    renderSkill(toAgentSkillsFrontmatter(entries, skill, path), stripSlashRefs(body)),
  );
  copySkillExtras(skill, join(OPENAI, "skills", skill));
}
write(
  join(OPENAI, "README.md"),
  generatedNote("aimee-shop/") +
    "\n# aimee (OpenAI / ChatGPT / Codex packaging)\n\n" +
    "Generated from `aimee-shop/` for ChatGPT and Codex. Plugin id is `aimee`.\n\n" +
    "This directory is a portable Agent Plugins 1.0 package (`plugin.json`,\n" +
    "`mcp.json`, `skills/`) with OpenAI listing metadata under\n" +
    "`extensions.com.openai`. A `.codex-plugin/plugin.json` overlay is included\n" +
    "as a compatibility fallback. There is no `.app.json` and no registered\n" +
    "ChatGPT integration id.\n\n" +
    "Install from this pack (Codex reads `.agents/plugins/marketplace.json`\n" +
    "inside the marketplace root):\n\n" +
    "```bash\n" +
    "codex plugin marketplace add ./dist/openai\n" +
    "```\n\n" +
    "Then install:\n\n" +
    "```bash\n" +
    "codex plugin add aimee@aimee\n" +
    "```\n\n" +
    "First MCP use opens the browser for OAuth against the hosted server.\n" +
    "There is no API key in this package. Signup, card, and legal terms are\n" +
    "human takeovers. Unauthenticated `/mcp` returns 401.\n\n" +
    `MCP URL: ${MCP_URL}\n\n` +
    "A local install is not an approved OpenAI Plugins Directory listing.\n",
);

const openaiMarketplace = {
  name: "aimee",
  interface: { displayName: "Aimee" },
  plugins: [
    {
      name: plugin.name,
      source: { source: "local", path: "./aimee-shop" },
      policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
      category: "Developer Tools",
    },
  ],
};
writeJson(join(OPENAI_ROOT, ".agents", "plugins", "marketplace.json"), openaiMarketplace);
writeJson(join(ROOT, ".agents", "plugins", "marketplace.json"), {
  name: "aimee-openai",
  interface: { displayName: "Aimee" },
  plugins: [
    {
      name: plugin.name,
      source: { source: "local", path: "./dist/openai/aimee-shop" },
      policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
      category: "Developer Tools",
    },
  ],
});

validateGeneratedRepo(ROOT);

// --check: fail if the committed outputs differ from what was just generated
if (process.argv.includes("--check")) {
  const diff = execFileSync(
    "git",
    ["status", "--porcelain", "--", "dist", ".grok-plugin", ".cursor-plugin", ".agents", "aimee-shop/skills"],
    { cwd: ROOT, encoding: "utf8" },
  ).trim();
  if (diff) {
    console.error("build-packagings: generated outputs are stale:\n" + diff);
    console.error("Run `node scripts/build-packagings.mjs` and commit the result.");
    process.exit(1);
  }
}

console.log(
  `built ${skillDirs.length} skills (${agentFiles.length} agents for Grok) plus OpenAI adapter at version ${plugin.version}`,
);
