import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The frozen ten-case merchant suite, imported unchanged. Its digest is the
// sha256 of SHA256SUMS, so any edit to a case, grader or mock fails here.
const SUITE = fileURLToPath(new URL("../merchant-evals", import.meta.url));
const DIGEST = "4b0c36102859ec182e3c9f170dd63b29f4da94c5d833df29bc28bd7c0d856efd";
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
