# HAE TrustFlow | Testing instructions for Codegeist

**Candidate guide.** The installation URL and private test code are pending distribution approval and clean-site acceptance. Do not publish the code or put it in Jira. The previous owner-contact procedure is retired for judging.

## Install on an empty test site

1. Use your own Atlassian test account and an isolated Jira test site. Follow the installation link provided in the submission. Review the requested access as an authorized installer. Use an account that administers the test project and can browse issues and add comments. No entrant account, personal token, Forge CLI or contact with the entrant is required.
2. Create an empty software project with key **HTF** and no sample issues. Create two ordinary tasks in this order. Do not use customer issues or edit an unrelated project. The exact synthetic summaries and labels below are checked on the server.

| Key | Summary | Labels, entered separately |
| --- | --- | --- |
| HTF-1 | TrustFlow synthetic HTF-1 | tf-judge-synthetic, tf-req-DEMO-1, tf-test-DEMO-1-pass |
| HTF-2 | TrustFlow synthetic HTF-2 | tf-judge-synthetic, tf-req-DEMO-1, tf-test-DEMO-1-pass, tf-policy-DEMO-v1, tf-owner-DEMO-1-OPS |

3. Link HTF-2 to HTF-1 with “relates to”. Do not add other links. Open HTF-2 and choose HAE TrustFlow from the issue apps menu. Use the issue panel for the steps below. The judge profile does not fetch the entrant’s Confluence page.
4. During judging, paste the private 64-character test code into **Judge sign-in** and select **Start today's review** once. Use **Resume today's review** after a reload or lost response. The same account, site, installation and issue are required. Access ends at midnight UTC or the end of judging, whichever comes first. Start a fresh session on another UTC date. A code is never permission to post a comment.

## Review a change

- Select **Read Jira**, choose **A Review this change**, then **Preview review** and **Save fresh review**. Inspect the source versions, reported claims and the proposed plan. Keep the review ID private. A reported passing test is a claim, not independent proof.
- To see a conflict, change only HTF-1’s test label from tf-test-DEMO-1-pass to tf-test-DEMO-1-fail. Select **Recheck saved review**. Inspect the affected and unaffected nodes. Restore the original label, recheck and select **Revalidate affected checks and create new draft**. Review recomputed and reused checks. The old approval cannot be carried forward.
- For incident coordination select **B** and preview the ownership evidence. For a release review choose **C**, save a new review and select **Prepare read-only report**, **Approve this report only**, then **Generate approved report**. Inspect the digest, then **Recover existing report receipt**. Do not prepare a comment on a completed report.
- Optional write test on this synthetic issue only. From a fresh A or B review in POLICY_REVIEW, choose **Prepare demo comment**. Read the exact target and text. Only if you intend to create that single Jira comment, approve and execute it before expiry. Compare the observed comment ID and reference with Jira. On an uncertain outcome, use **Reconcile observed comment** with the original request ID. Do not repeat the write or replace it with another request.

## Limits and troubleshooting

The judging window is 5 January 2027 21:00 UTC through 4 February 2027 01:00 UTC (end exclusive). Keep the system clock accurate. Each installation has 24 admitted actions per UTC day, including enrollment. Routine work uses the first 20 slots, challenge and resume up to 22, recovery and revocation up to 24. Only one comment attempt per UTC day is allowed. Requests last at most 120 seconds. Avoid starting actions near reset. If your quota is exhausted, stop. For an uncertain write inspect Jira directly and preserve its reference. A new day's session cannot recover the previous session's private records. Never infer failure from an unavailable receipt.

If sign-in is unavailable, check the judging dates, site, issue key, exact fixture values, admin and browse permissions, and private code. Never use a real issue as a substitute.
