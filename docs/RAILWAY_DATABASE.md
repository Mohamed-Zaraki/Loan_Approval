# Railway MySQL: provision, import and verify

This page covers Task 5.5: creating the MySQL service on Railway, connecting the
API to it, loading the schema and demo data, and creating a manager login.

Everything below is done from the repository root with the backend virtual
environment (`backend\.venv`). The import script was tested against a fresh
MySQL 8.0 database locally; the Railway-specific clicks require your Railway
account.

## 1. Create the MySQL service

1. Open the Railway project that hosts the LoanFlow service.
2. **New** -> **Database** -> **MySQL**.
3. Railway creates a service named `MySQL` with `MYSQLHOST`, `MYSQLPORT`,
   `MYSQLUSER`, `MYSQLPASSWORD` and `MYSQLDATABASE` variables. The database name
   is usually `railway`; `MYSQLDATABASE` is the source of truth.

## 2. Point the API at the database

On the **LoanFlow application service** (not the MySQL service), add these
variables using Railway's reference syntax so the values stay in sync:

| Variable | Value |
|---|---|
| `DB_HOST` | `${{MySQL.MYSQLHOST}}` |
| `DB_PORT` | `${{MySQL.MYSQLPORT}}` |
| `DB_USER` | `${{MySQL.MYSQLUSER}}` |
| `DB_PASSWORD` | `${{MySQL.MYSQLPASSWORD}}` |
| `DB_NAME` | `${{MySQL.MYSQLDATABASE}}` |

The API accepts Railway's `MYSQL*` names directly too, so mapping is optional -
but explicit `DB_*` variables make the deployment easier to read. Also keep
`AUTH_SECRET_KEY` (32+ characters), `COOKIE_SECURE=true` and
`COOKIE_SAMESITE=lax`; see [CONFIGURATION.md](CONFIGURATION.md).

## 3. Import the schema and data

Railway's internal hostname only resolves inside the project, so run the import
from your machine through a temporary TCP proxy.

1. Open the **MySQL** service -> **Settings** -> **Networking** -> **TCP Proxy**
   and generate one. Note the host and port.
2. Export the connection settings (PowerShell):

```powershell
$env:MYSQLHOST     = "<host from the TCP proxy>"
$env:MYSQLPORT     = "<port from the TCP proxy>"
$env:MYSQLUSER     = "root"
$env:MYSQLDATABASE = "railway"
$env:MYSQLPASSWORD = "<password from the Railway dashboard>"
$env:MANAGER_PASSWORD = "<manager password, 12+ characters>"
```

3. Run the importer:

```powershell
backend\.venv\Scripts\python.exe scripts\import_database.py `
  --database railway `
  --manager-email manager@example.com `
  --manager-name "Sarah Connor"
```

Result: schema, 30 applicants, 30 applications, 30 decisions and a manager login
with an Argon2id hash. No password is written to the database or printed.

4. Delete or disable the TCP proxy when you are done. The deployed service keeps
   using Railway's private network.

### Why not `mysql < sql/schema.sql`?

`sql/schema.sql` and `sql/seed.sql` start with `CREATE DATABASE loan_approval_db`
and `USE loan_approval_db`. On Railway the database is called `railway`, so a
plain import either fails or silently creates a second, unused database. It also
cannot create a login, because manager passwords must be hashed with Argon2.

The importer handles both problems: it strips `CREATE DATABASE` / `USE`
statements and writes only into `--database`, and it hashes the manager password
with the same library the API uses (`pwdlib`).

## 4. Verify

```powershell
backend\.venv\Scripts\python.exe scripts\import_database.py --database railway --verify-only
```

Expected output:

```
Verifying `railway`
  bank_managers           2 rows
  applicants             30 rows
  loan_applications      30 rows
  loan_decisions         30 rows
  date of birth check  present
  managers without a password 1
```

On a database created before the date-of-birth change, the check row reads
`age check 18-120` instead; the script accepts both schemas.

One manager without a password is normal when you loaded the seed data without
`--manager-email`: the seeded rows (`Sarah Connor`, `Alexandre Martin`) exist so
applications can reference a reviewer, but only the account you created can log
in. Run the importer again with `--manager-email` and `--manager-name "Alexandre
Martin"` to give the second seeded row a login.

Then check the deployed service:

- `GET https://<service>/api/health` must return `{"status":"ok","database":"..."}`.
- Open the app, go to `/manager`, and log in with the account you created.

## 5. Rebuilding a database

The schema starts with `DROP TABLE` statements, so importing into a database
that already has tables is refused unless you ask for it:

```powershell
backend\.venv\Scripts\python.exe scripts\import_database.py --database railway --force
```

`--force` deletes all applications, decisions, applicants and managers in that
database and re-creates them from `sql/schema.sql` (plus `sql/seed.sql` unless
`--no-seed` is passed). Re-create the manager login afterwards.

Useful flags:

| Flag | Effect |
|---|---|
| `--database` | Target database name. Defaults to `DB_NAME` / `MYSQLDATABASE`. |
| `--no-seed` | Schema only, no demo applicants or decisions. |
| `--with-migrations` | Also run `sql/migrate_*.sql` (only for databases created before those fixes). |
| `--force` | Allow dropping the tables of a non-empty database. |
| `--verify-only` | Print counts and integrity checks, change nothing. |
| `--manager-email` / `--manager-name` | Create a login, or attach credentials to a seeded manager row. |
| `--manager-password` | Avoid it: use the `MANAGER_PASSWORD` variable or the prompt. |
| `--quiet` | Hide per-file progress. |

Exit codes: `0` success, `1` failure (connection, SQL, verification), `2`
refused because the database is not empty.

## 6. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `Access denied` while importing | Wrong `MYSQLUSER` / `MYSQLPASSWORD`, or the TCP proxy was removed. Copy the values again from the MySQL service variables. |
| `Unknown database 'railway'` | Pass `--database` with the value of `MYSQLDATABASE`, or create the database in the dashboard. |
| Connection timeout | Using the internal `*.railway.internal` host from your laptop. Use the TCP proxy host and port. |
| `Cannot create database ... (1044)` | The user cannot create databases; create it in the dashboard first, then re-run. |
| Health check returns 503 | The deployed service cannot reach MySQL. Confirm the `DB_*` variables resolve to the MySQL service (not empty) and redeploy. |
| Login says "Incorrect email or password" | The manager row has no hash, or you changed the password. Run the importer with `--manager-email` and a new password. |
