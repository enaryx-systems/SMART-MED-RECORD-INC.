# Smart Med Records — repository guide

This file documents the repo layout, per-app commands, and conventions for anyone (human or AI
agent) working across the codebase. For PR-review rules and severity policy, see [AGENTS.md](AGENTS.md).

## Repository layout

Two independent apps, each installed and run on its own — there is no top-level package manager
tying them together. Always `cd`/`pnpm --dir` into the relevant app before running its commands.

| Path                   | Stack                                                                                            | Port | Role                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ---- | ----------------------------------------------------------------- |
| [apps/api/](apps/api/) | NestJS 11 + Prisma 6 + JWT (bcryptjs)                                                            | 4000 | REST API, auth, RBAC, domain logic. Owner of the database schema. |
| [apps/web/](apps/web/) | Next.js 15 (App Router) + React 19 + TanStack Query + Redux Toolkit (UI state only) + Tailwind 3 | 3000 | Public marketing site + client/admin portal.                      |

The root `package.json` is its own independent pnpm install too — it owns repo-wide tooling
(ESLint, Prettier, the P1/P2 quality-gate scripts) that spans both apps, plus convenience scripts
that shell into each app. It is **not** an npm/pnpm workspace root.

`apps/web` itself carries two clearly separated areas, split consistently across `app/`,
`components/`, and `lib/`:

| Area                           | Routes                                                                                                            | Components                                                 | Notes                                                                  |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| **Website** (public marketing) | `app/(website)/` — a route group, so it adds no path segment (`/`, `/about`, `/contact`, `/features`, `/pricing`) | `components/website/` (header, footer, hero backdrop)      | Static content; `lib/data/services.ts` holds its service-catalog copy. |
| **Portal** (authenticated app) | `app/portal/` — a real folder, so `/portal/login`, `/portal/dashboard`, etc. are real paths                       | `components/portal/` (sidebar, header, stat cards, charts) | Backed by the API; auth-gated in `app/portal/layout.tsx`.              |

Shared across both: `components/app/` (root providers), `components/brand/` (logo), and the
function-scoped `lib/{api,auth,types}/` (network client, session storage, shared domain types).
Never import portal-only code (e.g. `lib/auth/session.ts`, anything under `components/portal/`)
from a website page, or vice versa — the two areas should stay independently deletable.

## Common commands

### Root (repo-wide tooling)

```bash
pnpm install                # root devDependencies only (eslint, prettier, quality-gate scripts)
pnpm run dev                 # runs both apps concurrently (shells into each app's own pnpm)
pnpm run build                # apps/api build, then apps/web build
pnpm run lint / lint:fix       # eslint.config.mjs covers apps/api/**/*.ts and apps/web/**/*.{ts,tsx}
pnpm run format / format:check  # prettier across the repo
pnpm run typecheck             # tsc --noEmit in each app, via `pnpm --dir <app> exec tsc`
pnpm run quality               # the full local gate (mirrors CI's required checks)
pnpm run db:generate / db:migrate / db:seed   # shells into apps/api's own prisma scripts
```

### `apps/api/` (pnpm)

```bash
pnpm install
pnpm run start:dev        # nest start --watch
pnpm run build             # nest build
pnpm test                  # unit tests (workflow state machines, formatting, estimate)
pnpm run test:exports      # every service × every export format (needs Chromium for PDF)
pnpm run test:e2e          # full SOP journey against the local DB (synthetic data, cleans up)
pnpm run prisma:generate / prisma:migrate / prisma:seed
```

### `apps/web/` (pnpm)

```bash
pnpm install
pnpm run dev     # next dev
pnpm run build    # next build (output: standalone)
```

## Conventions

- **NestJS modules are feature-scoped**, one per domain (`modules/auth/`, `modules/cases/`), each
  following `*.module.ts` / `*.controller.ts` / `*.service.ts` / `dto/*.dto.ts`. Add new backend
  functionality as a new module registered in [app.module.ts](apps/api/src/app.module.ts) rather
  than growing an existing one.
- **Database access** goes through `PrismaService` ([common/prisma/prisma.service.ts](apps/api/src/common/prisma/prisma.service.ts)),
  a global provider. The generated client is the standard `@prisma/client` (no custom output path).
- **Auth**: [Clerk](https://clerk.com). The portal signs in with Clerk's `<SignIn>`
  ([app/portal/login/page.tsx](apps/web/app/portal/login/page.tsx)) and sends Clerk's session JWT
  as a bearer token; the API verifies it with `@clerk/backend` in the global
  [ClerkAuthGuard](apps/api/src/common/auth/clerk-auth.guard.ts) and maps it to a `User` row by
  `clerkUserId` (`GET /api/auth/me` returns that user). There is no API login endpoint and no
  self sign-up: admins create logins (Users, or **Approve** on a Leads row), and the login page's
  **Request access** form files a "Portal registration" lead for an admin to approve or reject.
  The global guard + `RolesGuard` protect every route by default — opt out with `@Public()`
  ([common/auth/public.decorator.ts](apps/api/src/common/auth/public.decorator.ts)), restrict by
  role with `@Roles(Role.ADMIN)`, and read the authenticated user with `@CurrentUser()`.
- **Multi-tenancy & roles**: every `User` and `Case` belongs to an `Organization`
  (`apps/api/prisma/schema.prisma`). Client-side users (`Role.CLIENT`) belong to one law-firm
  `Organization` and only ever see that firm's cases/invoices (team seats). Internal staff belong
  to the seeded `INTERNAL` organization. Six roles: `CLIENT`, `ADMIN` (case coordinator + super
  admin: everything, estimates, assignment, settings), `PRODUCER`, `REVIEWER` (MD/nurse) and
  `AUDITOR` (final QC) — the three SOP checkpoints, scoped to the order lines they're assigned to —
  and `BILLING` (invoices + a minimal case picker — no case documents/comments/content). On each
  order line producer, reviewer and auditor must be three different people (admin override with a
  logged reason). RBAC is enforced server-side per endpoint; the frontend route guard
  ([lib/auth/role-routes.ts](apps/web/lib/auth/role-routes.ts)) is a UX convenience only.
- **SOP workflow** (Medical Records Review SOP v1.0): case statuses and order-line statuses are pure
  state machines in [modules/workflow/case-workflow.ts](apps/api/src/modules/workflow/case-workflow.ts)
  (unit-tested). Never set `Case.status` / `OrderLine.status` directly — go through
  `WorkflowService`, which applies the transition with an optimistic status guard, writes the case
  timeline and sends templated emails after commit. There is **no client
  approval step**: once records are in, the coordinator prepares an internal estimate (pricing
  only, never sent to the client), assigns each line and starts processing; the due date is set
  when processing starts. `AWAITING_APPROVAL` / `APPROVED_ASSIGNED` and the `approved*` columns
  remain only for older cases.
  Delivery is explicit: once every line is released the case waits in `FINAL_AUDIT` until an
  admin presses **Send to client** (`POST /api/cases/:id/send-to-client`), which sets
  `Case.sentToClientAt`, delivers the case and emails the client. Until then the client sees no
  released versions, staff-uploaded files or the case invoice. Sending force-releases any service
  that isn't released yet (with a confirm prompt that names services with no content).
- **Deliverables are edited in the portal, never in Word/Excel.** Each of the 18 services has a
  locked template ([modules/deliverables/templates.ts](apps/api/src/modules/deliverables/templates.ts));
  content is versioned JSON (`Deliverable`), validated by
  [content.ts](apps/api/src/modules/deliverables/content.ts). Release locks a version; revisions
  create the next. DOCX/XLSX/PDF/hyperlinked-PDF files are generated from that JSON by
  `modules/deliverables/exporters/`. Human-only fields (damages, policy limits, examiner findings,
  physician opinions) are never filled automatically.
- **No AI features.** Record extraction, AI case summaries and semantic search were removed (no
  OpenAI/Qdrant, and no Redis/BullMQ job queue). Don't reintroduce them without a decision to.
- **PHI**: real sample deliverables live in the git-ignored `Smart Med Records - All Uploaded Files
(PDF)/` folder — reference only, never commit, never copy patient data into code, seeds or tests
  (synthetic names only). Default emails carry the case reference, not patient names.
- **Frontend routing**: the portal lives under `app/portal/` as a real folder (not a Next.js route
  group), so `/portal/login`, `/portal/dashboard`, etc. are real URL paths. The public marketing
  site lives under `app/(website)/`.
- **Frontend data**: server state (cases, stats) goes through TanStack Query, calling the typed
  wrapper in [lib/api/client.ts](apps/web/lib/api/client.ts) (attaches the JWT as an
  `Authorization: Bearer` header from [lib/auth/session.ts](apps/web/lib/auth/session.ts)).
  **UI-only state** (currently: sidebar expand/collapse) goes through Redux Toolkit
  ([redux/store.ts](apps/web/redux/store.ts), [redux/uiSlice.ts](apps/web/redux/uiSlice.ts)) — Redux
  never holds session/user data; that stays in `lib/auth/session.ts` (JWT in `localStorage`, read
  via `getSession()`).
- **Portal UI**: shared pieces (sidebar, header, stat cards, charts) live in
  [components/portal/](apps/web/components/portal/); brand assets/logo in
  [components/brand/](apps/web/components/brand/).

## Database

- One PostgreSQL database, owned by `apps/api/prisma/schema.prisma`. Any schema change **must**
  ship a migration under `apps/api/prisma/migrations/` (`pnpm run db:migrate` from `apps/api/`,
  or `pnpm run db:migrate` from the root). Never `prisma db push` outside local scratch work.
- `apps/api/prisma/seed.ts` seeds an internal organization (`ADMIN`, `REVIEWER`, `BILLING` demo
  accounts) plus two client-firm organizations (each with two `CLIENT` demo accounts, to
  demonstrate shared team-seat visibility), sample cases across every `CaseStatus`, and a couple of
  sample invoices/timeline events.

## Deployment

- `apps/web` auto-deploys via **Vercel's own git integration** on pushes to `development`
  (`apps/web/vercel.json` restricts branch deploys to `development`; see the root `README.md`'s
  branch workflow section). There is no custom build/deploy GitHub Action for it — Vercel handles
  build and deploy itself once the repo is imported with `apps/web` as the Root Directory.
- **The Vercel deploy currently serves the marketing site only.** `apps/web` is one Next app
  holding both areas, but `apps/api` has no host yet, so the portal can't reach its backend.
  `NEXT_PUBLIC_PORTAL_ENABLED` gates it: unset (the Vercel default) → `next.config.ts` redirects
  every `/portal/*` request to `/` and the header/footer drop their portal links; set to `true`
  (and redeploy) once the API is hosted. `middleware.ts` also only runs `clerkMiddleware()` when
  the flag is on, so the marketing build needs no Clerk keys.
- **`apps/api` is hosted on Render (free plan)** via the root [render.yaml](render.yaml) Blueprint:
  the API runs from `apps/api/Dockerfile` (auto-deploys from `development`). The database and
  uploaded records live in a free **Supabase** project — Postgres via the Session pooler URL, files
  in a private `case-records` bucket through Supabase Storage's S3-compatible endpoint (`S3_*` /
  `AWS_*` env vars). Secrets are entered in the Render dashboard, never committed. Free-tier limits
  (API sleeps when idle, 512 MB, Supabase pauses/no backups) make this a testing setup; the plan is
  paid Render or AWS before real patient records. The container never runs migrations — apply them
  with `DATABASE_URL=<Supabase URL> pnpm --dir apps/api exec prisma migrate deploy`. Starting
  logins for a fresh database come from `pnpm --dir apps/api run accounts:create` (one per role,
  random passwords, printed once); `seed.ts` is demo data for local use only.
- CI (`.github/workflows/quality-gate.yml`) covers policy checks, lint/typecheck, build, dependency
  audit, and a Docker image build + Trivy vulnerability scan (HIGH/CRITICAL fails the build) for
  both apps — but stops at "image builds and is scanned," not "image is pushed and deployed."

## Further reading

- [AGENTS.md](AGENTS.md) — AI PR-review contract (severity policy, database/security rules, review
  procedure and output format).
- [CONTRIBUTING.md](CONTRIBUTING.md) — branch workflow and local verification steps.
