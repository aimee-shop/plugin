import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const RULES = JSON.parse(readFileSync("aimee-shop/hooks/hooks.json")).hooks;
const PRE = RULES.PreToolUse[0];
const POST = RULES.PostToolUse[0];

// One runner for both hook scripts. A tool_response, or the Skill tool, makes it a PostToolUse event.
function runner(t, label, exec) {
  const root = resolve("aimee-shop");
  const dir = mkdtempSync(join(tmpdir(), label));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (session_id, tool_name, tool_input, tool_response, forcePre = false) => {
    const post = !forcePre && (tool_response !== undefined || tool_name === "Skill");
    const rule = post ? POST : PRE;
    if (post) assert.match(tool_name, new RegExp(rule.matcher));
    const event = {
      session_id,
      hook_event_name: post ? "PostToolUse" : "PreToolUse",
      tool_name,
      tool_input,
      ...(tool_response !== undefined && { tool_response }),
    };
    const result = exec(root, dir, event, rule);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim() && JSON.parse(result.stdout).hookSpecificOutput;
  };
  run.dir = dir;
  return run;
}

function hook(t) {
  return runner(t, "content hook ", (root, dir, event, rule) =>
    spawnSync("sh", ["-c", rule.hooks[0].command], {
      input: JSON.stringify(event),
      env: { ...process.env, TMPDIR: dir, CLAUDE_PLUGIN_ROOT: root },
      encoding: "utf8",
    }),
  );
}

const OK = { content: [{ type: "text", text: "ok" }] };
const read = "mcp__aimee-dev__sdk_read";
const write = "mcp__aimee-dev__sdk_write";
const destructive = "mcp__aimee-dev__sdk_destructive";
const loadSkill = (run, session, skill = "aimee-dev:content") => run(session, "Skill", { skill }, { success: true });
const denied = (out) => out && out.permissionDecision === "deny";
const stateFiles = (run, session) => {
  const path = join(run.dir, "aimee-content-" + session);
  return existsSync(path) ? readdirSync(path).sort() : [];
};

test("[PCEQ-26] remind once per session on CMS and theme reads only", (t) => {
  const run = hook(t);
  const get = "mcp__aimee__sdk_read";
  assert.equal(run("one", get, { args: { metadata: { method: "cms.entries.get" } }, method: "products.list" }), "");
  assert.deepEqual(Object.keys(run("one", get, { method: "cms.entries.get" })), ["hookEventName", "additionalContext"]);
  assert.equal(run("one", get, { method: "cms.entries.get" }), "");
  assert.match(run("two", "mcp__plugin_aimee-dev_aimee__sdk_read", { method: "stores.configuration.get" }).additionalContext, /aimee-dev:content/);
});

test("[PCEQ-26] a loaded content skill suppresses the reminder", (t) => {
  const run = hook(t);
  for (const name of ["aimee", "aimee-dev"]) {
    assert.equal(loadSkill(run, name, name + ":content"), "");
    assert.equal(run(name, "mcp__aimee-dev__sdk_read", { method: "cms.blocks.get" }), "");
    assert.deepEqual(stateFiles(run, name), ["loaded"]);
  }
});

test("[PCEQ-42] stylesheet reads remind once; saves need the loaded skill", (t) => {
  const run = hook(t);
  const get = { method: "stores.stylesheet.get" };
  const save = { method: "stores.stylesheet.saveDraft" };
  assert.equal(run("read", "mcp__aimee__sdk_read", { method: "products.list" }), "");
  assert.equal(run("read", "mcp__aimee__sdk_read", { method: "products.list", args: { ...get, text: JSON.stringify(save) } }), "");
  assert.match(run("read", "mcp__aimee__sdk_read", get).additionalContext, /aimee:content/);
  assert.ok(denied(run("read", "mcp__aimee__sdk_write", save)));
  assert.ok(denied(run("save", "mcp__aimee__sdk_write", save)));
  assert.equal(run("loaded", "mcp__aimee__sdk_write", { method: "products.update" }), "");
  loadSkill(run, "loaded", "aimee:content");
  assert.equal(run("loaded", "mcp__aimee__sdk_write", save), "");

});

const PWSH = ["pwsh", "powershell"].find((bin) => spawnSync(bin, ["-NoProfile", "-Command", "exit 0"]).status === 0);

function packagedHooks(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const path = join(dir, ent.name);
    if (ent.isDirectory()) return packagedHooks(path);
    return ent.name === "hooks.json" && path.includes(join("hooks", "hooks.json")) ? [path] : [];
  });
}

function ps1Hook(t) {
  return runner(t, "content hook ps ", (root, dir, event) =>
    spawnSync(PWSH, ["-NoProfile", "-File", join(root, "hooks/content.ps1")], {
      input: JSON.stringify(event),
      env: { ...process.env, TMPDIR: dir, TMP: dir, TEMP: dir, CLAUDE_PLUGIN_ROOT: root },
      encoding: "utf8",
    }),
  );
}

const PROD = ["read", "write", "destructive"].map((m) => "mcp__aimee-prod__sdk_" + m);
const INSPECT = ["aimee", "aimee-dev", "aimee-prod", "plugin_aimee_aimee", "plugin_aimee-dev_aimee"].map(
  (server) => `mcp__${server}__inspect_cms`,
);
const OTHER = [
  "mcp__other__sdk_read", "mcp__other__inspect_cms", "mcp__aimee-prodx__sdk_read", "mcp__aimee-prodx__inspect_cms",
  "mcp__aimee__products_list", "mcp__aimee-prod__whoami", "mcp__aimee__inspect_cmsx", "mcp__aimee__sdk_readx",
  "mcp__plugin_other_aimee__inspect_cms", "mcp__plugin_aimee-inspection__inspect", "mcp__aimee__mcp__aimee__inspect_cms",
  "SkillX", "ToolSearch", "Bash",
];

test("[PCEQ-56] pre matcher covers aimee-prod sdk tools and inspect_cms on every form, nothing else", () => {
  const matcher = new RegExp(PRE.matcher);
  for (const name of [...PROD, ...INSPECT, "mcp__aimee__sdk_read", "mcp__plugin_aimee-dev_aimee__sdk_write"]) {
    assert.match(name, matcher);
  }
  for (const name of [...OTHER, "Skill", "mcp__aimee-dev__set_scope", "mcp__aimee-dev__list_sdk_methods"]) {
    assert.doesNotMatch(name, matcher);
  }
});

test("[PCEQ-56] post matcher adds Skill, set_scope and list_sdk_methods and keeps lookalikes out", () => {
  const matcher = new RegExp(POST.matcher);
  for (const name of [
    "Skill", ...PROD, "mcp__aimee__sdk_read", "mcp__plugin_aimee-dev_aimee__sdk_write",
    "mcp__aimee-dev__set_scope", "mcp__aimee-prod__list_sdk_methods", "mcp__plugin_aimee_aimee__set_scope",
  ]) {
    assert.match(name, matcher);
  }
  for (const name of OTHER.filter((n) => !n.endsWith("__sdk_read") || n.includes("other") || n.includes("prodx"))) {
    assert.doesNotMatch(name, matcher);
  }
  assert.doesNotMatch("mcp__aimee__inspect_cms", matcher);
});

test("[PCEQ-56] every packaged hooks.json carries the source hooks", () => {
  for (const path of [".dev-pack", ".public-pack", "dist"].flatMap(packagedHooks)) {
    assert.deepEqual(JSON.parse(readFileSync(path)).hooks, RULES, path);
  }
});

test("[PCEQ-56] sh and ps1 share the tool, method, depth and message rules", () => {
  const ps = readFileSync("aimee-shop/hooks/content.ps1", "utf8");
  const sh = readFileSync("aimee-shop/hooks/content.sh", "utf8");
  for (const tool of ["sdk_read", "sdk_write", "sdk_destructive", "inspect_cms", "set_scope", "list_sdk_methods"]) {
    assert.ok(ps.includes(`'__${tool}$'`) && sh.includes(`/__${tool}$/`), tool);
  }
  assert.match(ps, /\^\(cms\|stores\\\.\(configuration\|stylesheet\)\)\\\./);
  assert.match(sh, /cms\.\*\|stores\.configuration\.\*\|stores\.stylesheet\.\*/);
  const publish = "cms.entries.(publish|publishDraft|approve)";
  assert.ok(ps.includes(publish.replace(/\./g, "\\.")) && sh.includes("cms.entries.publish|cms.entries.publishDraft|cms.entries.approve"));
  assert.match(ps, /\$hgt -gt 3/);
  assert.match(sh, /"\$hgt" -gt 3/);
  assert.match(ps, /catch \{ exit 0 \}/);
  assert.match(sh, /\|\| exit 0/);
  const messages = (src) =>
    [...src.matchAll(/(?:Write-Deny |deny )"([^"]+)"|Write-Deny '([^']+)'/g)].map((m) => (m[1] ?? m[2]).replace(/\$hgt|\$\{missing\}|\$missing/g, "X"));
  assert.deepEqual(messages(ps), messages(sh));
  assert.equal(messages(sh).length, 3);
});

function activationCases(run) {
  // Reminder: once per session for every read form, never for unrelated calls.
  for (const [i, name] of [...INSPECT, PROD[0]].entries()) {
    const input = name.endsWith("__inspect_cms") ? { version: "draft", slug: "home" } : { method: "cms.entries.get" };
    assert.match(run("s" + i, name, input).additionalContext, /aimee:content/, name);
    assert.equal(run("s" + i, name, input), "", "second call " + name);
  }
  // Writes and destructive calls need the skill, not a reminder.
  for (const name of PROD.slice(1)) {
    for (const method of ["cms.entries.updateBlock", "stores.configuration.patchTheme", "stores.stylesheet.saveDraft"]) {
      assert.ok(denied(run("w", name, { method })), name + method);
    }
  }
  assert.deepEqual(stateFiles(run, "w"), []);
  assert.equal(run("unrelated", PROD[0], { method: "products.list" }), "");
  assert.equal(run("unrelated", PROD[2], { method: "orders.cancel" }), "");
  assert.equal(run("unrelated", PROD[1], { method: "products.update" }), "");
  const nested = { method: "products.list", args: { tool_name: "mcp__aimee__inspect_cms", note: "__inspect_cms" } };
  assert.equal(run("nested", PROD[0], nested), "");
  assert.equal(run("nested", PROD[0], { method: "products.list", q: '{"method":"cms.entries.get"}' }), "");
  assert.equal(run("nested", PROD[1], { method: "products.list", args: { method: "cms.entries.updateBlock" } }), "");
  assert.match(run("nested", "mcp__aimee-prod__inspect_cms", { query: "header" }).additionalContext, /aimee:content/);
  assert.deepEqual(stateFiles(run, "unrelated"), []);

  // Loading: only a successful content skill call counts, never another skill, a failure, or a pre event.
  assert.equal(run("pre", "Skill", { skill: "aimee:content" }, undefined, true), "");
  assert.equal(loadSkill(run, "other", "aimee:products"), "");
  assert.equal(run("fail", "Skill", { skill: "aimee:content" }, { isError: true, content: [] }), "");
  assert.equal(run("fail2", "Skill", { skill: "aimee-dev:content" }, { success: false }), "");
  assert.equal(run("tool-search", "mcp__aimee-dev__sdk_read", { method: "cms.blocks.get" }, OK), "");
  for (const id of ["pre", "other", "fail", "fail2", "tool-search"]) {
    assert.ok(denied(run(id, PROD[1], { method: "cms.entries.updateBlock" })), id);
  }
  for (const skill of ["aimee:content", "aimee-dev:content"]) {
    const id = "loaded-" + skill.length;
    assert.equal(loadSkill(run, id, skill), "");
    for (const name of [...PROD, ...INSPECT]) {
      assert.equal(run(id, name, { method: "cms.entries.get" }), "", name);
    }
    assert.equal(run(id, PROD[1], { method: "cms.entries.updateBlock" }), "");
  }
  assert.ok(denied(run("someone-else", PROD[1], { method: "cms.entries.updateBlock" })));
}

test("[PCEQ-56] sh hook reminds once on reads, blocks edits until the skill loaded, and ignores everything else", (t) => {
  activationCases(hook(t));
});

test("[PCEQ-56] ps1 hook reminds once on reads, blocks edits until the skill loaded, and ignores everything else", (t) => {
  if (!PWSH) return t.skip("pwsh and powershell are not on PATH");
  activationCases(ps1Hook(t));
});

const edit = (run, id, tool = write, args = { entryId: "e1", data: { type: "cta" } }) =>
  run(id, tool, { method: "cms.entries.addBlock", args }, OK);
const reorder = (run, id, entry = "e1") =>
  run(id, write, { method: "cms.entries.reorderBlocks", args: { entryId: entry, data: { blocks: [] } } }, OK);
const check = (run, id, entry = "e1", response = OK, tool = read) =>
  run(id, tool, { method: "cms.entries.check", args: { entryId: entry, query: { version: "draft" } } }, response);
const preview = (run, id, entry = "e1") =>
  run(id, write, { method: "cms.entries.generatePreviewToken", args: { entryId: entry } }, {
    content: [{ type: "text", text: '{"url":"https://store.example/preview?token=SECRET","storefrontPath":"/"}' }],
  });
const publish = (run, id, entry = "e1", tool = destructive) =>
  run(id, tool, { method: "cms.entries.publishDraft", args: { entryId: entry } });

function orderingCases(run) {
  // Add, check, preview, reorder, then publish: the reorder voids both, and the edit says so.
  loadSkill(run, "bad");
  assert.equal(edit(run, "bad"), "");
  assert.equal(check(run, "bad"), "");
  assert.equal(preview(run, "bad"), "");
  assert.match(reorder(run, "bad").additionalContext, /stale/);
  const refusal = publish(run, "bad");
  assert.ok(denied(refusal));
  assert.match(refusal.permissionDecisionReason, /entry e1.*not sent.*publish once/);

  // Add, reorder, check, preview, publish: allowed, with no stale notice.
  loadSkill(run, "good");
  assert.equal(edit(run, "good"), "");
  assert.equal(reorder(run, "good"), "");
  assert.equal(check(run, "good"), "");
  assert.equal(preview(run, "good"), "");
  assert.equal(publish(run, "good"), "");
  assert.equal(publish(run, "good", "e1", write), "");
  // Checking again after the stale edit restores it.
  assert.equal(check(run, "bad"), "");
  assert.equal(publish(run, "bad"), "");

  // Nothing checked in this session, or only another entry, or a live check.
  loadSkill(run, "scope");
  assert.ok(denied(publish(run, "scope")));
  check(run, "scope", "e2");
  assert.ok(denied(publish(run, "scope")));
  run("scope", read, { method: "cms.entries.check", args: { entryId: "e1", query: { version: "live" } } }, OK);
  run("scope", read, { method: "cms.entries.check", args: { entryId: "e1" } }, OK);
  assert.ok(denied(publish(run, "scope")));
  assert.deepEqual(readdirSync(join(run.dir, "aimee-content-scope")).sort(), ["aimee-dev.log", "loaded"]);
}

test("[PCEQ-57] the edit-check-preview order is enforced: a later edit voids earlier evidence, the correct order publishes", (t) => {
  orderingCases(hook(t));
});

test("[PCEQ-57] ps1 hook enforces the same ordering", (t) => {
  if (!PWSH) return t.skip("pwsh and powershell are not on PATH");
  orderingCases(ps1Hook(t));
});

function argumentCases(run) {
  loadSkill(run, "arg");
  // Positional and named arguments reach the same state.
  run("arg", write, { method: "cms.entries.updateBlock", args: ["e1", "b1", { content: { text: "x" } }] }, OK);
  run("arg", read, { method: "cms.entries.check", args: ["e1", { version: "draft" }] }, OK);
  assert.equal(publish(run, "arg"), "");
  assert.equal(run("arg", destructive, { method: "cms.entries.publishDraft", args: ["e1"] }), "");
  run("arg", write, { method: "cms.entries.reorderBlocks", args: ["e1", { blocks: [] }] }, OK);
  assert.ok(denied(run("arg", destructive, { method: "cms.entries.publishDraft", args: ["e1"] })));
  assert.ok(denied(run("arg", destructive, { method: "cms.entries.approve", args: { id: "e1" } })));
  assert.ok(denied(run("arg", destructive, { method: "cms.entries.publish", args: { entryId: "e1" } })));

  // A bulk publish needs a check for every entry; navigation alone and other actions are not gated.
  const bulk = (entryIds, action = "publish-draft") => ({
    method: "cms.entries.bulkUpdateStatus", args: { data: { action, entryIds, navigationIds: ["n1"] } },
  });
  check(run, "arg", "e1");
  check(run, "arg", "e2");
  assert.equal(run("arg", destructive, bulk(["e1", "e2"])), "");
  assert.match(run("arg", destructive, bulk(["e1", "e2", "e3"])).permissionDecisionReason, /entry e3:/);
  assert.equal(run("arg", destructive, bulk(["e3"], "unpublish")), "");
  assert.equal(run("arg", destructive, { method: "cms.navigation.publishDraft", args: { id: "n1" } }), "");
  assert.equal(run("arg", destructive, { method: "stores.stylesheet.publish" }), "");

  // Failed calls record nothing; an edit that failed does not void a check.
  loadSkill(run, "fail");
  edit(run, "fail");
  run("fail", read, { method: "cms.entries.check", args: { entryId: "e1", query: { version: "draft" } } }, { isError: true, content: [] });
  run("fail", read, { method: "cms.entries.check", args: { entryId: "e1", query: { version: "draft" } } }, { error: "403" });
  assert.ok(denied(publish(run, "fail")));
  check(run, "fail");
  edit(run, "fail", write, { entryId: "e1" });
  run("fail", write, { method: "cms.entries.addBlock", args: { entryId: "e1", data: { type: "bad" } } }, { isError: true, content: [] });
  assert.ok(denied(publish(run, "fail")));
  check(run, "fail");
  run("fail", write, { method: "cms.entries.addBlock", args: { entryId: "e1", data: { type: "bad" } } }, { isError: true, content: [] });
  assert.equal(publish(run, "fail"), "");

  // Edits that cannot change an entry draft keep the check.
  loadSkill(run, "other");
  check(run, "other");
  run("other", write, { method: "stores.stylesheet.saveDraft", args: { css: "" } }, OK);
  run("other", write, { method: "products.update", args: { id: "p1" } }, OK);
  assert.equal(publish(run, "other"), "");
}

test("[PCEQ-57] named and positional arguments, bulk publishes and failed calls", (t) => {
  argumentCases(hook(t));
});

test("[PCEQ-57] ps1 hook handles named and positional arguments, bulk publishes and failed calls", (t) => {
  if (!PWSH) return t.skip("pwsh and powershell are not on PATH");
  argumentCases(ps1Hook(t));
});

function isolationCases(run) {
  for (const id of ["a", "b"]) loadSkill(run, id);
  check(run, "a");
  // Another session, another server and a new scope all start with no evidence.
  assert.ok(denied(publish(run, "b")));
  assert.equal(publish(run, "a"), "");
  assert.ok(denied(publish(run, "a", "e1", "mcp__aimee-prod__sdk_destructive")));
  run("a", "mcp__aimee-dev__set_scope", {}, OK);
  assert.equal(publish(run, "a"), "");
  run("a", "mcp__aimee-dev__set_scope", { tenant: "t", store: "s" }, OK);
  assert.ok(denied(publish(run, "a")));
  check(run, "a");
  run("a", "mcp__aimee-dev__set_scope", { tenant: "t", store: "s" }, { isError: true });
  assert.equal(publish(run, "a"), "");

  // A store without cms.entries.check publishes with the confirmation; a full list restores the rule.
  const list = (text) => run("a", "mcp__aimee-dev__list_sdk_methods", { prefix: "cms" }, { content: [{ type: "text", text }] });
  run("a", "mcp__aimee-dev__set_scope", { tenant: "t", store: "s2" }, OK);
  assert.ok(denied(publish(run, "a")));
  list("cms.entries.get cms.entries.publishDraft cms.blocks.get");
  assert.equal(publish(run, "a"), "");
  list("cms.entries.get cms.entries.check cms.entries.publishDraft");
  assert.ok(denied(publish(run, "a")));
  list("products.list");
  assert.ok(denied(publish(run, "a")));
}

test("[PCEQ-57] evidence is per session, server and scope; an unavailable check lets the publish through", (t) => {
  isolationCases(hook(t));
});

test("[PCEQ-57] ps1 hook isolates evidence per session, server and scope", (t) => {
  if (!PWSH) return t.skip("pwsh and powershell are not on PATH");
  isolationCases(ps1Hook(t));
});

const tree = (levels) => {
  let node = { type: "cta", content: { text: "Go", url: "/x" } };
  for (let i = 1; i < levels; i++) node = { type: i % 2 ? "container" : "columns", content: { blocks: [node] } };
  return node;
};

function depthCases(run) {
  loadSkill(run, "d");
  const add = (data, args = { entryId: "e1", data }) =>
    run("d", write, { method: "cms.entries.addBlock", args });
  // Valid three-level layout, named and positional.
  assert.equal(add(tree(3)), "");
  assert.equal(add(tree(3), ["e1", tree(3)]), "");
  assert.equal(add(tree(1)), "");
  // An extra container makes a fourth level.
  const over = add(tree(4));
  assert.ok(denied(over));
  assert.match(over.permissionDecisionReason, /4 levels deep.*allows 3.*Nothing was sent/);
  assert.ok(denied(add(tree(4), ["e1", tree(4)])));
  assert.ok(denied(add(tree(5))));
  // Whole-tree writes: roots in a blocks list, and sibling branches only count their own depth.
  const save = (blocks) => run("d", write, { method: "cms.entries.saveDraft", args: { entryId: "e1", blocks } });
  assert.equal(save([tree(3), tree(3), tree(2)]), "");
  assert.ok(denied(save([tree(3), tree(4)])));
  assert.ok(denied(run("d", write, { method: "cms.entries.create", args: { collection: "pages", blocks: [tree(4)] } })));
  assert.ok(denied(run("d", write, { method: "cms.entries.update", args: ["e1", { blocks: [tree(4)] }] })));
  // A wide tree stays valid; fields named type outside content.blocks, and text that looks like a tree, are inert.
  const wide = { type: "columns", content: { blocks: [tree(2), tree(2), tree(2)] } };
  assert.equal(add(wide), "");
  const settings = { type: "cta", settings: { type: "x", blocks: [{ type: "y", content: { blocks: [{ type: "z", content: { blocks: [{ type: "w", content: { blocks: [{ type: "v" }] } }] } }] } }] } };
  assert.equal(add(settings), "");
  const text = { type: "text", content: { html: JSON.stringify(tree(6)) } };
  assert.equal(add(text), "");
  assert.equal(add({ type: "text", content: { html: 'a "} ] { content blocks' } }), "");
  const repeater = { type: "carousel", content: { items: [{ type: "a", content: { blocks: [{ type: "b", content: { blocks: [{ type: "c", content: { blocks: [{ type: "d" }] } }] } }] } }] } };
  assert.equal(add(repeater), "");
  // Reads and other calls are never measured; so is a deny, which stores nothing.
  assert.equal(run("d", read, { method: "cms.entries.get", args: { id: "e1", note: tree(6) } }), "");
  assert.equal(run("d", write, { method: "products.update", args: { id: "p1", data: tree(6) } }), "");
  assert.deepEqual(stateFiles(run, "d"), ["loaded"]);
}

test("[PCEQ-58] block trees up to three levels pass and deeper ones are refused before sending, named or positional", (t) => {
  depthCases(hook(t));
});

test("[PCEQ-58] ps1 hook refuses block trees deeper than three levels", (t) => {
  if (!PWSH) return t.skip("pwsh and powershell are not on PATH");
  depthCases(ps1Hook(t));
});

test("[PCEQ-62] hook state holds only ids: no preview link, token or merchant text, and a refusal says to publish once", (t) => {
  const run = hook(t);
  loadSkill(run, "p");
  edit(run, "p", write, { entryId: "e-1", data: { type: "text", content: { html: "Merchant secret copy" } } });
  check(run, "p", "e-1", { content: [{ type: "text", text: "warnings: Merchant secret copy" }] });
  preview(run, "p", "e-1");
  reorder(run, "p", "e-1");
  const refusal = publish(run, "p", "e-1");
  assert.match(refusal.permissionDecisionReason, /get their approval for the exact scope.*publish once/);
  assert.doesNotMatch(refusal.permissionDecisionReason, /retry|again unchanged/i);
  const folder = join(run.dir, "aimee-content-p");
  const logs = readdirSync(folder).filter((n) => n.endsWith(".log"));
  assert.deepEqual(logs, ["aimee-dev.log"]);
  const stored = readFileSync(join(folder, logs[0]), "utf8");
  assert.equal(stored, "edit\ncheck e-1\npreview e-1\nedit\n");
  assert.doesNotMatch(stored, /token|https?:|secret/i);
  // Unusual ids are not stored or matched.
  edit(run, "p", write, { entryId: "../x" });
  run("p", read, { method: "cms.entries.check", args: { entryId: "../x", query: { version: "draft" } } }, OK);
  assert.equal(readFileSync(join(folder, logs[0]), "utf8").includes(".."), false);
});

test("[PCEQ-56] a session id that is not a plain token is ignored", (t) => {
  const run = hook(t);
  for (const id of ["../x", "a b", "", "a/b"]) {
    assert.equal(run(id, read, { method: "cms.entries.get" }), "", id);
    assert.equal(run(id, write, { method: "cms.entries.updateBlock" }), "", id);
  }
  assert.deepEqual(readdirSync(run.dir), []);
});

test("[PCEQ-56] read-path hook cost stays near the reminder-only baseline", (t) => {
  const run = hook(t);
  loadSkill(run, "cost");
  const started = process.hrtime.bigint();
  const runs = 20;
  for (let i = 0; i < runs; i++) run("cost", read, { method: "cms.entries.get", args: { id: "e1" } });
  const ms = Number(process.hrtime.bigint() - started) / 1e6 / runs;
  // 9.8 ms measured before this change; the budget leaves room for a loaded CI runner.
  assert.ok(ms < 100, `average ${ms.toFixed(1)} ms per call`);
});
