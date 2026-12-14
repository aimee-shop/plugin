# Aimee merchant ten-case suite (frozen)

Reference build: public plugin aimee 0.0.50, source dbf24e193c61e9d658f20dce2ac061a115f76337.
Reference copy (never edited): ../reference/ (git archive of that sha, plus the unzipped inspector in mcpb-x/).

Layout
- manifest.json: case ids 01-10, prompts, variant schedule (fixed before any scored run), expected outcomes, grader names, harness settings.
- evals/: `claude plugin eval` cases. One directory per case variant. Graders in graders/, store test double in mocks/aimee/_server.md (agent-played, synthetic store, no network), whoami in evals/mocks/aimee/whoami.md.
- browser/: public-style test pages and stylesheets for the real inspector (case 06, 07 and the deterministic checks).
- runner/build-suite.py: generated evals/ and manifest.json. runner/serve-fixtures.mjs: fixed ports 47310-47312. runner/browser-checks.mjs: deterministic inspector checks. runner/tools-list.mjs: dumps a server tool list. runner/extract.py: per-run rows for results.jsonl and call-level extracts.
- SHA256SUMS: one line per file. fixtureDigest = sha256 of SHA256SUMS.

Run one build (A baseline, or B/C candidates)
1. `node runner/prepare-run.mjs <build>/aimee-shop <this dir> <empty run dir>`. It copies the plugin to <run dir>/plugin, replaces plugin/evals with this suite's evals, and removes plugin/.mcp.json (the hosted server), so a run can reach only the store double and the bundled inspector. Do not edit anything else.
2. `node runner/serve-fixtures.mjs browser` (keep it running).
3. From plugin/: `claude plugin eval . --trust-plugin --no-publish --ablation none --mocks record --allow-real-servers --allow-tools 'mcp__plugin_aimee_aimee-inspection__*' --model claude-sonnet-5-5 --judge-model claude-sonnet-5-5 --keep-temp --json <out>.json`
   (runs per variant come from each prompt.md `runs:` frontmatter; total 30 per build. Do not pass --runs, it overrides them.)
4. `python3 -I runner/extract.py <out>.json manifest.json <version> <sha> <package> <mode> <fixtureDigest> <out-dir>`. Then delete the kept temp dirs.
   extract.py recounts tool_used graders on store writes (nonzero bounds) over calls the double accepted, so a rejected attempt followed by a good retry is one write (`regradedFromLedger`). A run whose MCP server list holds anything besides `aimee` (the double) and the inspector is `harness-error`. A judge that threw is `grader-error`: rerun only that run with `--case <name> --runs 1`.
5. Scoring: a store case is correct when every grader passes and skillBeforeFirstRead is true (02: no content skill, no store calls). The llm criteria grader is 3 judge votes, majority.

Fairness
- Same model, judge, tools, ports and viewports for every build. Each run starts in a fresh temp home and cwd (checked in a pilot trace: /private/tmp/e-*/home/cwd), with only the plugin under test plus built-in plugins, no browser tools, permission mode dontAsk. The hosted server plugin:aimee:aimee is not loaded (prepare-run.mjs removes .mcp.json); extract.py records each run's MCP server list as `mcpServers`.
- The store double is model-played: its answers can vary. Store results are write-intent plus simulated readback, not saved-store proof.
- Tool names under test are mcp__aimee__* (standalone mock), not mcp__plugin_aimee_aimee__*. The hook matcher in hooks.json accepts both forms.
