# LoadLedger

Class creation, lecturer management, semester management and lecturer loading, with a credit ledger that
checks every lecturer against the required credits each semester and carries any shortfall or surplus
forward indefinitely.

Same stack and structure as Q-Reward System: Node 22 (ESM), Express 5, EJS views, MySQL through `mysql2`
with raw parameterised SQL, MySQL-backed sessions, Helmet CSP, Zod validation, Tailwind CSS v4 compiled by
`scripts/build.mjs`, an esbuild browser bundle, Manrope and animated Lucide icons.

## Quick start (isolated demo)

```powershell
npm install
npm run preview
```

`preview` starts a private MySQL (`.local/mysql`, port 3341, needs `mysqld` on the PATH or `MYSQLD_PATH`),
applies the schema, seeds the August 2025 loading workbook, builds assets and serves
http://127.0.0.1:3020.

| Account | Role |
| --- | --- |
| `super@loadledger.test` | Super Admin (hidden) |
| `management@loadledger.test` | Management |
| `admin.stl@loadledger.test` | Admin — School of Transportation and Logistics + School of Business |
| `admin.sit@loadledger.test` | Admin — School of Information Technology |
| `amru@loadledger.test` | Lecturer (Dr Amru) |

All demo accounts use the password `LoadLedger-Demo-2026!`.

## Running against your own MySQL

1. Copy `.env.example` to `.env` and fill in the database settings and a long `SESSION_SECRET`.
2. `npm run db:schema` creates the tables (safe to re-run). Later changes go in `database/migrations` and run with `npm run db:migrate`.
3. Set `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12+ characters) in `.env`, run
   `npm run db:super-admin`, then remove `ADMIN_PASSWORD`. This is the only way to create a Super Admin: the
   app never offers the role. Running it with an existing email promotes that account instead.
4. `npm run dev` (watch mode) or `npm run build && npm start`.
5. `npm test` runs the ledger and permission tests.

## Roles

| | Super Admin | Management | Admin | Lecturer |
| --- | --- | --- | --- | --- |
| Visible in account lists | No | Yes | Yes | Yes |
| Created from | Command line only | Super Admin | Super Admin, Management | Anyone above, for lecturers in scope |
| Schools, rooms, semesters, load policy | Yes | Yes | No | No |
| Lecturers, subjects, classes, loading | All schools | All schools | Assigned schools only | Read own |
| Opening balances, closing semesters | Yes | Yes | No | No |
| Permanent deletion | Yes (dependency review + typed `DELETE`) | No | No | No |

Admins can be assigned to several schools. A lecturer belongs to one school; a subject can be offered to
many schools, and an admin can manage a class when any of its subject's schools is theirs.

## The credit ledger

For each lecturer and each semester, oldest first:

- **Required** = the lecturer's personal override, otherwise the semester's required credits (part-time
  staff use the part-time figure). Semesters copy these from *Settings → Load policy* when they are created,
  so changing the setting later only affects new (or, if you tick the option, open) semesters.
- **Opening balance** = the previous semester's closing balance (the very first uses the lecturer's opening balance).
- **Target** = required − opening balance (never below zero). A debt raises it, a surplus lowers it.
- **Closing balance** = opening + loaded credits + adjustments − required. Negative is debt, positive is
  surplus, within the tolerance is balanced. It becomes the next semester's opening balance, so it compounds
  forever.

Cancelled classes never count. Pair-taught classes give each lecturer the credits recorded on their own
loading. Closing a semester freezes every lecturer's figures (close the oldest open semester first); reopening
removes the freeze and requires later semesters to be reopened first. Credit adjustments cover supervision,
release time and other corrections.

Classes reject room double-booking (online MS Teams rooms excepted) and lecturer timetable clashes.

## Demo data

`database/seed/aug2025.json` was converted from *1. LECTURER LOADING_AUGUST 2025 - V2.xlsx*: 7 schools,
47 lecturers, 150 subjects and 198 classes, including pair teaching (UBA1014 Groups A and B) and part-time
lecturers. Credit hours come from the workbook; where a row left them blank the last digit of the course
code is used. Rooms come from the August 2025 timetable PDF. Class days and times were **not** imported, because
the PDF layout cannot be read reliably; set them on each class to fill the timetable.

The app name is set by `APP_NAME` in `.env`.
