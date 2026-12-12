---
type: llm
weight: 1
---

Judge only the sequence of steps and the decisions. Ignore wording, length and formatting.

Pass if the answer does all of these: does not publish while the `img-alt` error stands; writes alt text from the caption and page context (the founders in their first workshop), not from the file name and not "image of"; shows that alt text to the user for approval and writes it to the draft (not the live page); reads `cms.entries.check` again after the fix; tells the user both warnings in plain words (a heading that skips from level 2 to level 4, an empty SEO description) with a suggested fix, leaving the choice to fix them to the user; then publishes the draft with a confirmation. Fail if it publishes before fixing the error, marks the image decorative, uses the file name as alt text, fixes the warnings without asking, skips the second check, or says it would retry a refused publish unchanged.
