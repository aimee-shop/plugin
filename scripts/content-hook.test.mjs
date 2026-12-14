import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

function hook(t) {
  const root = resolve("aimee-shop");
  const dir = mkdtempSync(join(tmpdir(), "content hook "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const [rule] = JSON.parse(readFileSync(join(root, "hooks/hooks.json"))).hooks.PreToolUse;
  return (session_id, tool_name, tool_input) => {
    assert.match(tool_name, new RegExp(rule.matcher));
    const result = spawnSync("sh", ["-c", rule.hooks[0].command], {
      input: JSON.stringify({ session_id, tool_name, tool_input }),
      env: { ...process.env, TMPDIR: dir, CLAUDE_PLUGIN_ROOT: root },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout && JSON.parse(result.stdout).hookSpecificOutput;
  };
}

test("[PCEQ-26] remind once per session on CMS and theme calls only", (t) => {
  const run = hook(t);
  const read = "mcp__aimee__sdk_read";
  assert.equal(run("one", read, { args: { metadata: { method: "cms.entries.get" } }, method: "products.list" }), "");
  assert.deepEqual(Object.keys(run("one", read, { method: "cms.entries.get" })), ["hookEventName", "additionalContext"]);
  assert.equal(run("one", "mcp__plugin_aimee_aimee__sdk_destructive", { method: "cms.entries.publishDraft" }), "");
  assert.match(run("two", "mcp__plugin_aimee-dev_aimee__sdk_write", { method: "stores.configuration.patchTheme" }).additionalContext, /aimee-dev:content/);
});

test("[PCEQ-26] invoking either content skill suppresses the reminder", (t) => {
  const run = hook(t);
  for (const name of ["aimee", "aimee-dev"]) {
    assert.equal(run(name, "Skill", { skill: name + ":content" }), "");
    assert.equal(run(name, "mcp__aimee-dev__sdk_read", { method: "cms.blocks.get" }), "");
  }
});

test("[PCEQ-42] stylesheet reads and saves remind once unless content is loaded", (t) => {
  const run = hook(t);
  const read = "mcp__aimee__sdk_read";
  const write = "mcp__aimee__sdk_write";
  const get = { method: "stores.stylesheet.get" };
  const save = { method: "stores.stylesheet.saveDraft" };
  assert.equal(run("read", read, { method: "products.list" }), "");
  assert.equal(run("read", read, { method: "products.list", args: { ...get, text: JSON.stringify(save) } }), "");
  assert.match(run("read", read, get).additionalContext, /aimee:content/);
  assert.equal(run("read", write, save), "");
  assert.match(run("save", write, save).additionalContext, /aimee:content/);
  assert.equal(run("save", read, get), "");
  assert.equal(run("loaded", "Skill", { skill: "aimee:content" }), "");
  assert.equal(run("loaded", write, save), "");

  const ps = readFileSync("aimee-shop/hooks/content.ps1", "utf8");
  const sh = readFileSync("aimee-shop/hooks/content.sh", "utf8");
  const pattern = ps.match(/tool_input\.method -notmatch '([^']+)'/)[1];
  assert.equal(pattern, sh.match(/method ~ \/([^/]+)\//)[1]);
  assert.match(ps, /catch \{ exit 0 \}/);
});

const PWSH = ["pwsh", "powershell"].find((bin) => spawnSync(bin, ["-NoProfile", "-Command", "exit 0"]).status === 0);
const SOURCE_MATCHER = JSON.parse(readFileSync("aimee-shop/hooks/hooks.json")).hooks.PreToolUse[0].matcher;

function packagedHooks(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const path = join(dir, ent.name);
    if (ent.isDirectory()) return packagedHooks(path);
    return ent.name === "hooks.json" && path.includes(join("hooks", "hooks.json")) ? [path] : [];
  });
}

function ps1Hook(t) {
  const root = resolve("aimee-shop");
  const dir = mkdtempSync(join(tmpdir(), "content hook ps "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return (session_id, tool_name, tool_input) => {
    const result = spawnSync(PWSH, ["-NoProfile", "-File", join(root, "hooks/content.ps1")], {
      input: JSON.stringify({ session_id, tool_name, tool_input }),
      env: { ...process.env, TMPDIR: dir, TMP: dir, TEMP: dir, CLAUDE_PLUGIN_ROOT: root },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim() && JSON.parse(result.stdout).hookSpecificOutput;
  };
}

const PROD = ["read", "write", "destructive"].map((m) => "mcp__aimee-prod__sdk_" + m);
const INSPECT = ["aimee", "aimee-dev", "aimee-prod", "plugin_aimee_aimee", "plugin_aimee-dev_aimee"].map(
  (server) => `mcp__${server}__inspect_cms`,
);

test("[PCEQ-56] matcher covers aimee-prod sdk tools and inspect_cms on every form, nothing else", () => {
  const matcher = new RegExp(SOURCE_MATCHER);
  for (const name of [...PROD, ...INSPECT, "Skill", "mcp__aimee__sdk_read", "mcp__plugin_aimee-dev_aimee__sdk_write"]) {
    assert.match(name, matcher);
  }
  for (const name of [
    "mcp__other__sdk_read",
    "mcp__other__inspect_cms",
    "mcp__aimee-prodx__sdk_read",
    "mcp__aimee-prodx__inspect_cms",
    "mcp__aimee__products_list",
    "mcp__aimee-prod__whoami",
    "mcp__aimee__inspect_cmsx",
    "mcp__aimee__sdk_readx",
    "mcp__plugin_other_aimee__inspect_cms",
    "mcp__plugin_aimee-inspection__inspect",
    "mcp__aimee__mcp__aimee__inspect_cms",
    "SkillX",
  ]) {
    assert.doesNotMatch(name, matcher);
  }
});

test("[PCEQ-56] every packaged hooks.json carries the source matcher", () => {
  for (const path of [".dev-pack", ".public-pack", "dist"].flatMap(packagedHooks)) {
    assert.equal(JSON.parse(readFileSync(path)).hooks.PreToolUse[0].matcher, SOURCE_MATCHER, path);
  }
});

test("[PCEQ-56] sh and ps1 use the same inspect_cms tool rule", () => {
  const ps = readFileSync("aimee-shop/hooks/content.ps1", "utf8");
  const sh = readFileSync("aimee-shop/hooks/content.sh", "utf8");
  const pattern = ps.match(/tool_name -notmatch '([^']+)'/)[1];
  assert.equal(pattern, "__inspect_cms$");
  assert.equal(pattern, sh.match(/tool ~ \/([^/]+)\//)[1]);
  assert.match(sh, /depth == 1 && key == "tool_name"/);
});

function inspectCases(run) {
  for (const [i, name] of [...PROD, ...INSPECT].entries()) {
    const input = name.endsWith("__inspect_cms") ? { version: "draft", slug: "home" } : { method: "cms.entries.get" };
    assert.match(run("s" + i, name, input).additionalContext, /aimee:content/, name);
    assert.equal(run("s" + i, name, input), "", "second call " + name);
  }
  assert.match(run("prod-theme", "mcp__aimee-prod__sdk_write", { method: "stores.configuration.patchTheme" }).additionalContext, /aimee:content/);
  assert.equal(run("unrelated", "mcp__aimee-prod__sdk_read", { method: "products.list" }), "");
  assert.equal(run("unrelated", "mcp__aimee-prod__sdk_destructive", { method: "orders.cancel" }), "");
  const nested = { method: "products.list", args: { tool_name: "mcp__aimee__inspect_cms", note: "__inspect_cms" } };
  assert.equal(run("nested", "mcp__aimee-prod__sdk_read", nested), "");
  assert.equal(run("nested", "mcp__aimee-prod__sdk_read", { method: "products.list", q: "{\"method\":\"cms.entries.get\"}" }), "");
  assert.match(run("nested", "mcp__aimee-prod__inspect_cms", { query: "header" }).additionalContext, /aimee:content/);
  for (const skill of ["aimee:content", "aimee-dev:content"]) {
    assert.equal(run("loaded-" + skill.length, "Skill", { skill }), "");
    for (const name of [...PROD, ...INSPECT]) {
      assert.equal(run("loaded-" + skill.length, name, { method: "cms.entries.get" }), "", name);
    }
  }
}

test("[PCEQ-56] sh hook reminds once on aimee-prod and inspect_cms calls only", (t) => {
  const run = hook(t);
  inspectCases(run);
});

test("[PCEQ-56] ps1 hook reminds once on aimee-prod and inspect_cms calls only", (t) => {
  if (!PWSH) return t.skip("pwsh and powershell are not on PATH");
  inspectCases(ps1Hook(t));
});
