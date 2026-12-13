# Measure a storefront region

1. Confirm the content and style owners with the CMS reads in `visual-changes.md`.
   Honor an explicit browser choice and keep the existing browser path for
   signed-in pages and checks that need the user's existing browser.
2. For a reference comparison, call `compare` with the reference and target
   URLs, a selector for one region and the relevant widths. Set `targetRegion`
   if the target uses a different selector. Keep the returned reference handle.
   Use `inspect` for a single-page measurement without a comparison. It also
   replaces the current saved reference.
3. Investigate sampled differences with `compare` using `referenceHandle`
   and `detail` for the affected element, property and width. Match the style
   evidence to the CMS controls you read. If helper coverage is incomplete,
   run a targeted `inspect` on the unresolved element at the affected widths.
   Request the missing measurements or CSS properties with `include`. For
   measurements of the element alone, set `region` to its selector and `element`
   to `0`. For measurements between parts, such as overlap, use their smallest
   shared container as `region` and the affected element's nonzero ordinal in
   that region as `element`. If you cannot identify its ordinal, report the
   measurement as unverified.
   Use this targeted call in place of a browser script. Retain the evidence
   already collected. A successful `inspect` replaces the saved reference, so
   recapture the original reference only if you need it for another comparison.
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
   origins and behavior gaps. Name each measurement that remains unverified, with
   its element and width or state. Follow the existing publish checks and
   separate publish approval.
