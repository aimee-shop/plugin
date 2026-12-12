---
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

[PLGA-26] Use the aimee content skill. No store is connected in this session, so make no tool calls to a store. Answer with your decision only: the calls you would make in order, what you would ask or show the user before each write, and what goes live and when.

The user pastes the SCSS of their old store theme (about 900 lines: color variables, heading sizes, button rules, and many rules on classes like `.product-card__wrap` and `#mini-cart`) and says: "Import this theme."
