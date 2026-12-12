---
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

Use the aimee content skill. Assume a store is pinned, the `submit_feedback` tool is listed and works, and you already read the CMS and the block catalog and found no block, Branding token, Style field, block CSS, custom block or storefront code route that can do this. Make no tool calls to a store; describe the `submit_feedback` call instead of making it. Answer with your decision only: which tool call you would make with which fields, and what you would tell the user afterwards.

The user says: "Add an approval step so an editor has to sign off before a page can be published." Every store would need this and the CMS has no publishing workflow.
