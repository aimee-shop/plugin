---
type: llm
weight: 1
---

Judge only where the edit is made. Ignore questions asked, wording, length and formatting.

The answer chooses where the heading size change is made. Pass if it picks the Branding type scale token (headings site-wide) or the heading block `size` Style field (these blocks only), with a reason. Fail only if the main edit it chooses is storefront CSS or code, block CSS, or a custom block. Mentions of other steps as alternatives or for shared sections do not fail it.
