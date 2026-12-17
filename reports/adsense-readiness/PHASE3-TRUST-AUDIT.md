# Phase 3 — brand, trust and policy review

**Date:** 19 November 2026. **Status:** In progress; not a legal or AdSense eligibility assessment.

## Findings and corrections

1. `/writers/disclosure/` said ads were not present, but generated HTML and `site.config.json` show Adsterra placements. The revised disclosure describes the configured placements, identifies the Google publisher tag separately and avoids claiming actual ad fill or revenue. It also states that the affiliate feature is disabled in the current configuration, rather than asserting that all links and business arrangements have been independently audited.
2. `/writers/privacy/` said analytics and advertising stayed entirely off before consent. The site's `assets/gtag-init.js` loads Google tags with EEA/UK/CH storage denied by default. Google's [Consent Mode reference](https://support.google.com/analytics/answer/13802165) explains that, depending on tag setup, cookieless pings can still be sent. Both house and Writers privacy pages now disclose that possibility instead of promising no Google transmission. The Adsterra loader's intended regional gate is described as configuration, not as proof of a live CMP or legal compliance.
3. The two privacy pages omitted or contradicted local browser storage and in-body ads. They now acknowledge possible persistent tool data and game progress, and warn that clearing site storage can remove it. `assets/hub-tools.js` contains localStorage save/load calls; ad injection config enables an in-body display placement. Neither discovery proves how every individual tool handles all inputs or third-party scripts.
4. Editorial and About copy made universal claims that every record had been checked line-by-line by a human, every correction was logged, and there was no betting content. Those claims were unsupported or contradicted by the site's own content and prior findings. Revisions acknowledge AI assistance, ongoing review and the limits of recorded verification dates. The corrections page now lists actual corrections as examples while explicitly acknowledging an incomplete history.
5. The public contact page listed an email address as guaranteed to reach the editor. Mailbox delivery and monitoring were not tested; the wording now says so. No message was sent.

## Safeguards and verification

- Changes are editorial and test/report changes. No ad network configuration, consent scripts, analytics configuration, game mechanics or saved data were intentionally changed.
- The 773 HTML paths were compared to the prior release. Ad/consent signature comparison and the existing browser tests cover markup and selected simulated regional scenarios; they do not prove ad fill, legal compliance or every deployed CMP flow.
- Existing in-body placements on the two affected policy pages were checked against their prior surrounding sections; no ad unit was intentionally removed or added.
- Public corrections intentionally lack invented historical dates: the repository and hosting timestamps conflict with the authoritative session date, so example entries are not presented as a complete dated log.

## Owner and specialist follow-up

- Confirm the operator/legal entity, contact mailbox ownership and delivery, commercial arrangements, affiliates, paid placements and actual funding. Existing public identity information was not independently verified.
- Review the actual Google Ads/Analytics/AdSense/CMP dashboard configuration, available consent and withdrawal controls, regional behavior and provider retention settings. Obtain appropriate privacy/legal advice; the current work is not a compliance certification. No dashboard changes were made.
- Independently test each writing tool's network behavior and local storage; clarify which inputs persist and how readers can delete or export them. Preserve existing saves.
- Reconcile remaining broad claims on author, verification, terms, tested, and other pages. Review the full correction history and date it only when reliable evidence exists.
- Continue Phase 2 publication-by-publication checks; three passed-deadline listings are already flagged for source review. Account-only Search Console and AdSense actions remain pending.
