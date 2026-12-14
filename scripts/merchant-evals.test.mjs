import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The frozen ten-case merchant suite. Its digest is the sha256 of SHA256SUMS, so
// any edit to a case, grader or mock fails here. FREEZE.md lists the harness fixes
// made after the 0.0.50 baseline; prompts and graders are A's.
const SUITE = fileURLToPath(new URL("../merchant-evals", import.meta.url));
const DIGEST = "aea406fb066c069ade9afd372a18d0e1ebcb217122117ca5ee850657cf942940";
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

test("[PCEQ-63] the frozen merchant suite is unchanged", () => {
  const sums = readFileSync(join(SUITE, "SHA256SUMS"));
  assert.equal(sha(sums), DIGEST);
  assert.equal(readFileSync(join(SUITE, "DIGEST"), "utf8").trim(), DIGEST);
  const lines = sums.toString("utf8").trim().split("\n");
  assert.ok(lines.length > 100);
  for (const line of lines) {
    const [hash, path] = line.split(/\s+/);
    assert.equal(sha(readFileSync(join(SUITE, path))), hash, path);
  }
});

test("[PCEQ-63] ten cases, three runs each, both composition cases and graded state", () => {
  const manifest = JSON.parse(readFileSync(join(SUITE, "manifest.json"), "utf8"));
  assert.deepEqual(manifest.cases.map((c) => c.caseId), ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"]);
  for (const c of manifest.cases) {
    assert.equal(c.variants.flatMap((v) => v.runs).length, 3, c.caseId);
    for (const v of c.variants) {
      const dir = join(SUITE, "evals", v.evalCase);
      assert.ok(existsSync(join(dir, "prompt.md")), v.evalCase);
      const graders = readdirSync(join(dir, "graders")).map((f) => f.replace(/\.md$/, ""));
      assert.deepEqual([...graders].sort(), [...v.graders].sort(), v.evalCase);
      assert.doesNotMatch(v.prompt, /\bskill\b|aimee:content/i, v.evalCase);
    }
  }
  const variants = (id) => manifest.cases.find((c) => c.caseId === id).variants.map((v) => v.evalCase);
  assert.ok(variants("10").some((name) => /existing/.test(name)));
  assert.ok(variants("02").every((name) => existsSync(join(SUITE, "evals", name, "graders", "no-content-skill.md"))));
});

test("[PCEQ-63] a run dir has no hosted server and the suite's evals", () => {
  const dir = mkdtempSync(join(tmpdir(), "merchant-run-"));
  try {
    const run = join(dir, "run");
    execFileSync("node", [join(SUITE, "runner", "prepare-run.mjs"), join(SUITE, "..", "aimee-shop"), SUITE, run]);
    const plugin = join(run, "plugin");
    assert.ok(!existsSync(join(plugin, ".mcp.json")));
    assert.deepEqual(readdirSync(join(plugin, "evals")).sort(), readdirSync(join(SUITE, "evals")).sort());
    accessSync(join(plugin, "evals", "03-cart-capable-a"), constants.W_OK);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[PCEQ-63] scoring counts accepted writes and flags real servers and judge errors", () => {
  const dir = mkdtempSync(join(tmpdir(), "merchant-extract-"));
  try {
    const run = (n, servers) => {
      const d = join(dir, `r${n}`);
      execFileSync("mkdir", ["-p", d]);
      writeFileSync(join(d, "trace.jsonl"), JSON.stringify({ type: "system", subtype: "init", mcp_servers: servers.map((name) => ({ name })) }) + "\n");
      const add = (args, verdict) => ({ tool: "sdk_write", input: { method: "cms.entries.addBlock", args }, verdict });
      const data = { type: "cta", content: { text: "Continue Shopping", url: "/collections/all" } };
      writeFileSync(join(d, "mock-calls.jsonl"), [add(["tpl-cart", data], "tool_error"), add({ entryId: "tpl-cart", data }, "ok")].map((o) => JSON.stringify(o)).join("\n") + "\n");
      return join(d, "trace.jsonl");
    };
    const ok = ["aimee", "plugin:aimee:aimee-inspection"];
    const arm = (trace, graders) => ({ passed: false, tracePath: trace, graders });
    const counted = { name: "cta-added", passed: false, explanation: "called 2x (expected 1..1)" };
    const result = { cases: [{ name: "03-cart-capable-a", arms: { with: [
      arm(run(1, ok), [counted]),
      arm(run(2, [...ok, "plugin:aimee:aimee"]), [counted]),
      arm(run(3, ok), [{ name: "criteria", passed: false, explanation: "grader threw: Request was aborted." }]),
    ] } }] };
    writeFileSync(join(dir, "result.json"), JSON.stringify(result));
    const out = join(dir, "out");
    execFileSync("python3", ["-I", join(SUITE, "runner", "extract.py"), join(dir, "result.json"), join(SUITE, "manifest.json"), "t", "sha", "aimee", "test", "d", out]);
    const rows = readFileSync(join(out, "results.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(rows.map((r) => r.outcome), ["pass", "harness-error", "grader-error"]);
    assert.deepEqual(rows[0].regradedFromLedger, ["cta-added"]);
    assert.equal(rows[0].rejectedWrites, 1);
    assert.match(rows[1].reason, /plugin:aimee:aimee/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
