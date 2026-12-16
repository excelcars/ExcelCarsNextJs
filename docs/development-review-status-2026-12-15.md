# Excel Cars CRM development review — 15 December 2026

Review of the supplied 11 December checklist against the current local checkout, HEAD `273e8493` (8 December). This is a code and automated-test review. Production, staging accounts, real lead receipts, deployment records, client acknowledgements and performance timings were not verified. No item is certified production Done on this evidence alone. The existing CR tracker was not modified.

## Verification

- `npm test`: **161 passed, 0 failed**.
- `npm run test:partner-inquiries`: **15 passed, 0 failed**.
- `npm run typecheck`: **passed**.
- Tests initially could not spawn inside the sandbox; the successful test runs were outside it. These are local tests, many using mocked database access; they do not establish deployed database state or end-to-end delivery.
- Local history contains relevant changes dated 18–30 November, 3 December and the duplicate-alert change on 8 December. Commit dates/messages establish source history, not deployment.

## Findings requiring attention

1. **Duplicate alert gap fixed and tested against staging services (18).** Follow-up inline editing and Edit Inquiry check duplicate mobiles/linked customers, exclude the current inquiry and preserve restricted-user privacy. Six new regression tests and browser checks with SystemAdmin/InquiryAssistant passed. See `followup-duplicate-staging-test-2026-12-15.md`. Testing used the local updated build with the staging database; hosted staging deployment remains outstanding. The assistant's legacy permission mismatch required a user-approved temporary grant, which was restored afterward.
2. **The two websites are not independently identified (22–23).** The shared website webhook maps every accepted website lead to `EXCEL_CARS_MUMBAI`. There is no distinct dealer website adapter/source selection in this handler. Shared integration may be intentional, but each site's handover, source attribution and real receipts need separate confirmation.
3. **Old CRM form parity is not established (16–17).** Main business fields exist, but Insurance payment rules and RTO workflow/layout differ from the documented legacy system. Client acceptance is needed before closure.
4. **WhatsApp is paused (31).** `WHATSAPP_SENDING_ENABLED = false`. Code exists, but outbound sending is deliberately disabled. Preserve the PMC scope hold.
5. **Performance and production counts remain unverified (12, 19).** Local passing tests cannot confirm the reported count of 67 or login/load/save response times. Inquiry creation also awaits notification work after committing the inquiry; this is a possible source of save latency, not a measured diagnosis.

## Completed checklist

Status uses the requested vocabulary. **UAT** means implementation evidence exists but relevant live acceptance evidence remains outstanding. **Pending** includes incomplete work or missing verification, as explained per row. Suggested owners are roles to assign; named ownership and committed dates were not available. **ETA for every open row: not committed.**

| Ref | Item | Status | Evidence / remaining action | Suggested owner |
|---|---|---|---|---|
| 01 | Inquiry Assistant dashboard | UAT | Assignment-based inquiry/follow-up counts and overdue queues are implemented and covered by role-scope tests. Validate own overdue tasks, critical attention items and pending follow-ups using an actual assistant account. | QA + CRM developer |
| 02 | SuperAdmin/SystemAdmin dashboard | UAT | Administrator queries support unrestricted totals; dashboard tiles and drill-downs have clickable links and pointer styles. Verify each role's grants and every target with live data. | QA + CRM developer |
| 03 | Assign newly created inquiry to creator | UAT | Creation connects `assignedToUser` to the authorized creator. Assignment persistence/reassignment tests pass. Verify one new inquiry for each relevant role. | QA |
| 04 | Assigned name in inquiry list | UAT | Desktop and mobile rows render Assigned To from the linked user. Validate actual employee/display-name data and unassigned rows. | QA |
| 05 | Production assignment dropdown | UAT | Manual dropdown queries all active logins, without requiring an employee link. Portal routing allows active assistants and administrators. Code tests pass; confirm client login exists, is active and appears in production. | CRM administrator + QA |
| 06 | Original inquiry date on edit | UAT | Edit populates `dateOfInquiry` from fetched details and saves the date. Test an older inquiry, including date boundaries, on the deployed app. | QA |
| 07 | Visible save-failure validation | UAT | Server failures open ActionAlert; validation errors appear beside Save in a sticky footer. Local validation does not itself open ActionAlert. Confirm this satisfies the requested popup experience and stays visible on small screens. | QA + client |
| 08 | Hot/Warm/Cold ownership and other-user search | UAT | Follow-up defaults to own assignments; classification and ownership predicates are shared by list/export. Admins can explicitly select other/all users; assistants cannot override assigned-only access. If assistants must see other users' full results, this needs an agreed permission rule. | QA + client |
| 09 | Unattended carry-over | UAT | Queue includes older Open inquiries with no follow-up history and sorts oldest first. Tests cover list/count/export and scopes. Verify real untouched leads remain visible the next day. | QA |
| 10 | Assigned employee in existing-mobile lookup | UAT | Add Inquiry lookup returns/displays an Owner label. For assistants, other users' matches expose existence only. Owner label falls back to creator if unassigned; confirm that is acceptable rather than showing Unassigned. | QA + client |
| 11 | Follow-up ownership/counts after assignment | UAT | Ownership uses saved assignment; assignment changes revalidate inquiry, follow-up, dashboard and today report. Default Follow-up queue requires FollowUp status: assigning an untouched Open lead alone does not move it there. Confirm expected status transition/count definition. | QA + client |
| 12 | Own / To Do / Follow-up counts, reported 67 | UAT | Assignment/count/link regression tests pass. The reported production number 67 and To Do reconciliation were not checked against a dated live dataset. Capture counts and drill-down rows for the affected account. | QA + CRM administrator |
| 13 | Today's Appointment Fixed | UAT | Shared appointment set explicitly includes Appointment Fixed, Appt. Fixed and Visit scheduled. Dashboard and linked queue consistency test passes. Verify today's records and date/time behavior live. | QA |
| 14 | Stock layout, fields, photos, export order | UAT | Responsive grouped report contains requested fields; photo download exists. XLSX columns match the supplied 18-field order. Screen uses grouped sections rather than 18 separate columns. Check no horizontal scrolling, registration readability, accessible photos and client acceptance of grouped order. | QA + client |
| 15 | Second Inquiry Assistant account | Pending | An existing repository tracker lists a second assistant account as active; this is historical evidence only. Actual current account state, login and effective permissions were not verified. | CRM administrator + QA |
| 16 | Insurance vs old CRM | Client Confirmation | Customer/agent/vehicle, premium/payout, policy/status/date and payment-history fields exist. Differences include normalized registration + expiry duplicate logic, agent-master selection and stricter payment validation. Pending payout now requires follow-up date/remark; legacy allowed them to be optional. Compare deployed screens and approve differences. | Client + QA + CRM developer |
| 17 | RTO vs old CRM format | Pending | Main legacy fields and payment/follow-up history exist, but current form uses a modal, master pickers, customer-source and vehicle-source choices. This does not prove the explicitly requested old-format layout. Capture a side-by-side comparison and obtain acceptance or implement agreed adjustments. | CRM developer + client |
| 18 | Existing inquiry alert in Add Inquiry AND Follow-up | UAT | Follow-up inline editing and Edit Inquiry now use the duplicate lookup under Follow-up route permission, excluding the current inquiry. Local tests cover visible/restricted matches, no match, incomplete mobile, linked customer, lookup failure, stale-response cancellation and authorization. Updated main suite: 167 passed; typecheck passed; targeted ESLint has no errors (two existing FollowupClient unused-variable warnings). Deploy and test both screens/roles before production closure. | CRM developer + QA |
| 19 | Slow login, Follow-up load, remark save | Pending | No current production timing or reproduction evidence. Measure login, form loading and remark-save requests on affected account/device; separate network, server/database and client rendering time. Restart advice alone does not close this. | CRM developer + QA + client |
| 20 | Removal in another business portfolio | Client Confirmation | Original screenshot/exact item and acknowledgement are absent. History includes a service-history removal on 18 November, which cannot be assumed to be the 10 December request. Identify exact portfolio/item, verify deployed removal and obtain acknowledgement. | PMC + client |
| 21 | Follow-up save confirmation | UAT | Successful save sets “Follow-up saved successfully”; fixed-position toast includes Dismiss and is visible without scrolling. Verify on deployed role/device after saving a remark. | QA |
| 22 | excelcarsmumbai.com | UAT | Website endpoint validates supported lead types, authenticates and persists leads; local partner tests cover website handling. Staging E2E, website-team handover and production receipts are separate outstanding evidence. | Website team + CRM integration developer |
| 23 | excelcarsdealer.com | Pending | Shared endpoint may be reusable, but handler fixes source to EXCEL_CARS_MUMBAI; no independently identifiable dealer source/adapter found there. Confirm intended attribution, handover and separate staging/production receipt. | Dealer website team + CRM integration developer |
| 24 | CarWale / CarTrade / OLX | Blocked | No dedicated adapters found among webhook routes. Supplied review says payload/field samples are awaited; vendor response was not independently verified. Obtain each vendor's contract, authentication/retry details and sample before planning each integration separately. | PMC/vendor liaison + integration developer |
| 25 | Justdial | UAT | Dedicated GET/POST endpoint and partner parsing/idempotency logic exist. Current configuration, partner-originated test acknowledgement and actual production inquiry receipt remain unverified. | Integration developer + Justdial contact |
| 26 | Quikr | Blocked | No dedicated webhook adapter found. Email/request status and receipt of technical details are unavailable in the repository. Confirm vendor contact and obtain API/payload contract. | PMC/vendor liaison |
| 27 | Partial inventory registration duplicates | UAT | Application checks uniqueness only for complete registrations; migration creates a normalized unique index only for full registration patterns. Confirm migration applied in production; test duplicate partial labels allowed and full duplicates rejected. | QA + deployment/database owner |
| 28 | Car-details email content | Client Confirmation | Existing email template and car-details link page are separate features. Latest client-approved replacement copy/approval was not found; do not infer content approval from link-page changes. | Client + PMC |
| 29 | Auto-send details on inquiry save | UAT | Creation attempts uniquely matched inventory email, or no-inventory notification where applicable. Requires vehicle rows, usable recipient and mail configuration; ambiguous matches need separate handling. SMTP acceptance is not delivery evidence. WhatsApp sending is paused and its scope remains with PMC. | QA + CRM developer + PMC |
| 30 | RTO part payment and font size | UAT | RTO create/payment logic supports partial amounts and computed Pending/Partially Paid/Fully Paid status. Readability styles exist, but no current test proves resolution of the reported save error or client font acceptance. Test initial/partial/final payments and affected screen sizes live. | QA + CRM developer + client |
| 31 | WhatsApp CPA-007 / CPA-009 hold | Blocked | Global sending policy is disabled. Preserve ON-HOLD scope pending PMC disposition; do not infer closure or make a new development/date commitment from existing integration code. | PMC + client |

## Tracker reconciliation and closure evidence

- CPA-016–018 and CPA-019–020: supplied notes say live on 30 November / 3 December, but there is no authoritative item-to-deployment/test evidence attached to this review. Relevant source commits support investigation, not automatic promotion from UAT to Done.
- Record the 8 December alert against its exact Add Inquiry coverage and reconcile duplicates before closing the broader Add Inquiry/Follow-up request.
- For each item promoted to Done, capture environment/URL, deployment identifier, tester/date, role, test data reference, expected/actual result and screenshot or log evidence. For integrations also capture partner lead ID, acknowledgement and resulting CRM inquiry/source/assignee.
- PMC should assign named owners and committed closure dates against the supplied 31 December support commitment. None were available to verify or promise during this review.
- This report was saved separately. No tracker entries, production data, configuration or application behavior were changed, and no report was sent to PMC.

## Principal code evidence

- Inquiry assignment and ownership: `src/features/inquiry/actions.ts`, `src/features/inquiry/queries.ts`, `src/lib/access/inquiryOwnership.ts`, `tests/inquiryAssignments.test.mjs`.
- Dashboard/follow-up: `src/features/dashboard/queries.ts`, `src/features/dashboard/DashboardCommandCenterClient.tsx`, `src/features/followup/userScope.ts`, `src/features/followup/queries.ts`, `src/features/followup/FollowupClient.tsx`, `src/lib/inquiryAppointments.ts`, `tests/dashboardLayout.test.mjs`.
- Alerts/search: `app/api/inquiry/previous/route.ts`, `src/features/inquiry/InquiryClient.tsx`.
- Stock/export: `src/features/reports/stock/StockReportClient.tsx`, `app/api/reports/stock/export/route.ts`.
- Insurance/RTO: respective feature actions/clients; `docs/module/existing_ssot/insurance.md` and `docs/module/existing_ssot/RTO_Management.md` provide documented legacy behavior, not a fresh old-CRM UI verification.
- Integrations: `app/api/webhooks`, `src/features/inquiry/partnerWebhook.ts`, `tests/partnerInquiries.test.mjs`.
- Registration: `src/features/inventory/actions.ts`, `prisma/migrations/20261015103000_only_full_inventory_registrations_unique/migration.sql`.
- WhatsApp: `src/lib/whatsapp/sendingPolicy.mjs`.
