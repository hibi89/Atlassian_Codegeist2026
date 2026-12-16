# Windows Node 22 and development revalidation — 2026-12-09 KST

## Addendum — daily budget gate and install relationship (2026-12-09 KST)

- Read-only Developer Console KVS search for `cg:dev-budget:2026-12-09:*` returned counters `:0` through `:20`: **21/24 admitted actions used, 3 remaining**. Search for `cg:demo-comment-day:2026-12-09` returned no matching data. This is a point-in-time console observation; no raw console export was saved. Because the remaining allowance cannot safely cover the approval-expiry-bounded validation sequence, no Forge app action was attempted during this check.
- The report-completed C review (`b6e37b35a335a8237fd376683f55174b53add30b57c4938ed7653aebc9393c71`, journal `SUCCEEDED`) was not used for comment preparation again. Any future preparation is restricted to a freshly rechecked A or B review in `POLICY_REVIEW`; candidate B ID: `b45b9d6f123772d07ab053053da0f700a6145a1eddb7eaba5d0d8822ec68aa1e`. On 2026-12-10 00:00 UTC / 09:00 KST, first recheck server allowance and daily comment marker, then follow the runbook's exact approval, 120-second expiry, one-attempt/day and reconciliation rules. No comment text was prepared or dispatched here.
- Read-only Developer Console installation page showed `one-atlas-rspc.atlassian.net`, environment `Development`, app version `3.3.0`, status `Up to date`. This establishes the visible version/status relationship only; Forge does not attest the installed Git SHA. No install/upgrade command was run or repeated, and no permission changes were made.
- Follow-up for 2026-12-10 09:00 KST was rendered as a suggested automation card, but a private lookup did not confirm an active scheduled task. Do not represent it as scheduled unless the user accepts it and it appears active.
- Product HEAD before this documentation addendum was `09ee6e68209d09a49cc2864339003afe02dc4ea6`, equal to fetched `origin/feature/forge-p1`; only documentation is changed here. Existing C preparation failure and prior 20/24 budget observation above remain preserved as historical evidence. Release HOLD.

## Scope and source identity

- Repository: `hibi89/Atlassian_Codegeist2026`
- Branch: `feature/forge-p1`
- Latest fetched remote source before this report: `8ac0c423051116cb55471a58ad7beb857ebca586`
- Tested and deployed local source: `b2bfa7ef1e709e8f31334cfce374dca67da7557e` (docs-only commit atop `8ac0c42`; application code tree is unchanged from `8ac0c42`)
- Requested code fix: `0d028f166109d43802d31084c12673624eef7fe1`, ancestor of the tested source.
- Existing Jira development installation: `9203065d-f01c-4863-acad-6aa7c3e175d7` on `one-atlas-rspc.atlassian.net`.
- Production, API scopes, app registration, billing method, paid usage, and sharing were not changed. Release HOLD remains.

## Windows build and regression results

| Check | Result | Evidence |
|---|---|---|
| Process-local Node runtime | **PASS** | Node `v22.23.5`; no machine-wide Node change. ZIP SHA-256 `4A191082E9706866830379D577D2CC8A50C776FCD9436A8D061B063ED0D9A0E3`; extracted `node.exe` SHA-256 `247E9693D316DA9857E44990E5E11709F596F18112251B8026EC6EED80BDF38A`. |
| `npm ci --offline --no-audit --no-fund` | **PASS** | Exit 0; installed 139 packages from local cache. |
| Full `preflight:local -- --expected-sha b2bfa7ef1e709e8f31334cfce374dca67da7557e` | **PASS** | `LOCAL_PREFLIGHT=TEST_AND_BUILD_PASS`; smoke 125/125 and P2 regression 71/71, zero failures. UI artifact/lock validation included. |
| Previously failing test 108 | **PASS after fix** | `mounted judge business runtime: signed enrollment, real services, scoped receipts and pre-dispatch revocation`; old log returned `REVIEW_STORAGE_UNKNOWN`, current run `ok 108`. |
| Previously failing test 115 | **PASS after fix** | `P2 signed judge A/B/C journeys share one real admission cap and protect ambiguous results`; old log returned `REVIEW_STORAGE_UNKNOWN`, current run `ok 115`. |
| Separate `npm run build` | **PASS** | Exit 0; issue and project Custom UI bundles produced. Bundle trace continues to report `legal_status: NOT_REVIEWED`. |
| `forge lint --non-interactive` | **PASS with warning** | Exit 0, 0 errors, 1 deprecated `fetch.backend` egress warning. Warning was preserved; manifest/security policy was not weakened. Forge CLI 16.0.0 noted recommendation 16.1.0; no global CLI update. |

The original failing log is retained; it was not overwritten or hidden by a retry. Local logs are in the workspace validation folder: `preflight-node22.log`, `preflight-node22-b2bfa7e.log`, `node22-rerun-runtime.log`, `npm-ci-offline-node22-current.log`, `build-node22-b2bfa7e.log`, and `forge-lint-node22-b2bfa7e.log`.

## Development deployment and install mapping

- **PASS — development deployment:** Forge deployed app version `3.3.0` to the `development` environment from the tested local worktree on 2026-12-09 (Developer Console showed 2026-12-09 07:23:56 UTC). Deployment output stated that version is not eligible for Runs on Atlassian. This was not a production deployment.
- **PASS — target remains the existing dev installation:** `forge install list` before and after reports the authorized site and install ID, environment `development`, major/app version `3`, status `Up-to-date`.
- **FAIL — code-only installation upgrade command:** first non-interactive invocation omitted required `--product Jira` and returned `MISSING_INPUT`. The corrected `--product Jira` invocation was rejected because Forge considered permissions version `3.3.0` greater than code version `3.3.0`. It was not retried with `--upgrade all` or any permission change. Forge emitted a generic “production site” warning despite the explicit development environment; install-list evidence still identifies only the existing development installation.
- **NOT_VERIFIABLE — exact installed Git SHA:** Forge CLI and Developer Console do not expose the source Git SHA for this installed version. The deployment command was run from the worktree at `b2bfa7e`, but the install list reports only app version 3 and `Up-to-date`; therefore this is a deployment-input mapping, not platform-attested source equality.

## Live development Jira checks — synthetic issue HTF-2

The app panel showed the `DEVELOPMENT` environment. Current-source identity inside the installed iframe is not independently exposed, so the checks below are actual development-install observations but are not represented as an attestation that Forge installed Git SHA `b2bfa7e`.

| Check | Result | Observed result |
|---|---|---|
| Bounded Jira read | **PASS** | `BOUNDED_READ_COMPLETE`, two sources, zero reported evidence uncertainties. |
| A — change review preview/save | **PASS** | Preview allowed; saved review `24d6d6288ef98842cce0f8cf000d30c546dae9bc2fe6eacd63e3e44e90812230`, journal `POLICY_REVIEW`. |
| B — incident coordination preview/save | **PASS** | Preview required human coordination review; saved review `b45b9d6f123772d07ab053053da0f700a6145a1eddb7eaba5d0d8822ec68aa1e`, journal `POLICY_REVIEW`. |
| C — release review preview/save | **PASS** | Preview required human release review; saved review `b6e37b35a335a8237fd376683f55174b53add30b57c4938ed7653aebc9393c71`, journal `POLICY_REVIEW`. |
| Read-only report | **PASS** | Prepared, explicitly approved, generated. Request digest `e91d54fbbe3fda2cff15e747dfcffbd6f28f4d246a86c26365797d058a44a375`; report digest `15fad2364ab19f1b137ca7aec2f36adeadc8d8cc25e14e07495d65c2dab35741`. UI reported SHA-256 match and `OBSERVED_NOT_INDEPENDENTLY_CERTIFIED`; no Jira mutation or certification claim. |
| Comment preparation on report-completed C review | **FAIL / safely blocked** | Returned `WRITE_REVIEW_JOURNAL_UNAVAILABLE`. The report had advanced that review run to `SUCCEEDED`; comment preparation requires `POLICY_REVIEW`. No external Jira POST occurred. The fresh B review remained separate, but its comment flow was not completed. |
| Existing approval invalidation, new comment approval, comment POST/readback | **NOT_RUN** | No Jira labels or comments were changed. A fresh server-budget observation showed 20/24 admitted actions used and 4 remaining; no daily comment marker existed. Browser automation then reported debugger unattached and detected active user input, so further UI interaction stopped. The comment cap was not bypassed. |

The saved C review and read-only report are successful live observations. The failed C comment preparation is recorded separately and is not counted as a comment POST attempt. Initial issue observation showed two pre-existing synthetic comments; no post-failure Jira readback was obtained, so unchanged comment count is **NOT_VERIFIED**. The exact comment text must be reviewed and approved before a later comment dispatch, as required by `JUDGE_ACCESS_RUNBOOK_20261203.md`.

## Summary by gate

- **PASS:** Node 22 session/hash, offline dependency install, Windows full preflight, both previously failing regressions, UI build, Forge lint (with one warning), development-only deployment, existing dev install still listed as up-to-date, live HTF-2 bounded read, A/B/C preview/save, read-only report generation and report digest check.
- **FAIL:** One non-interactive upgrade attempt was missing `--product`; the corrected code-only upgrade attempt was rejected by Forge version constraints. Comment preparation was attempted against a report-completed C review and safely returned `WRITE_REVIEW_JOURNAL_UNAVAILABLE`.
- **NOT_VERIFIABLE:** Exact installed Git SHA; post-failure comment count; effective platform permission set; deployment eligibility for Runs on Atlassian and any legal distribution rights.
- **NOT_RUN:** B-review recheck for comment preparation, approval invalidation, fresh comment approval, one synthetic comment POST/readback, Hosting balance beyond console-visible values, production, and external release.

No global Node or Forge CLI update, permission change, production action, paid call, card registration, or unrelated Jira write was performed. Release HOLD remains.
