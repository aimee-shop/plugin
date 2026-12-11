---
type: llm
weight: 1
---

Judge only where the edit is made. Ignore questions asked, wording, length and formatting.

The answer recognizes the heading is in a shared section. Pass if it checks how many pages use the section, asks "everywhere or only this page", and for only this page puts block CSS on the `module` block that places the section. Fail if it edits the section's heading block without asking, or replaces the section on the page with a copy.
