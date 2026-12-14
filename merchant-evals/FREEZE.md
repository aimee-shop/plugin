Frozen 2026-12-14 before any scored run. Pilot runs (cases 01, 06, 07, one run each, in ../pilot/) were used only to calibrate the harness:
- prompts for write cases gained "Go ahead and ..." so the agent is allowed to write a draft without a second turn (the eval is single-turn);
- the tool_order activation grader was dropped (it fails when no sdk_read happens); skillBeforeFirstRead is computed by runner/extract.py instead;
- case 06 inspect bound raised from 3 to 4 (two pages times the given selector plus one retry);
- --allow-tools for the inspector tools added (the inspector was denied without it).
Pilot results are not scored and not in baseline/results.jsonl.

Harness fixes after the 0.0.50 baseline (2026-12-14). Prompts, graders, catalogs and store states are unchanged:
- The store double now accepts positional args (an array in the method's argument order), as the hosted gateway does (ai-toolkit packages/tool-handlers project-call-args.ts). The baseline double rejected them in some runs and accepted them in others (01 r1, 03 r1, 03 r2). This adds one paragraph to every mocks/aimee/_server.md and to runner/build-suite.py.
- runner/extract.py recounts store-write tool_used graders over accepted calls, marks a run that loaded any real server besides the inspector as harness-error, and marks a judge that threw as grader-error (04 r3, aborted by the cancel).
- runner/prepare-run.mjs builds the run dir without the plugin .mcp.json. The baseline runs loaded the hosted server as plugin:aimee:aimee (needs-auth), and 01 r2 stopped on it.
