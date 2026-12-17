# Measure a storefront region

1. Confirm the content and style owners with the CMS reads in `visual-changes.md`.
   Honor an explicit browser choice. Keep any existing signed-in browser the user chose.
   Send only user-named HTTP(S) URLs without credentials, signed URLs or
   preview tokens to the helper. Open protected preview links, including
   links with `?preview=`, in the existing browser. Never pass them to
   `inspect` or `compare`.
2. For a reference comparison, call `compare` once with the reference and
   target URLs, a selector for one region and all requested widths. Set
   `targetRegion` if the target uses a different selector. Keep the returned
   reference handle. For a single page without a comparison, use `inspect`.
   On `access-required`, name the site. With an `offer`, ask once to open
   a temporary, isolated Chrome or Edge window for that HTTPS site.
   Only if the user agrees, call `storefront_access`
   with `action: start` and that `offer`. Let them sign in on the site.
   Never inspect the form or request passwords, codes, cookies or headers.
   Never capture login details or send secrets through tools or settings.
   Only the user may submit the form. Keep the other site isolated.
   Wait for confirmation, then retry the original URLs with `accessId`
   and verify the gate is gone before measuring. Reuse access only for the
   approved origin and this task. Call `storefront_access` with
   `action: end` on decline, cancellation, failed sign-in or task completion. If declined,
   unavailable or still gated, use the existing signed-in browser or mark
   checks unverified. On `unreliable` or `page-error`, discard the affected
   measurements and use the existing browser or mark those checks unverified.
   Keep the same `accessId` for other pages on the approved origin in this task.
   On `access-unavailable`, stop using that ID.
   Never loop, change stores or infer publish approval.
3. For sampled differences, use the same target URL, region and state
   (including any `draftRevision` and `pageState`) with `referenceHandle`
   and `detail` in a follow-up `compare`. Omit `referenceUrl`, `region`,
   `targetRegion` and `widths` to reuse both captures, even when the
   original selectors differed. After an edit, change `draftRevision`
   or `pageState` to refresh the target. Ask for the affected element, property and sample width.
   Match the style evidence to the CMS controls. Finish cached lookups
   first. Only if evidence is still missing, use a targeted `inspect` on the unresolved element at the
   affected widths, requesting missing properties with `include`. For
   measurements of the element alone, set `region` to its selector and
   `element` to `0`. For measurements between parts, such as overlap, use
   their smallest shared container as `region` and the affected element's
   nonzero ordinal. Report the measurement as unverified if you cannot
   identify it. A successful standalone `inspect` replaces the saved
   reference. Keep the evidence already returned. Use `include` for custom
   properties such as `--aimee-max-width`. Check `missing` for gaps.
   Request borders with `border`, `border-width`, `border-style`,
   `border-color` or `border-radius`, or name a longhand. A transport `ok`
   is not a verified check: when `incomplete` is true, report each
   `unchecked` property and its reason as unverified at that width. Claim
   a winning rule only when `owner.evidence` is `declaration`; `default`
   means no author rule matched, and `uncertain` means the value is
   measured but the owner is not proven (give the `reason`). A detail
   `status` of `unchecked` is never a match.
   An unreadable stylesheet is listed by host. If `uncertain` is true,
   describe the declaration as the winner among readable rules only.
   Never repeat a whole sweep to retry it.
   Use the signed-in browser for unsupported logins. For remaining measurement
   gaps, check only the unresolved element, property and width or state in
   the browser. Never repeat measured widths as a full browser sweep.
4. For an edit, use the existing CMS controls, draft and approval workflow.
   Keep read-only requests at the report or proposal. For a site match, use the
   existing browser workflow before the first write to check hover, click, what
   opens and where links go on both sites. Check keyboard interaction when
   relevant. Use the same browser for live CSS trials when possible. Add
   screenshots to the measurements only when visual judgment is needed, such as
   a hard-to-measure difference. Capture the region before and after the edit in
   that case. Use a browser for specific gaps the helper cannot resolve.
5. Verify the draft with `compare`, passing `referenceHandle` and the preview
   as `targetUrl` only for a public, token-free preview. If the reference
   changed or its handle expired, capture it again. Use the existing browser
   for a protected preview, access gate or unsupported check. Follow the existing browser path
   if the helper is unavailable. On a startup failure, give the one-time notice
   in `visual-changes.md` and continue without retrying the helper.
   Keep the best available measurement evidence
   and state any check you could not perform.
6. Report what still differs by width or state, including uncertain style
   origins and behavior gaps. Name each measurement that remains unverified, with
   its element and width or state. Follow the existing publish checks and
   separate publish approval.

For compositions, follow `composition.md`. Trace the visible region back
to the draft owner and inspect referenced sections separately. Browser
evidence cannot identify empty slots, row indexes or draft revisions.
