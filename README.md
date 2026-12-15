# Tempo

**Lecturer workload planning, semester scheduling, and credit balance tracking.**

Tempo brings schools, lecturers, subjects, classes, and teaching assignments into one workspace. Its credit ledger carries each lecturer’s surplus or shortfall into the next semester, giving academic teams a continuous view of workload.

![Tempo logo](src/assets/tempo-logo.png)

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Roles and permissions](#roles-and-permissions)
- [Credit ledger](#credit-ledger)
- [Data model](#data-model)
- [Project structure](#project-structure)
- [Development commands](#development-commands)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)

## Features

- **Academic administration:** schools, lecturers, subjects, rooms, semesters, and workload policies.
- **Teaching assignments:** class allocation and pair teaching with individual lecturer credit allocations.
- **Timetables:** lecturer clash detection and room double-booking checks, with online rooms exempt from room conflicts.
- **Credit ledger:** required credits, targets, adjustments, debt, and surplus across semesters.
- **Semester closing:** frozen workload snapshots with ordered closing and reopening.
- **Scoped access:** school-specific administration and personal lecturer views.
- **Reporting:** Excel exports and printable PDF views.
- **Personal workspace:** light and dark themes, profile photos, and an installable app with an offline fallback.
- **Audit history:** administrative change records and Super Admin-only permanent deletion.

## Architecture

Tempo is a server-rendered Node.js application. Express handles requests, EJS renders pages, and models use parameterised SQL through `mysql2`. MySQL stores application data and sessions. Browser JavaScript enhances forms, navigation, filters, and theme controls.

```mermaid
flowchart LR
    Browser[Browser / installed app] --> Middleware[Express middleware]
    Middleware --> Routes[Routes and controllers]
    Routes --> Views[EJS views]
    Views --> Browser
    Routes --> Services[Services and domain logic]
    Routes --> Models[SQL models]
    Services --> Models
    Models --> DB[(MySQL)]
    Middleware --> Sessions[MySQL session store]
    Sessions --> DB
    Build[Tailwind CSS and esbuild] --> Assets[Compiled assets]
    Assets --> Browser
```

| Layer | Technology |
| --- | --- |
| Runtime | Node.js 22+, ES modules |
| Server and views | Express 5, EJS |
| Database | MySQL 8+, `mysql2`, raw parameterised SQL |
| Validation and security | Zod, Helmet CSP, CSRF protection, login rate limiting |
| Sessions | `express-session`, custom MySQL store |
| Frontend build | Tailwind CSS 4, esbuild |
| Assets and reports | Sharp, ExcelJS, Manrope, animated Lucide icons, Blobatar |

## Getting started

### Prerequisites

- Node.js **22 or newer** and npm.
- MySQL **8+**. The schema uses the MySQL 8 `utf8mb4_0900_ai_ci` collation.
- For the isolated demo, `mysqld` on your `PATH`, or its absolute path in `MYSQLD_PATH`.

### Option A: isolated demo

From the project directory:

```powershell
npm ci
npm run preview
```

Open [http://127.0.0.1:3020](http://127.0.0.1:3020).

The preview starts private MySQL storage in `.local/mysql` on port **3341**, creates `tempo_demo`, applies the schema and migrations, seeds records, builds assets, and starts the app. A running MySQL instance is reused only if its data directory matches the preview directory.

If MySQL is not on your `PATH`, set its location before starting:

```powershell
$env:MYSQLD_PATH = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld.exe'
npm run preview
```

All demo accounts use password **`Tempo-Demo-2026!`**:

| Email | Role / scope |
| --- | --- |
| `super@tempo.test` | Super Admin, hidden from account lists |
| `management@tempo.test` | Management, all schools |
| `admin.stl@tempo.test` | Admin, Transportation and Logistics + Business |
| `admin.sit@tempo.test` | Admin, Information Technology |
| `amru@tempo.test` | Lecturer, Dr Amru’s own records |

The August 2025 demo contains **7 schools, 47 lecturers, 150 subjects, and 198 classes**, including pair teaching and part-time staff. It also creates a January 2026 planning semester. The seed is skipped when semester `AUG2025` already exists.

Records were converted from the August 2025 loading workbook. Credit hours use the workbook value, falling back to the course code’s last digit when blank. Rooms come from the timetable PDF. Class days and times were not imported; enter them in the app to populate timetables and enable meaningful clash checks.

### Option B: your own MySQL database

1. Install dependencies and create local configuration:

   ```powershell
   npm ci
   Copy-Item .env.example .env
   ```

2. Edit `.env` with MySQL credentials and a random `SESSION_SECRET` of at least 32 characters. The MySQL user must already exist and have permission to create the configured database and tables, or have access to an appropriately provisioned database.

3. Initialise the baseline schema and apply pending migrations:

   ```powershell
   npm run db:schema
   ```

4. Set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `.env`, then provision the first Super Admin:

   ```powershell
   npm run db:super-admin
   ```

   New accounts need a password of at least 12 characters. An existing email is promoted and reactivated with its password preserved. Remove `ADMIN_PASSWORD` from `.env` afterwards. Super Admin cannot be assigned through the app.

5. Start development:

   ```powershell
   npm run dev
   ```

   Open [http://127.0.0.1:3020](http://127.0.0.1:3020) and sign in. Configure schools, rooms, load policy, and semesters, then add lecturers, subjects, classes, and assignments.

## Configuration

The application reads `.env` through `dotenv`. Start with [.env.example](.env.example) and keep credentials out of version control.

| Variable | Default / purpose |
| --- | --- |
| `NODE_ENV` | `development` in the example; `production` enables secure cookies and production security headers |
| `PORT` | `3020`; the server binds to `127.0.0.1` |
| `APP_NAME` | `Tempo`; page titles and web app manifest |
| `SESSION_SECRET` | Required, at least 32 random characters |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` |
| `DB_USER` / `DB_PASSWORD` | `tempo` / your MySQL password |
| `DB_NAME` | `tempo` |
| `TRUST_PROXY` | `0`; use `1` behind one trusted HTTPS reverse proxy |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Super Admin provisioning command settings |
| `MYSQLD_PATH` | Preview only: server executable, defaults to `mysqld` |
| `PREVIEW_PORT` / `PREVIEW_DB_PORT` | Preview only: `3020` / `3341`; database port must be 1024–65535, excluding 3306 |

The preview overrides database settings, the session secret, and demo mode for its own process. Regular development and production use the configured database.

## Roles and permissions

| Capability | Super Admin | Management | Admin | Lecturer |
| --- | --- | --- | --- | --- |
| Manage schools, rooms, semesters, load policy | Yes | Yes | — | — |
| Manage lecturers, subjects, classes, assignments | All schools | All schools | Assigned schools | — |
| View classes, timetable, ledger | All schools | All schools | Assigned schools | Own records |
| Apply credit adjustments | All schools | All schools | Assigned schools | — |
| Set opening balances, close/reopen semesters | Yes | Yes | — | — |
| Create Management accounts | Yes | — | — | — |
| Create Admin accounts | Yes | Yes | — | — |
| Create Lecturer accounts | Yes | Yes | In scope | — |
| Permanently delete records | Yes | — | — | — |
| Visible in account lists | No | Yes | Yes | Yes |

Admins can belong to several schools. A lecturer belongs to one school; subjects can be offered to several. An admin can manage a class when at least one of its subject’s schools is in scope. Permanent deletion requires dependency review and typing `DELETE`.

## Credit ledger

Tempo processes applicable semesters from oldest to newest for each lecturer:

```text
required = personal override, otherwise the semester’s employment-type requirement
opening  = previous closing balance, or the lecturer’s initial opening balance
target   = max(0, required - opening)
closing  = opening + loaded credits + adjustments - required
```

Negative closing balances represent debt; positive balances represent surplus. Values within the configured tolerance are labelled balanced. Credits are rounded to two decimal places.

```mermaid
flowchart TD
    Start[Initial opening balance] --> Opening[Semester opening balance]
    Policy[Semester requirement or personal override] --> Target[Target: required minus opening, minimum zero]
    Opening --> Target
    Opening --> Closing[Closing: opening + loaded + adjustments - required]
    Policy --> Closing
    Loads[Assigned credits from open classes] --> Closing
    Adjustments[Credit adjustments] --> Closing
    Closing --> Status[Debt / balanced / surplus, using tolerance]
    Closing --> Next[Next semester opening balance]
    Next --> Opening
```

For example, with 20 required credits per semester:

| Semester | Opening | Required | Target | Loaded | Adjustment | Closing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First | 0 | 20 | 20 | 16 | 0 | −4 |
| Second | −4 | 20 | 24 | 26 | 0 | +2 |
| Third | +2 | 20 | 18 | 18 | 0 | 0 |

- Semesters copy requirements from **Settings → Load policy** when created. Policy changes can optionally apply to open semesters.
- Part-time staff use the semester’s part-time requirement unless a personal override exists.
- Cancelled classes contribute no credits. Pair teaching uses each lecturer’s own recorded assignment credits.
- Adjustments cover supervision, release time, and other corrections.
- Closing saves snapshots. Close earlier semesters first; reopen later closed semesters first when revising history.
- Semesters ending before a lecturer’s start date are skipped. Inactive lecturers enter open-semester calculations only with loads or adjustments; existing snapshots remain included.

See [ledger arithmetic](src/lib/ledger.js) and [ledger services](src/services/ledger.service.js) for calculation and snapshot handling.

## Data model

Core academic and ledger relationships are shown below. Accounts, sessions, settings, audit, and profile photo tables support these workflows and are omitted for readability.

```mermaid
erDiagram
    schools ||--o{ lecturers : contains
    schools ||--o{ subject_schools : offers
    subjects ||--o{ subject_schools : belongs_to
    semesters ||--o{ classes : schedules
    subjects ||--o{ classes : defines
    rooms o|--o{ classes : hosts
    classes ||--o{ class_lecturers : has
    lecturers ||--o{ class_lecturers : teaches
    lecturers ||--o{ credit_adjustments : receives
    semesters ||--o{ credit_adjustments : includes
    lecturers ||--o{ load_snapshots : has
    semesters ||--o{ load_snapshots : freezes
```

The baseline is [database/schema.sql](database/schema.sql). SQL changes belong in [database/migrations](database/migrations). Applied migration checksums prevent silently editing migration history.

## Project structure

```text
database/
  schema.sql             Baseline schema
  migrations/            Ordered SQL migrations
  seed/aug2025.json       Workbook-derived demo dataset
scripts/                 Build, development, database, and preview tools
src/
  app.js                 Express application and middleware
  server.js              Startup and shutdown
  assets/                Source images, icons, and asset provenance
  client/                Browser interaction modules
  config/                Environment, database, navigation, session settings
  controllers/           Request handling and reporting
  lib/                   Ledger arithmetic, permissions, validation, helpers
  middleware/            Authentication, CSRF, error handling
  models/                Parameterised database queries
  pwa/                   Service worker
  routes/                Authentication, page, and action routes
  services/              Ledger operations, sessions, profile photos
  styles/                Tailwind entry point and application styles
  views/                 EJS pages and partials
tests/                   Ledger and permission tests
public/assets/           Generated frontend assets (not committed)
.local/                  Preview database and uploads (not committed)
```

## Development commands

| Command | Purpose |
| --- | --- |
| `npm ci` | Install dependencies from the lockfile |
| `npm run dev` | Build assets once, then start Node’s server watch mode |
| `npm run build` | Check text encoding and compile CSS, JavaScript, fonts, and icons |
| `npm start` | Run the server with existing compiled assets |
| `npm test` | Run ledger and permission tests using Node’s test runner |
| `npm run db:schema` | Create the database and baseline tables, then apply migrations |
| `npm run db:migrate` | Apply pending migrations to an initialised database |
| `npm run db:super-admin` | Create or promote a Super Admin |
| `npm run preview` | Start the isolated seeded demo and build assets |

Re-run `npm run build` after changing browser JavaScript, styles, or source assets. Development mode watches server files but does not continuously rebuild frontend assets. Tests require no running database and cover ledger arithmetic and permission helpers rather than full application workflows.

## Deployment

1. Configure the database and a strong session secret, then run schema setup or pending migrations.
2. Set `NODE_ENV=production`, run `npm run build`, and start with `npm start`.
3. Place an HTTPS reverse proxy in front of the loopback server. Set `TRUST_PROXY=1` for one trusted proxy; production session cookies require HTTPS.
4. Back up MySQL and profile uploads under `.local/uploads`. Keep secrets and local data outside version control.

`GET /health` checks the database and returns HTTP 200 with `{"status":"ok"}` or HTTP 503 with `{"status":"unavailable"}`. Sessions expire after seven consecutive days without an app request.

The installed app caches its offline fallback and selected shell assets. Academic pages and records require a network connection; class, lecturer, and credit data are not cached.

### Existing installations

Existing database names and users remain valid when explicitly configured with `DB_NAME` and `DB_USER`; Tempo’s defaults do not rename existing databases. The preview now seeds `tempo_demo` independently of previous demo databases. The new cookie and browser storage names require signing in again and reset saved theme/sidebar preferences.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Preview cannot find or initialise MySQL | Set `MYSQLD_PATH` to the MySQL 8+ server executable |
| Preview database port occupied | Stop the conflicting instance or set a dedicated `PREVIEW_DB_PORT` |
| Database access denied | Check `.env`, account grants, and whether MySQL is running |
| Missing styles or stale browser behaviour | Run `npm run build` and reload |
| Production login does not persist | Check HTTPS and trusted proxy configuration |
| Demo timetable empty | Enter days and times on seeded classes |
| Migration checksum mismatch | Restore the applied migration and add a new SQL migration |
