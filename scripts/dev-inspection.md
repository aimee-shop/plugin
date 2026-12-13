# Measure a storefront region

1. Confirm the content and style owners with the CMS reads in `visual-changes.md`.
   Honor an explicit browser choice and keep the existing browser path for
   signed-in pages and checks that need the user's existing browser.
   Send only user-named HTTP(S) URLs without credentials, signed URLs or
   preview tokens to the helper.
2. For a reference comparison, call `compare` once with the reference and
   target URLs, a selector for one region and all requested widths. Set
   `targetRegion` if the target uses a different selector. Keep the returned
   reference handle. Use `inspect` for a single-page measurement.
3. For sampled differences, use the same target URL, region and state
   (including any `draftRevision` and `pageState`) with `referenceHandle`
   and `detail`. Ask for the affected element, property and sample width.
   Match the style evidence to the CMS controls. Finish cached lookups
   first. Then use a targeted `inspect` on the unresolved element at the
   affected widths, requesting missing properties with `include`. For
   measurements of the element alone, set `region` to its selector and
   `element` to `0`. For measurements between parts, such as overlap, use
   their smallest shared container as `region` and the affected element's
   nonzero ordinal. Report the measurement as unverified if you cannot
   identify it. A successful standalone `inspect` replaces the saved
   reference. Keep the evidence already returned. An unreadable stylesheet
   leaves its origin uncertain. Never repeat a whole sweep to retry it.
4. For an edit, use the existing CMS controls, draft and approval workflow.
   Keep read-only requests at the report or proposal. For a site match, use the
   existing browser workflow before the first write to check hover, click, what
   opens and where links go on both sites. Check keyboard interaction when
   relevant. Use the same browser for live CSS trials when possible. Add
   screenshots to the measurements only when visual judgment is needed, such as
   a hard-to-measure difference. Capture the region before and after the edit in
   that case. Use a browser for specific gaps the helper cannot resolve.
5. Verify the draft with `compare`, passing `referenceHandle` and the preview
   as `targetUrl`. If the reference changed or its handle expired, capture it
   again. Use the existing browser for a protected
   preview, access gate or unsupported check. Follow the existing browser path
   if the helper is unavailable. Keep the best available measurement evidence
   and state any check you could not perform.
6. Report what still differs by width or state, including uncertain style
   origins and behavior gaps. Name each measurement that remains unverified, with
   its element and width or state. Follow the existing publish checks and
   separate publish approval.
