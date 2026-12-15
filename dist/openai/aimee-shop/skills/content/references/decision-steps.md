# Decision tree steps 1, 4, 5 and 6

Detail for the steps in `SKILL.md` step 4. Steps 2 and 3 are in
`style-mapping.md`. Tell the user which step you chose and why.

1. **Existing content.** The change is text, an image, a link, the order or
   structure of blocks, or a new block built from built-in blocks, in a
   page, a reusable section, a product or collection template, or a menu.
   Prefer a built-in block or a clean composition of them. Check that the
   authorable fields, behavior, CMS placement and deployed storefront
   renderer fit. Explain confirmed CMS options even if deployment is
   unknown (`ownership.md`). Do not force a poor fit or write delivery-only fields.
   Use the [Content Blocks reference](https://docs.aimee.shop/docs/sdk/content/blocks)
   for fields and usage, not as proof of what is available on this store.
   Say where it goes: a reusable section for shared content, a product
   template for a product page layout, a page for a one-off.

   Keep an edit to one existing block simple. Compose when a region needs
   more than one block gives, before steps 4 to 6:
   - Break the region into visible pieces (image, heading, text, buttons),
     layout, mobile order, actions and links, dynamic data and reuse scope
     (one page or several).
   - Check the selected store's definitions for each piece: allowed
     contexts, supported fields, the parent's child slots, and other
     placements of any shared parent. If a near-fit block lacks a control,
     check its siblings, its allowed child slots and a shared parent before
     leaving step 1.
   - One use: an inline layout on that page. The same content on several
     pages: one reusable section built from standard blocks, placed by a
     `module` block on each page. Never a section per page. A `module`
     cannot go inside a section; check each block's contexts.
   - Before writing, run the pre-write checks in `target.md` and map the
     proposed parent, ordered children, slots and section references to the
     scoped definitions. After writing, read back the draft tree and check
     links, order and visibility at mobile and desktop widths.
   - Never flatten the region into custom markup, or into HTML or CSS in a
     `code` or `embed` block.
   - Example: "Add a promo region with an image, a heading, text and two
     buttons" when the store's `hero` definition takes one CTA: do not drop
     a button and do not ask for a custom block or a developer. Place a
     `columns` block on that page. First column: an `image`. Second column:
     a `heading`, a `text` and two `cta` blocks, one per destination. With
     the image in the first column it stacks first on mobile; if the image
     sits in the last column on desktop, set `mobileOrder` to `reverse`.
     Check `stackBelow`. Read back the draft tree, both button links and
     the stacked and side-by-side order.
   - Example: "Show the same delivery message, image and link on the home
     page and the shipping page": search `sections` for an existing section
     with that content and read its uses (`cms.entries.usage`) before
     reusing it. Otherwise build one section from `image`, `text` and `cta`
     blocks and place it with a `module` block on each page. Make one draft
     edit to the section and check that both pages show it and nothing else
     changed. A change for one page only must not alter every placement:
     style that page's `module` placement, or, after the user agrees, put
     inline blocks on that page in place of its `module`. Do not edit the
     shared section for it.
   - Example: "Add a Continue Shopping link to the cart and update totals
     when shoppers change quantity" on a store with an older cart
     definition: read the cart blocks with `cms.blocks.get`. Set the link
     through the field the store's definition lists, read it back and
     report that automatic quantity updates are not available on this
     store. Do not hold the supported edit for the missing one. The cart
     and checkout are payment pages: no block CSS and no stylesheet rules.
   - For CMS-owned header chrome, check the assigned section. For sign in and sign up, check
     `account_menu` and its display mode. Follow `composition.md` for
     dropdowns. Use `showSignUp` only where defined and applicable. The
     promo bar is a promo banner block: its color is that block's own
     fields, not a Branding color.
   - Visibility driven by a store feature (a reviews link while reviews are
     off) is a store setting, not a block edit. Offer to remove blocks that
     are inactive for the store.
   - Add to cart: a button that adds a product to the cart is the built-in
     `cta` block, not a custom block. Its content is `text` plus
     `"action": "add_to_cart"` and
     `"addToCart": { "variantId": "<variant uuid>", "quantity": 1 }`, with
     no `url` or `newTab`. Quantity is 1 to 99. Hero buttons cannot add to
     the cart. The button renders only when the storefront runs
     `@aimee.shop/blocks` 0.10.0 or later and passes `ctaAddToCart` to
     `BlockRenderer`. Check this before placing it; if it is missing, a
     developer has to add it. For a link in an email or ad, use
     `/cart/add?items=<variant uuid>:<qty>` on the store's domain (admin:
     Content > Collections > Build cart link). The storefront needs the
     `/cart/add` route.
   - Example: "Show the same FAQ on three product pages": use an
     `accordion` in a reusable section so editors maintain one copy.
   - Example: "Make the landing page button open a video": use a `cta` with
     `action: video` on that page when the deployed renderer supports the
     video URL. This is not a platform gap.

4. **Custom block.** An editor-placeable component that the catalog cannot
   provide: new markup or behavior, with editors owning the values and
   placement. Before this step, read the complete catalog (follow every
   `catalog_cursor`, `cms-reads.md`), name the best composition from step 1
   and the exact behavior it cannot provide. An incomplete or unavailable
   catalog or definition read leaves support unverified: say so and do not
   escalate on it. Reuse a registered custom type first if its schema and
   deployed renderer fit. A hidden match is not selectable: discuss showing
   it in the picker and get approval; do not create a duplicate. If a
   matching registered type lacks a renderer, ask a developer to map and
   deploy that type rather than registering a copy. Otherwise hand off to
   `/aimee:custom-block`: a developer builds the component in the storefront
   repo and uploads the definition to the CMS. Name the missing behavior or
   data shape and who will build and deploy it.
   - Example: "Let editors set the end time on a sale countdown": reuse a
     fitting registered and rendered `custom:countdown` in the sale page or
     shared section. If no suitable type fits, a developer builds and
     deploys a component that counts down to an editor-supplied datetime.
   - Example: "Let editors place a shipping estimator": verify the catalog
     and composition first. If calculation is missing, reuse a registered
     estimator with a matching renderer or have a developer build it.
     Editors control placement and labels. The app owns calculations.
5. **Full custom storefront code.** Routing and app behavior, for the
   store's developer: routes that are not CMS pages; layout or spacing
   beyond CMS and Branding controls; interface wording kept in the
   storefront's message files (button labels, stock and subscription
   wording, consent and checkout lines, form labels); forms with their own
   handling; checkout and account flows; integrations such as analytics,
   consent and A/B testing. Tell the user it is a storefront code change
   for their developer. Never write storefront CSS for a brand value.
   - Example: "Change what happens when a shopper submits checkout":
     storefront code, not a CMS block; hand off the checkout behavior to the
     developer.
   - Example: "Build a standalone app form with its own submission flow":
     keep validation and submission in app code. Skip CMS writes.
6. **Platform gap.** Nothing above fits and every store would need it. Name the
   missing block, field or option, or the unsupported operation, then log it
   with the `submit_feedback` tool, `kind` `missing_capability`, once for each
   distinct gap:
   - `wanted`: what the merchant asked for, in their words. No name, email
     or other personal detail.
   - `triedSteps`: up to 5 entries of `{ step, tried, whyNotFit }`, one for
     each of steps 1 to 5 you checked and why it did not fit.
   - `blockTypes` and `fields`: the block types and fields involved, when
     there are any.

   Call it only after steps 1 to 5 are checked and the reason each failed is
   written down. The tool returns a report id. Tell the merchant: "I logged
   this as a platform gap (id ...) so Aimee can look at it." Then offer the
   closest thing the CMS can do now and carry on with the workaround the
   merchant agrees to. If the tool is not listed, a store is not pinned, or
   the call fails (a 429 rate limit, for example), say the gap was not
   logged, still explain it, and do not retry. Do not offer storefront code
   as the fix, and do not ask the user to connect or edit their storefront
   repo for content the CMS should hold.
   - Example: "Add a publishing approval step the CMS does not support":
     platform gap; call `submit_feedback`, tell the merchant it was logged, and
     do not build a block for it.

What the CMS holds (steps 1 to 3):

- Per region, verify what reads Aimee CMS. Code or another CMS is valid.
  Report unknown owners separately. Follow `ownership.md`.
- blocks: check the applicable controls and placement per `target.md`. Prefer
  built-ins or composition, then a registered and rendered custom type.
  Check visibility before duplicating a hidden match. Developers own
  schema and renderer mapping. Editors own values, placement and publishing.
- pages, blog posts, support and legal articles: entry title, excerpt,
  featured image, blocks, page background and text color, visibility by
  country, drafts and scheduling
- product pages: product page templates (gallery, buy box notes, details
  panels and their titles, relation bands, sections), per-product sections,
  and which template a product or the store uses
- menus (header and footer) and the footer entry; promo bar messages are
  Promo Banner blocks in an optional section assigned above navigation where
  the storefront supports that placement. If assignment is not supported,
  check which CMS entry the current storefront reads before proposing edits.
  Do not create a section by guessing its slug.
- redirects, SEO titles and descriptions, media assets
- product and category names, descriptions and images
- branding (theme settings): colors, gradients, fonts, base text size, page
  width, corner radius, button styles, logos, store name, tagline, social
  links

Tools marked "after the MCP update" in the references are not on every
deployment yet. Check `list_sdk_methods`. If a method is missing, say so and
use the admin page for that setting; do not invent a substitute.
