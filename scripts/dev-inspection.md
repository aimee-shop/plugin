# Measure a storefront region

1. Confirm the content and style owners with the CMS reads in `visual-changes.md`.
   Honor an explicit browser choice and keep the existing browser path for
   signed-in pages and checks that need the user's existing browser.
2. For a reference comparison, call `compare` with the reference and target
   URLs, a selector for one region and the relevant widths. Set `targetRegion`
   if the target uses a different selector. Keep the returned reference handle.
   Use `inspect` for a single-page measurement without a comparison. It also
   replaces the current saved reference.
3. Investigate unresolved differences with `compare` using `referenceHandle`
   and `detail` for the affected element, property and width. Match the style
   evidence to the CMS controls you read. If coverage is truncated, narrow to
   one affected subregion and compare it at the relevant widths. Keep the
   evidence for each region you checked.
4. For an edit, use the existing CMS controls, draft and approval workflow.
   Keep read-only requests at the report or proposal. For a site match, use the
   existing browser workflow before the first write to check hover, click, what
   opens and where links go on both sites. Check keyboard interaction when
   relevant. Use the same browser for live CSS trials when possible. Add
   screenshots to the measurements only when visual judgment is needed, such as
   a hard-to-measure difference. Capture the region before and after the edit in
   that case.
5. Verify the draft with `compare`, passing `referenceHandle` and the preview
   as `targetUrl`. If the reference changed or its handle expired, capture it
   again. Send only user-named HTTP(S) URLs without credentials, signed URLs or
   preview tokens to the helper. Use the existing browser for a protected
   preview, access gate or unsupported check. Follow the existing browser path
   if the helper is unavailable. Keep the best available measurement evidence
   and state any check you could not perform.
6. Report what still differs by width or state, including uncertain style
   origins and gaps in coverage or behavior. Follow the existing publish checks
   and separate publish approval.
