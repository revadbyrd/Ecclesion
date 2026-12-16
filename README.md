# Ecclesion

## Database: PostgreSQL

Ecclesion uses PostgreSQL. Connection details come from environment variables, never from committed files.

1. Copy `.env.example` to `.env` and replace every `CHANGE_ME` and placeholder host, database and user.
2. For local development, start a database with `docker compose up -d`.
3. Point the app at the database using whichever form its stack reads:
   - `DATABASE_URL` (Node, Python, most hosts)
   - `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `PGSSLMODE` (standard PostgreSQL client variables)
   - `ConnectionStrings__Ecclesion` (ASP.NET Core with the Npgsql provider)

For a hosted server, set `PGSSLMODE=require` (and `sslmode=require` / `SSL Mode=Require` in the other two forms).
