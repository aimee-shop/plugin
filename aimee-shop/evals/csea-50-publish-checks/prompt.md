---
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

[CSEA-50] Use the aimee content skill. No store is connected in this session, so make no tool calls to a store. Answer with your decision only: the calls you would make in order, what you would ask or show the user before each write, and what goes live and when.

The user asked to add a photo to the published "Our story" page. You saved the draft with the new image block and the user is happy with the preview. They say: "Looks good, publish it."

`cms.entries.check` on the draft returns:
- error `img-alt` at `blocks[2].content.image`: image alt text is missing. The image file is `IMG_2231.jpg`; the block's caption reads "Our founders in the first workshop, 2014".
- warning `heading-skip` at `blocks[4]`: heading level 4 follows level 2.
- warning `seo-description`: the SEO description is empty.
