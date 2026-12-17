# Dated brief release gate — local prototype

**Status at investigation:** The owner-requested push `9fb4b74` passed GitHub checks but the public Render build failed at the archive gate; the previous release remains live. The source archive and gate are a fail-closed release mechanism, not an autonomous archival service. A source-only correction now defaults ordinary builds to the prepared release date; live deployment must be checked separately.

## Why the gate exists

Dated `/writers/submit-today/YYYY-MM-DD/` pages were generated in a rolling window. A later clean build could silently drop earlier URLs. Static source alone cannot remember pages published only by a previous remote build. The candidate archive records source HTML for dated pages, retains earlier versions when a snapshot is revised, and restores missing known dates as clearly labelled saved snapshots. Visible availability is marked unconfirmed; saved source wording is behind a disclosure. These fallbacks remain `noindex,follow` and preserve their recorded ad/consent markup.

CI derives its pinned date from the committed `content/submit-today.json`: the root sitemap index has no `lastmod`, so the earlier fallback used the commit clock and could disagree with the prepared archive. The normal build now also defaults to that prepared date when `SOURCE_DATE_EPOCH` is not explicitly set; an explicit valid override remains supported and will still be checked against the archive.

The candidate build gate rejects **any new dated page or changed page** whose exact public HTML is not recorded in the source archive. Thus an unprepared build should fail instead of introducing a route or version that the source archive cannot later reproduce. This deliberately trades deployment convenience for a visible failure. It is not a promise about what an unknown host does after a failing build.

## Local preparation procedure

1. Choose an authoritative release build date and use an explicit UTC `SOURCE_DATE_EPOCH` to prepare the next release. After the manifest and archive are updated and committed, ordinary builds without an override use that prepared date. Do not substitute a future clock reading. An externally configured override must match the prepared snapshots or the gate will fail. Owner authorization is required before changing hosting configuration.
2. Run the normal build in an isolated working copy. With unrecorded or changed dated pages, the expected final error is `Dated brief archive not ready`. **Any earlier build error is a separate failure; do not snapshot around it.** The incomplete output is for review, never publication.
3. Review newly generated brief pages and content changes, including deadline and availability wording. Then run `npm run snapshot:dated-briefs`. This updates only the local `content/submit-today-route-snapshots.json.gz`; it does not deploy or change Git. Prior archived versions are retained.
4. Rebuild with the identical environment. The gate should pass and restore missing known dated pages. Compare the complete HTML route set and ad/CMP signatures against the previous live artifact, verify date-sensitive wording and links, run the full release checks, and inspect the staged diff. Commit the archive, tested generated files and intended sources together, excluding private material.
5. Confirm CI and the actual public service will use the same prepared inputs and date, and that failed builds do not publish partial output. Then deploy only with the owner's standing authorization and verify live routes, content and ad/consent behavior. If a remote build would produce even one different dated page, **stop and prepare/review a new archive** rather than bypassing the gate.

## Evidence and limitations

Read-only Render inspection identified the public static service `Bryme` in workspace `BRYME.` with both public domains. Its deployment of `9fb4b74` is marked `build_failed`; sanitized logs identify the dated-brief archive gate, with generated pages differing from archived snapshots. The previous `a03a2ac` deployment remains live. No hosting settings or deployment were changed during inspection. Render records a later host timestamp than the session date; it is not treated as date authority.

An isolated 19 November build with the prepared archive preserved all 746 previous HTML paths, added 27 dated paths, and retained all 746 previous ad/CMP signatures. Targeted validators and all 17 ad-consent tests passed. The final candidate full suite exited 0, including 2,082 browser cases without failures. A same-date midnight build also passed the archive gate. All 36 previously tracked dated routes returned live HTTP 200 and `noindex,follow`.

A separate **17 December simulation** failed the unprepared build as designed. After locally recording the simulated pages and rebuilding, all 773 previously generated routes remained and one additional route was created. The simulation archive was not copied to the active source and the simulation was not a deployment.

**Freshness trade-off:** Ordinary rebuilds stay pinned to the last prepared release date, so date-sensitive status and the daily brief do not automatically advance just because the service rebuilds. The current client-side brief has a limited pre-generated date window; prepare and review a new dated archive before that window expires. Publisher status and fees can change sooner and must still be checked.

This is a manual release procedure. It does not independently discover live-only routes, establish current publisher submission status, or automatically archive pages a host might have published outside this process. Before first deployment, compare the archive against the actual live dated-route inventory and resolve discrepancies. Subsequent deployments must use the same gated process. Phase 10 and any ad changes still require separate authorization.
