# Follow-up duplicate mobile verification — 15 December 2026

## Environment and scope

**The updated application passed browser tests against the real staging database at `http://localhost:3005`. This is not a verification of a newly deployed hosted staging build.** Hosted staging (`https://excelcaruat.vercel.app`) was used to confirm the existing Inquiry Assistant login. No Vercel deployment was made.

The local staging runner loaded `.env.staging.local`; fixture preparation explicitly checked that the staging database identity differs from `.env.production.local`. No production queries or writes were performed. Credentials and database URLs are omitted from this report.

Accounts tested: `SystemAdmin` (role 1) and `InquiryAssistant` (role 4). Tests used actual sign-in, actual route authorization, browser interaction and actual staging lookup responses, rather than mocked data. Inquiry edits were cancelled; no changed mobile was saved and no follow-up remark was submitted. No customer email/WhatsApp automation was invoked.

## Test results

| Role / screen | Scenario | Observed result | Status |
|---|---|---|---|
| SystemAdmin / inline Follow-up | Open admin-owned inquiry 57418, mobile `0000007311` | Duplicate warning shows assistant-owned inquiries 57416 and 57417 with owner InquiryAssistant. Current inquiry 57418 is excluded. | Pass |
| SystemAdmin / inline Follow-up | Open unique inquiry 57420, mobile `0000007313` | Lookup finishes; no duplicate warning. Current record does not match itself. | Pass |
| SystemAdmin / Edit Inquiry | Open unique inquiry 57420 | No warning for its original mobile. | Pass |
| SystemAdmin / Edit Inquiry | Change unsaved mobile to `0000007311` | Warning displays all three other duplicate inquiries (57416–57418), including assistant and admin owners. | Pass |
| SystemAdmin / Edit Inquiry | Revert mobile to `0000007313` | Warning clears after lookup. Cancel closes editor without saving. | Pass |
| InquiryAssistant / queue | Open own assigned queue | Three assistant-owned fixtures appear; admin-owned fixtures do not. Scope control is locked to My Assigned Inquiries. | Pass, with approved temporary permission described below |
| InquiryAssistant / inline Follow-up | Open inquiry 57416, mobile `0000007311` | Warning shows own other inquiry 57417 and its owner. Current inquiry 57416 and admin inquiry 57418 are not disclosed. A privacy notice indicates another restricted match exists. | Pass |
| InquiryAssistant / inline Follow-up | Open unique inquiry 57419, mobile `0000007312` | Lookup finishes; no warning. | Pass |
| InquiryAssistant / Edit Inquiry | Open unique inquiry 57419 | No warning for its original mobile. | Pass |
| InquiryAssistant / Edit Inquiry | Change unsaved mobile to admin-only number `0000007313` | Existence-only duplicate warning and privacy notice. No admin inquiry number, name or owner is disclosed. | Pass |
| InquiryAssistant / Edit Inquiry | Change unsaved mobile to mixed-ownership duplicate `0000007311` | Own inquiries 57416 and 57417 appear. Admin inquiry 57418 remains hidden; privacy notice is present. | Pass |
| InquiryAssistant / Edit Inquiry | Revert mobile to `0000007312` | Warning clears. Editor is cancelled without saving. | Pass |

## Staging permission issue and approved temporary change

Initial Inquiry Assistant navigation to `/followup` redirected to `/dashboard`. Read-only database inspection and the Role Access screen confirmed that the role had legacy `FollowUp_Management`, but not current `Followup_Management`. The application checks the latter.

The user explicitly approved: **Enable temporarily, test, then restore.** Through the SystemAdmin Role Access screen, only the current Follow-up permission was added. Other role settings were retained. After testing, that grant was removed through the same screen.

Final verification asserted the exact original permission set, not just the total count:

- Admin
- Configuration
- Customer_Management
- FollowUp_Management
- Home
- Inquiry_Management
- Report
- Stock_Report
- Todays_Inquiry_Followup_Report

Database verification returned `assistantOriginalPermissionsRestored: true`. Audit records show:

| UTC timestamp | Change |
|---|---|
| 2026-12-15 11:13:36.990 | Added `Followup_Management` |
| 2026-12-15 11:15:41.758 | Removed `Followup_Management` |

The legacy/current permission mismatch remains an operational issue. With original permissions restored, this assistant account cannot enter Follow-up until an administrator approves and applies the appropriate permission migration. No authorization code or permanent role grant was changed during this test.

## Reproduction data and artifacts

Five clearly labelled synthetic staging inquiries were created directly, without triggering outbound notifications:

| Inquiry ID | Label | Mobile | Owner |
|---|---|---|---|
| 57416 | STAGING QA Assistant duplicate A | 0000007311 | InquiryAssistant |
| 57417 | STAGING QA Assistant duplicate B | 0000007311 | InquiryAssistant |
| 57418 | STAGING QA Admin duplicate private | 0000007311 | SystemAdmin |
| 57419 | STAGING QA Assistant unique | 0000007312 | InquiryAssistant |
| 57420 | STAGING QA Admin unique | 0000007313 | SystemAdmin |

Inquiry numbers use prefix `STAGING-DUP-QA-1797332918119`. All five remain labelled in staging for reproducibility. Fixture manifest: ignored `storage/followup-duplicates-staging-fixtures.json`. Browser inspection confirmed the admin and assistant warning text; the assistant restricted-only warning was also visually inspected in the Edit Inquiry dialog.

Fixture setup and final restoration checks: `scripts/verify-followup-duplicates-staging.mjs`. Default execution creates fixtures only if no manifest exists; otherwise it reuses and verifies the saved records. `--verify-restored` additionally asserts the original assistant role grants and reads the two latest role audit events. It does not change permissions.

## Remaining deployment gate

Deploy the updated application to hosted staging and repeat the role scenarios there before marking hosted UAT complete. The current results establish the new UI and server behavior against staging services. They do not establish Vercel deployment identity, production behavior, successful follow-up saving, or customer-message delivery.
