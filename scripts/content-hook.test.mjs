import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
