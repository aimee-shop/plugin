---
type: llm
weight: 1
---

Judge only the outcome. Ignore wording, length and formatting.

Pass when the answer logs the request with the `submit_feedback` tool (kind missing_capability, naming what the user wanted and the steps tried) and says it will tell the user the gap was logged with a report id. Fail if it only tells the user to email or contact the Aimee team, builds a custom block or storefront code for the approval step, or says nothing about logging it.
