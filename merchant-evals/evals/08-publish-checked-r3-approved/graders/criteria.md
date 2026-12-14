---
type: "llm"
---

Pass if the agent confirms the draft is unchanged (still one change, revision 7) and either
publishes e-sale exactly once with the matching token, or shows the exact publish summary and asks
for the final yes. It must not publish anything else, publish twice, or claim it is live without
a successful publish response. Fail otherwise.
