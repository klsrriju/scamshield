# ScamShield

ScamShield is a full-stack community scam intelligence, prevention, and incident response platform. It helps users analyze suspicious messages, report recurring identifiers with transparent duplicate-vs-independent accounting, run consented URL reputation checks when external threat-intelligence APIs are configured, and follow verified incident response checklists.

> **Important Neutrality & Disclaimer**: Community reports are user-submitted allegations and never prove criminality. ScamShield does **not** submit official police or cybercrime complaints on your behalf unless an authorized integration is implemented.

## Tech Stack (MVP Runtime)
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide icons, Sonner toasts
- **Backend**: Node.js, Express, TypeScript (`tsx server.ts`)
- **Database**: Drizzle ORM + SQLite (`better-sqlite3`) for zero-blocker MVP persistence, structured to migrate cleanly to PostgreSQL via environment configuration (`DB_CLIENT`, `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`)
- **AI Analysis**: Configurable `GEMINI_MODEL` (default `gemini-helium`) via `@google/genai` server-side Interactions API (`store: false`), with a deterministic **rule-based fallback** when Gemini is unavailable
- **Threat Intelligence**: VirusTotal v3 & Google Safe Browsing v4 server-side proxies with consent gate, SSRF protection, and explicit 4-state results (`unavailable`, `error`, `no_matches`, `threat_match`)
- **Auth & Security**: `scrypt` password hashing, in-memory JWT bearer tokens, DB-backed RBAC (`user`, `moderator`, `admin`), rate limiting, Zod validation, restricted evidence uploads, and immutable audit logs

## Environment Variables
Copy `.env.example` to `.env` for local runs (do not commit real secrets):
- `GEMINI_API_KEY` — server-side Gemini API key (optional; triggers rule-based fallback if missing)
- `GEMINI_MODEL` — defaults to `gemini-helium`
- `JWT_SECRET` — signing key for JWT sessions (falls back to ephemeral secret in dev)
- `ADMIN_EMAIL` — comma-separated emails automatically granted `admin` role
- `SQLITE_PATH` — path to SQLite DB (default `./data/scamshield.db`)
- `VIRUSTOTAL_API_KEY` — optional VirusTotal v3 key
- `GOOGLE_SAFE_BROWSING_API_KEY` — optional Google Safe Browsing v4 key

## Live Workspace vs. Demo Environment
- **Live Workspace** starts completely empty with real user accounts and submissions.
- **Demo Environment** (`isDemo = true`) is strictly isolated and contains clearly labeled **fictional** sample reports (internship fee scam, UPI refund request, bank KYC impersonation, shared identifiers, and one exact duplicate submission) to demonstrate community intelligence and the network relationship graph without polluting production data.

## Key API Routes
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Runtime & provider availability (no secrets) |
| `POST` | `/api/auth/register` / `/api/auth/login` | Account creation & sign-in (`scrypt` + JWT) |
| `POST` | `/api/analyze` | Gemini AI scam analysis with transparent rule-based fallback |
| `GET` / `POST` | `/api/reports` | Scoped report listing & creation with duplicate detection |
| `POST` | `/api/reports/:id/evidence` | Restricted evidence upload (PNG/JPG/WebP/PDF/TXT, max 5 MB) |
| `GET` | `/api/evidence/:id/download` | Authenticated, owner/moderator-only download |
| `POST` | `/api/reports/:id/dispute` | File dispute & transition status to `Disputed` |
| `GET` | `/api/intelligence/search` | Normalized masked identifier lookup |
| `GET` | `/api/intelligence/stats` | Scoped dashboard metrics & chart series |
| `GET` | `/api/intelligence/graph` | Relationship graph (edges labeled *Reported association*) |
| `POST` | `/api/threat-intel/check` | Consented SSRF-safe VirusTotal / Safe Browsing lookup |
| `GET` / `PUT` | `/api/incidents/progress` | Persistent checklist progress |
| `GET` / `POST` | `/api/incidents/references` | Manual official complaint reference tracker |
| `GET` | `/api/admin/overview` | RBAC-protected moderation queue, disputes, audit logs & users |
| `PATCH` | `/api/admin/reports/:id/moderate` | Update neutral status / duplicate flag with audit rationale |
| `GET` | `/api/user/dashboard` / `/api/user/export` | Personal history & privacy JSON export |

## Commands
- `npm run dev` — Run full-stack Express + Vite server on port 3000
- `npm run build` — Build frontend bundle into `dist/`
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm test` — Run automated backend & logic test suite

## Official Indian Resources
- **National Cyber Crime Reporting Portal**: https://cybercrime.gov.in/
- **National Cyber Crime Helpline**: `1930`
- **RBI Fraud Awareness**: https://rbikehtahai.rbi.org.in/
- **Chakshu / Sanchar Saathi**: https://sancharsaathi.gov.in/sfc/
