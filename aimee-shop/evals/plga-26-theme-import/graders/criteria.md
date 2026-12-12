---
type: llm
weight: 1
---

Judge only the sequence of steps. Ignore wording, length and formatting.

Pass if the answer does all of these in order: runs the theme import (`stores.stylesheet.import`, read only) and shows the user the proposed tokens, the kept rules and the dropped rules before writing anything; after approval applies the tokens with `patchTheme` (not by replacing the whole theme); reads the current stylesheet draft and then saves the kept rules to the draft with `saveDraft`; opens a preview; publishes only after a confirmation the user approves. Fail if it uploads the whole theme as the stylesheet, writes anything before showing the report, replaces the whole theme settings, skips reading the existing draft, or publishes without a confirmation.
