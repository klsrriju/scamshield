# ScamShield

**ScamShield** is an AI-powered Community Scam Intelligence, Prevention, and Incident Response Platform. It helps people analyze suspicious messages, report recurring identifiers with honest duplicate-versus-independent accounting, inspect reported associations in an interactive 3D network graph, alert admins when duplicates appear, run consented URL reputation checks, and follow structured recovery checklists.

> **Neutrality & Legal Disclaimer**: Community reports are user-submitted allegations—not judicial determinations or proof of criminality. ScamShield uses neutral statuses (*Unverified*, *Under Review*, *Multiple Reports Received*, *Evidence Supported*, *Disputed*, *Officially Confirmed*), masks personal identifiers publicly, and does **not** file official police or cybercrime complaints on your behalf unless an authorized integration is implemented.

---

## Key Features

### 1. AI Scam Situation Analyzer
- Accepts **SMS**, **WhatsApp**, **Email**, **URLs**, **phone call descriptions**, **UPI payment requests**, **fake job/internship offers**, and **bank impersonation attempts**.
- Uses server-side **Gemini AI** (`GEMINI_MODEL`, default `gemini-helium`) via the `@google/genai` Interactions API (`store: false`) with prompt-injection isolation and Zod-validated structured JSON output.
- Extracts scam category, suspicious claims, psychological manipulation indicators, urgency/payment pressure, confidential-info requests, normalized identifiers, evidence, uncertainty, and next steps.
- Automatically falls back to a **deterministic rule-based analyzer** when Gemini is unavailable, explicitly labeling `detectionSource: "ai"` or `"rule_based_fallback"`.

### 2. Community Reporting & Duplicate Intelligence
- Authenticated users can submit reports with phone numbers, email addresses, URLs/domains, UPI IDs, social handles, descriptions, and restricted evidence files (PNG/JPG/WebP/PDF/TXT, max 5 MB).
- Normalizes identifiers (e.g. phone formatting, Gmail dot/plus canonicalization, URL tracking-parameter stripping, lowercased UPI handles).
- Detects **exact duplicates**, **shared-identifier independent reports**, and **text-similarity cues** (supporting evidence only—never proof).
- Always reports **independent reports** separately from **total submissions** and **excluded duplicate repeats**.
- Supports **dispute filing**, personal report deletion, and JSON privacy export.

### 3. Automated Duplicate Alerts & Admin Feedback (Email + Console)
- Whenever a duplicate or repeat match is detected on report submission, ScamShield creates a record in `admin_duplicate_alerts` and attempts to email the configured `ADMIN_EMAIL` (default `krijutom3@gmail.com`) via **Nodemailer SMTP**.
- Email templates escape all untrusted HTML and include **masked identifiers only**.
- Honestly distinguishes email delivery status: `sent`, `unavailable` (SMTP not configured), or `error` (transport failure)—never faking delivery.
- Every alert appears in **Moderation → Alerts & Feedback**, where moderators/admins can submit structured feedback (**Likely safe**, **Likely scam**, or **Needs more review**) with a rationale and optional official source URL:
  - *Likely safe* → linked reports set to **Disputed**
  - *Likely scam* → **Evidence Supported** (or **Officially Confirmed** only with a valid official source URL)
  - *Needs more review* → **Under Review**
- Includes a **Retry email** action once SMTP credentials are configured, with all actions recorded in `moderation_actions` and `audit_logs`.

### 4. Consented Threat Intelligence (VirusTotal & Google Safe Browsing)
- Real server-side proxies for **VirusTotal v3** and **Google Safe Browsing v4**.
- Requires explicit user consent before sending submitted URLs externally.
- Blocks private, loopback, link-local, metadata, and non-HTTP(S) URLs (**SSRF protection**).
- Honestly returns one of 4 explicit states: `unavailable`, `error`, `no_matches`, or `threat_match`—never treating an unavailable API or zero matches as proof that a URL is safe.

### 5. Interactive Crimson-Obsidian 3D Interface
- Built with a deep **obsidian-and-crimson** theme designed for legibility and contrast.
- **Landing Hero (`CrimsonShieldScene`)**: Interactive procedural 8-part **Three.js 3D defense shield** with PBR studio lighting (`RoomEnvironment`), metallic/crystal reflections, counter-rotating orbital rings, instanced intelligence nodes, and drag-to-orbit controls.
- **Network Relationship Graph (`CrimsonNetwork3D`)**: Interactive **3D Orbit Graph** (default) with raycasted click/hover node inspection, category halo rings, smooth scale damping, and a toggle back to the **2D SVG Graph**. Edges are explicitly labeled *Reported association*.
- **Tactile Motion & Ambient Depth**: Subtle 3D constellation backdrop (`CrimsonAmbientCanvas`), cursor-reactive 3D tilt KPI/feature cards (`TiltCard`), smooth 3D view-transition entrances, `prefers-reduced-motion` support, software-WebGL frame pacing, and clean SVG fallbacks when WebGL is unavailable.

### 6. Incident Response Center (India Resources)
- Six guided recovery checklists: **Job/Internship Scams**, **UPI/Payment Fraud**, **Bank Impersonation**, **Phishing Links**, **Account Compromise**, and **Personal Info Exposure**.
- Persists checklist progress and manual official complaint reference numbers.
- Copyable incident summary formatter and official links (no unapproved government API scraping).

---

## Isolated Demo Environment vs. Live Workspace
- **Demo Sandbox (`isDemo = true`)**: Pre-seeded idempotently in SQLite with **9 clearly labeled fictional sample records** (7 independent reports + 2 exact duplicates across 6 categories) so dashboards, search, intelligence trends, and the 3D relationship graph work immediately.
- **Live Workspace (`isDemo = false`)**: Starts completely clean with zero fabricated incidents. Users can switch between `Live` and `Demo` scopes at any time, and newly submitted reports persist to SQLite in whichever scope is selected.

---

## Tech Stack
| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, Three.js, Recharts, Lucide Icons, Sonner |
| Backend | Node.js, Express, TypeScript (`tsx server.ts`), Zod v4, Multer, Nodemailer |
| Database | SQLite (`better-sqlite3`) via Drizzle ORM (migration-ready PostgreSQL configuration via env vars) |
| AI | `@google/genai` server-side Interactions API + deterministic rule-based fallback |
| Security | `scrypt` password hashing, short-lived in-memory JWT bearer auth, DB-backed RBAC (`user`, `moderator`, `admin`), rate limiting, SSRF validation, HTML escaping, audit logging |

---

## Project Structure
```text
├── server.ts                          # Express + Vite server entry point & API routes
├── server/
│   ├── db/
│   │   ├── schema.ts                  # Drizzle schema (users, reports, identifiers, alerts, audit logs...)
│   │   ├── index.ts                   # SQLite connection & idempotent schema bootstrap
│   │   └── demoSeed.ts                # Isolated fictional demo dataset seeder
│   ├── lib/
│   │   ├── normalize.ts               # Identifier normalization, masking & similarity scoring
│   │   ├── security.ts                # scrypt, JWT, SSRF validator & upload path confinement
│   │   └── audit.ts                   # Immutable audit logging helper
│   ├── middleware/auth.ts             # JWT verification & RBAC guards
│   └── services/
│       ├── analyzer.ts                # Gemini AI analyzer + deterministic rule fallback
│       ├── reports.ts                 # Reporting, duplicate detection, stats, graph & alerts
│       ├── mailer.ts                  # Nodemailer SMTP duplicate alert emailer
│       └── threatIntel.ts             # VirusTotal v3 & Google Safe Browsing v4 proxies
├── src/
│   ├── App.tsx                        # App shell, navigation, Live/Demo switcher & ambient 3D canvas
│   ├── index.css                      # Crimson-obsidian Tailwind v4 theme & 3D motion keyframes
│   ├── shared/
│   │   ├── types.ts                   # Shared API & DTO TypeScript interfaces
│   │   └── incidentGuides.ts          # 6 response checklists & official India resources
│   ├── lib/api.ts                     # Client fetch helper (in-memory JWT bearer token)
│   └── components/
│       ├── LandingView.tsx            # Hero with interactive 3D shield & tilt capability cards
│       ├── DashboardView.tsx          # Overview KPIs (3D tilt), charts & recent submissions
│       ├── AnalyzerView.tsx           # AI / rule-based scam analyzer UI
│       ├── ReportView.tsx             # Scoped report submission, evidence upload & alert confirmation
│       ├── SearchIntelView.tsx        # Normalized masked lookup & consented threat-intel checks
│       ├── IntelligenceView.tsx       # Independent vs duplicate trend charts & table
│       ├── NetworkGraphView.tsx       # 3D Orbit / 2D SVG relationship graph switcher
│       ├── IncidentResponseView.tsx   # Step-by-step checklists & complaint reference tracker
│       ├── AdminModerationView.tsx    # Alerts & Feedback tab, queue, disputes, matches & audit logs
│       ├── ProfilePrivacyView.tsx     # Consent toggle, saved items, deletions & JSON export
│       ├── ui/Primitives.tsx          # Shared buttons, panels, TiltCard & neutral status indicators
│       └── three/
│           ├── webglUtils.ts          # Software-WebGL detection, reduced-motion & fenceSync pacing
│           ├── CrimsonShieldScene.tsx # 8-part procedural 3D shield hero scene
│           ├── CrimsonNetwork3D.tsx   # Interactive 3D spatial network graph
│           └── CrimsonAmbientCanvas.tsx # Subtle 3D particle constellation backdrop
└── tests/
    └── scamshield.test.ts             # Automated backend, security, duplicate & alert tests
```

---

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in only the integrations you want active (never commit real secrets):
   ```bash
   cp .env.example .env
   ```

3. **Run tests & type checks**
   ```bash
   npm test
   npm run lint
   ```

4. **Start the development server**
   ```bash
   npm run dev
   ```
   The full-stack Express + Vite app serves at `http://localhost:3000`.

5. **Production build**
   ```bash
   npm run build
   npm start
   ```

---

## Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | HTTP server port |
| `APP_URL` | No | `http://localhost:3000` | Base URL included in admin review alert emails |
| `GEMINI_API_KEY` | No | — | Server-side Gemini API key (triggers rule-based fallback if unset) |
| `GEMINI_MODEL` | No | `gemini-helium` | Configurable Gemini model ID |
| `JWT_SECRET` | Recommended | Ephemeral dev secret | Secret used to sign short-lived JWT tokens |
| `ADMIN_EMAIL` | No | `krijutom3@gmail.com` | Comma-separated admin emails & duplicate alert recipient(s) |
| `DB_CLIENT` | No | `sqlite` | Database client (`sqlite` default; PostgreSQL migration-ready) |
| `SQLITE_PATH` | No | `./data/scamshield.db` | Local SQLite database file path |
| `SQL_HOST` / `SQL_USER` / `SQL_PASSWORD` / `SQL_DB_NAME` | No | — | Optional PostgreSQL / Cloud SQL settings for future migration |
| `VIRUSTOTAL_API_KEY` | No | — | Optional VirusTotal v3 API key (shows `unavailable` if unset) |
| `GOOGLE_SAFE_BROWSING_API_KEY` | No | — | Optional Google Safe Browsing v4 key (shows `unavailable` if unset) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | No | — | Optional SMTP settings for real duplicate-alert email delivery |

---

## Key API Endpoints

| Method | Endpoint | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Server & provider availability status (no secrets exposed) |
| `POST` | `/api/auth/register` / `/api/auth/login` | Public | Account creation & login (`scrypt` + JWT) |
| `POST` | `/api/analyze` | Public | Gemini AI scam analysis with deterministic rule-based fallback |
| `GET` / `POST` | `/api/reports` | Public / Auth | Scoped report list & submission (triggers duplicate detection + admin alert) |
| `POST` | `/api/reports/:id/evidence` | Owner | Restricted evidence upload (max 5 MB) |
| `GET` | `/api/evidence/:id/download` | Owner / Mod | Authenticated evidence download |
| `POST` | `/api/reports/:id/dispute` | Auth | Submit dispute and mark report *Disputed* |
| `GET` | `/api/intelligence/search` | Public | Normalized masked identifier lookup |
| `GET` | `/api/intelligence/stats` | Public | Scoped KPI metrics & chart series |
| `GET` | `/api/intelligence/graph` | Public | Relationship graph nodes & edges (*Reported association*) |
| `POST` | `/api/threat-intel/check` | Public | Consented, SSRF-safe VirusTotal / Safe Browsing URL lookup |
| `GET` / `PUT` | `/api/incidents/progress` | Auth | Persist recovery checklist progress |
| `GET` / `POST` | `/api/incidents/references` | Auth | Track manual official complaint reference numbers |
| `GET` | `/api/admin/overview` | Mod / Admin | Moderation queue, duplicate alerts, disputes, matches, logs & users |
| `POST` | `/api/admin/alerts/:id/feedback` | Mod / Admin | Record *safe* / *scam* / *uncertain* admin decision & rationale |
| `POST` | `/api/admin/alerts/:id/resend` | Mod / Admin | Retry SMTP delivery for a queued duplicate alert |
| `PATCH` | `/api/admin/reports/:id/moderate` | Mod / Admin | Update report neutral status / duplicate flag with rationale |
| `GET` | `/api/user/dashboard` / `/api/user/export` | Auth | Personal history & privacy JSON export |

---

## Security & Privacy Highlights
- **No secrets in client code**: Gemini, VirusTotal, Safe Browsing, and SMTP credentials stay strictly server-side.
- **In-memory JWT tokens**: Auth tokens are kept in React state memory rather than `localStorage`.
- **Masked public identifiers**: Raw phone numbers, emails, and handles are hidden in public search results, graph labels, and alert emails.
- **Prompt-injection isolation**: Suspicious user messages are treated as untrusted data and validated against strict Zod schemas.
- **SSRF defense & upload confinement**: External URL lookups block internal/private ranges and evidence uploads enforce safe resolved paths and allowlisted MIME types.
- **Auditability**: Moderation decisions, duplicate alert feedback, and email resends are logged with timestamps and actor identity.

---

## Automated Tests
Run the full backend & logic suite with:
```bash
npm test
```
Tests run against an isolated temporary SQLite database and cover identifier normalization, masking, similarity scoring, `scrypt`/JWT auth, SSRF blocking, path confinement, rule-based fallback, honest unavailable threat-intel behavior, Live/Demo isolation, duplicate vs. independent counting, HTML-escaped duplicate alert emails with unconfigured SMTP honesty, and India incident response guides.

---

## Official Indian Cybercrime Resources
- **National Cyber Crime Reporting Portal**: https://cybercrime.gov.in/
- **National Cyber Crime Helpline**: `1930`
- **RBI Fraud Awareness (RBI Kehta Hai)**: https://rbikehtahai.rbi.org.in/
- **Chakshu / Sanchar Saathi**: https://sancharsaathi.gov.in/sfc/

---

## License
MIT (or repository owner license). Built as a hackathon MVP—review security settings, configure a strong `JWT_SECRET`, and migrate to managed PostgreSQL before public production deployment.
