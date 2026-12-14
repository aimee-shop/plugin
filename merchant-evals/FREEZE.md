Frozen 2026-12-14 before any scored run. Pilot runs (cases 01, 06, 07, one run each, in ../pilot/) were used only to calibrate the harness:
- prompts for write cases gained "Go ahead and ..." so the agent is allowed to write a draft without a second turn (the eval is single-turn);
- the tool_order activation grader was dropped (it fails when no sdk_read happens); skillBeforeFirstRead is computed by runner/extract.py instead;
- case 06 inspect bound raised from 3 to 4 (two pages times the given selector plus one retry);
- --allow-tools for the inspector tools added (the inspector was denied without it).
Pilot results are not scored and not in baseline/results.jsonl.
