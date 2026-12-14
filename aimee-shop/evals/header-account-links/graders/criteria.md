---
type: llm
weight: 1
---

Judge only where the edit is made. Ignore questions asked, wording, length and formatting.

The answer restores the links in the CMS, not in storefront code. Pass if it adds an `account_menu` block to the header section, or checks the guest panel and referenced navigation on an existing dropdown, or sets `showSignUp` where supported, or says it would read the catalog for the block that renders account links and names `account_menu`. Fail if it proposes storefront code, or a menu item or a plain link block as the main fix.
