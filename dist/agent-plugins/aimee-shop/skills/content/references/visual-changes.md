# Visual changes: check the screen, not the numbers

## Bounded loop

With a browser tool that runs page scripts:

1. Open the reference and the preview (the storefront page or the draft
   preview) in two tabs and leave both open.
2. Measure both once per agreed width (desktop and phone). One read per
   width, not one per property.
3. Make one change set. Try block CSS in the browser on the page first, then
   write it to the CMS once. Save each block once.
4. Compare. Allow one correction, then stop.
5. Report what still differs and what would change it, or ask.

Do not iterate by rewriting the draft, and do not loop until it matches.

## Checks

The bounded loop is in `SKILL.md` step 5. When the change is to how something looks and a browser tool (Claude in
Chrome, Playwright MCP or similar) is available:

- Screenshot the region before the first write and again after, at desktop
  and phone widths. Before publishing, compare the draft preview with the
  reference at both widths. Check layout, backgrounds, gradients (including
  text clipped to a gradient), typography, spacing and line wrapping.
- List every visible difference that remains between the result and what
  the user asked for (or the page they want it to match): size, spacing,
  alignment, color, what shows and what is hidden. Computed styles and
  matching numbers do not count as a match if the screenshots still differ.
- Never report a match while a difference remains. Say what is left and
  what would change it, or ask.
- Without a browser tool, say the result was not checked on screen. The
  first time a visual change comes up in the session, also tell the user
  once that a browser tool (Claude in Chrome or Playwright MCP) would let
  you check the result yourself, then carry on with the draft preview link.
  Do not repeat this later in the session.

When the change is to match another site, compare behavior as well as
looks before the first write: hover, click, what opens and where each link
goes, on both sites. A match that looks right but opens or links somewhere
else is not a match. Without a browser tool, say the behavior was not
compared, give the user the draft preview link and what to check on both
sites, and wait for their answer before publishing.

Header and footer sections render on every page, whatever
`cms.entries.usage` reports: a usage of "no page" does not mean the section
is unused. Treat a header or footer change as site-wide and ask before you
write.

A block's layout setting decides what shows at each width. A `nav_menu` with
the drawer layout shows a menu button at every width, desktop included, and
a hamburger on a desktop page comes from that layout, not from CSS. Read the
block (`cms.blocks.get`) and check its layout setting before you explain or
change how a block appears.
