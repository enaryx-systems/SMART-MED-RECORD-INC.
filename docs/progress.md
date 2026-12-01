# Portal build progress

Tracks the Smart Med Records Portal build spec (milestones M0–M8) against what
exists in this repo. The portal is built on the existing stack (NestJS + Prisma

- Clerk API, Next.js web), not the spec's Auth.js/Next-API stack.

Branch: `feat/portal-spec-build`.

## Done

| Area                         | What exists                                                                                                                                                                  | Where                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Intake (M2)                  | Patient, DOB, sex, date of injury (or unknown), incident, insured, claim no.; 18-service catalog with per-service options; Demand Letter suggests Billing Summary + Exhibits | `apps/web/app/portal/records/new/`, `lib/data/service-catalog.ts` |
| SOP lifecycle (M2/M4)        | 12 SOP statuses + On Hold/Canceled; order-line lifecycle; pure state machines with unit tests; optimistic status guards; timeline events                                     | `apps/api/src/modules/workflow/`                                  |
| Roles (M0)                   | Producer and Auditor added; separation of duties per order line with logged admin override                                                                                   | `schema.prisma`, `workflow.service.ts`                            |
| Estimate & approval (M2)     | Estimate Calculator (40/60 pages/hour, uplifts, ±band, rush), per-service split, EDD in business days, email B, client approve/decline with who/when/IP                      | `estimate.ts`, `estimate-card.tsx`                                |
| Merged records (M3)          | MMR built from uploads in order of receipt, pages stamped `001…` lower-left; records viewer                                                                                  | `exporters/pdf.ts`, `/portal/mmr/[caseId]`                        |
| Deliverables (M4)            | All 18 services edited in the portal (forms, paragraphs, grids, banner rows, PDF REF, red-italic comments, row verification); versioned; release locks; revisions            | `modules/deliverables/`, `/portal/line/[id]`                      |
| Exports (M4)                 | DOCX, XLSX (live formulas; Billing Summary and 4-sheet Indexing layouts), PDF, hyperlinked PDF jumping into the MMR, Exhibits bundle                                         | `exporters/` — `pnpm run test:exports`                            |
| Review & audit (M4)          | MD review queue (pass/return with notes); final audit with automated QA checklist + read-through; release                                                                    | `qa.ts`, `/portal/reviewer/queue`, `/portal/audit`                |
| Delivery & follow-up (M4/M5) | Delivery Mail (D), missing-records table, follow-up email (E) after N days, overdue → payment pending, invoice paid → closed                                                 | `workflow.service.ts` (`sweep`, `invoicePaid`)                    |
| Operations                   | Case tracker with XLSX export, workload board, leads (website form → lead → convert to firm)                                                                                 | `/portal/admin/*`                                                 |
| Admin                        | Rates & SLA, email templates (A–E + others) with merge fields, email log, audit log, reports                                                                                 | `/portal/admin/*`                                                 |

Verified: unit tests (26), export smoke test (18 services × all formats), and
an end-to-end SOP journey against Postgres (`pnpm run test:e2e`).

## Not yet built

- **AI draft layer (M6/M7)**: classify/extract/link/detect, AI drafts per
  service, confidence scores, verbatim checks, Case Q&A. The existing
  `modules/ai` extraction/search is untouched. Staff currently fill
  deliverables by hand in the portal.
- **Indexing editor helpers**: page thumbnails, bulk actions and
  merge/split by page range; MMR bookmarks by document type.
- **Billing (M5)**: Stripe online payments, price book per service/firm,
  ageing buckets, automatic invoice draft at delivery. Existing manual
  invoices are kept.
- **Auth hardening**: MFA enforcement, lockout, session timeout, IP allow-list
  (configure in Clerk).
- **Firm roles**: Firm Admin / Firm Viewer split of `CLIENT`; firm team page.
- **Golden-file tests** against the sample templates; Playwright E2E through
  the UI.
- **Pain chart line graph** in XLSX/PDF exports.
- **Hosting**: the API still has no production host. PHI routes must run under
  a BAA (Azure per the Blueprint).

## Open questions for operations (spec §18)

1. Is PDF REF mandatory on List of Injuries, Treatment Chart and Pre-Existing?
   Current default: yes, as a column.
2. Column names: "TREATMENT PLAN" vs "TREATMENT CHART"; "PDF REF" vs "Page
   Number (PDF Ref)". Current default: as in the spec §8.
3. Exact scope of "MC (Case Summary)". Current default: the Case Summary and
   Injury Report, without the Detailed Summary.
4. Default Accident Timeline layout. Current default: Phased.
5. Who supplies future medical cost ranges in demand letters. Currently left
   as human-only inputs.
6. Are 40/60 pages per hour fixed or per case type? Currently one global
   setting.
7. SLA business days per service and rush rules. Currently one SLA (5 days;
   rush 2).
8. Should clients download final files before payment? Currently locked
   until the invoice is paid, which matches the previous portal behaviour.
   Toggle in Rates & SLA.
