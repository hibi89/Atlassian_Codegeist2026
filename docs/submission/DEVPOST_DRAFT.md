# Devpost copy — English draft, NOT SUBMITTED

Working title: HAE TrustFlow for Atlassian
Category candidate: Apps for Software Teams (owner decision pending).
Tagline: Approve with evidence. Execute with control.

## Inspiration
A workflow may be approved when its requirements, tests and policies appear current. When a source changes before execution, teams need to understand whether the prior decision remains valid. A successful automation message is not enough to explain what was authorized or what happened.

## What it does
HAE TrustFlow is implemented as a Forge-native Jira issue panel and bounded current-actor project overview. HAE maps a supported natural-language intent into a bounded typed plan, and LA coordinates the workflow. TruthGate 2.0 compares permitted source revisions and reported claims, preserving missing, stale and conflicting states. SovereignGuard 2.0 binds approval to an exact request and checks the authority again before a permitted effect. ProofGraph records dependency impact, review lineage and observed receipts. The three intended demonstrations are change review, incident ownership conflict, and release evidence assurance. The deterministic path does not require a paid AI model.

## How we built it
Forge Custom UI, React, a Node.js 22 resolver, Jira as-user REST reads and an immutable derived-metadata store using Forge KVS. Optional Confluence evidence is restricted to a configured synthetic page. A fixed synthetic provider example is optional and disabled by default. No arbitrary model-generated execution, shell or customer-data upload is permitted by this design.

## Challenges and learning
Evidence availability and revisions are distinct from objective truth. A source change must invalidate a bound approval even when the recomputed classification matches. An uncertain write response must lead to read-only reconciliation rather than a blind retry. A local cap is not a provider billing guarantee. We also need to prove the actual Forge runtime, current permission semantics and independent installation.

## Current accomplishments — evidence-backed draft
See the generated [synthetic evidence snapshot](SYNTHETIC_EVIDENCE.md) for the exact candidate CI, native paired measurement and prior owner-reported live source references. The snapshot distinguishes implementation candidates, recorded P2 gates, synthetic tests and independent/live acceptance. The benchmark supports only the reported agreement of paired decisions in its fixed synthetic cases; it does not establish a speed advantage or universal accuracy. Do not copy an old test count into the final submission. Refresh the evidence snapshot after the final verified candidate and actual judge-site test.

### Development-site observations — 29 November 2026 (owner-reported, not independent acceptance)
The development installation (Forge v3.2.0, manifest fix source [a47b473](https://github.com/hibi89/Atlassian_Codegeist2026/commit/a47b473a2577e00e859313f6cb2f09ddb2c5115f)) displayed two authorized synthetic Jira/Confluence sources, three supported intent previews, and seven reported-evidence checks. The owner observed an approved read-only report with a matching client content digest and an explicitly approved Jira comment with read-back and subsequent reconciliation. The project overview displayed a bounded sample of two historical reviews, not a project-wide inventory. After a source revision changed, one observed recheck identified 15 affected and three unaffected nodes, recomputing six checks and reusing one. A contradictory fixture produced a conflict/review decision. The stale-or-expired report refusal did not isolate source change from expiry; no separate claim of proven stale-only refusal is made.

The earlier native synthetic product CI at [c91af03](https://github.com/hibi89/Atlassian_Codegeist2026/commit/c91af0364ac497b3c3dac8c02767d988f4d8b613) recorded 162/162 PASS ([run 46028328165](https://github.com/hibi89/Atlassian_Codegeist2026/actions/runs/46028328165)); this is historical. The subsequent source [f001de03](https://github.com/hibi89/Atlassian_Codegeist2026/commit/f001de03ac05bffd25a607795c4b1623bb595914) recorded 165/165 native product tests PASS (101 smoke, 64 regression), 4/4 submission contract tests and both UI builds in [run 46296571269](https://github.com/hibi89/Atlassian_Codegeist2026/actions/runs/46296571269). These are synthetic/build results, not live acceptance. The older generated snapshot remains the separate 60-pair benchmark source. It showed agreement, not a measured speed advantage. No independent judge installation, complete B/C live journeys, cross-user access test or legal clearance is claimed. External AI remained off, and Runs on Atlassian eligibility was not established. See [recorded live scope and limits](https://github.com/hibi89/Atlassian_Codegeist2026/blob/3857d3e501c74a1e891606edafbbab6ce0c6e7ce/HANDOFF.md).

## Next
Finish development-site acceptance and separate independent reviews. Resolve judge installation portability while retaining safe scope and cost boundaries. Capture real screenshots and a real app demonstration; confirm rights, pricing and owner approval before sharing.

## Submission fields — deliberately unfilled
- Installation link: NOT_CREATED / HOLD.
- Public YouTube URL: NOT_RECORDED / HOLD.
- Final name/category: OWNER_PENDING.
- Actual live test evidence: scoped owner-reported development observations above; latest-source live acceptance NOT_RUN.
- Independent technical and UX audits: NOT_RUN.

Rules: https://codegeist2026.devpost.com/rules (checked 2026-11-24 KST). Do not paste this draft as a completed submission.

## Supplementary evidence draft (2026-11-30)
See [PDF content brief](PDF_DRAFT_20261130.md), [downloaded artifact verification](downloaded-artifact-verification-20261130.json), and [exact-version rights evidence](license-evidence-20261130.json). These are not live acceptance or legal clearance. All publication gates remain HOLD.


## 2026-12-03 — current evidence supplement (not submitted)
Exact source 2514f19bfbfc019e8c4201d71089b78cf5973687, [CI 47048967677](https://github.com/hibi89/Atlassian_Codegeist2026/actions/runs/47048967677) successful retry, 125 smoke +71 regression +4 submission =200 PASS, six offline Chrome scenarios. First attempt native tests passed but Chrome version query timed out. P1 28/28 candidates, P2 1 PASS / 11 PARTIAL / 3 NOT_RUN, weighted UNASSESSED. Signed synthetic judge integration exists; live judge installation and enrollment NOT_RUN. Three Korean-intent report journeys exercise real core against synthetic transports; not a full live A/B/C demonstration. See [measured usage and comparison](p2-resource-evidence-20261203.json) and [judge access packet](JUDGE_ACCESS_RUNBOOK_20261203.md). 60/60 paired decisions agree, no measured speed advantage. No free-tier guarantee. Current enrollment expires after at most 24h; secure access during official January/February judging needs a confirmed process. Installation link, independent review, actual footage and final submission remain HOLD. Supplementary PDF delivered locally, not uploaded/public.
