# SQLite backup and PostgreSQL migration

The backend currently uses the SQLite file named by `LOCAL_DB_PATH` when `USE_LOCAL_DB=true`. SQLite may also keep recent committed data in a `-wal` file. Copying the main `.sqlite` file alone is therefore not a safe live backup.

## Automatic backup

At startup the backend makes an encrypted, consistent SQLite snapshot at `backend/backups/latest.pmo-backup`. While the app runs, it checks for committed database changes every two seconds and refreshes that file. Successful API writes trigger an earlier check. This includes table and data changes made by other SQLite connections. A daily encrypted copy is kept for 14 days locally. The backup contains all SQLite tables and BLOB data, including stored expense receipts.

`backend/schema/sqlite-schema.json` records the current schema and changes only when the schema changes. Commit migration source files and this manifest whenever the schema changes. `pmo_schema_migrations` records applied migration versions in the database. Future schema changes should be added as numbered migrations in `backend/migrations/` and registered in `backend/scripts/migrate.js`. The manifest is a review artifact; it does not replace migrations or contain row data.

The encrypted archives and `backend/.backup.key` are ignored by Git. The key is generated on first backup. **Save a separate copy of the key in a secure place outside this PC.** A backup cannot be restored without its original key. Never place the key next to the off-PC archive. Git does not automatically commit or push database changes. The tracked `.sqlite` file can lag recent writes while WAL is active; use the encrypted snapshot for restore or migration.

Set `PMO_BACKUP_OFFSITE_DIR` to an absolute path on a separate drive, network share, or cloud-synced directory to copy the encrypted latest and daily archives there. Until that setting points to an off-PC location, backups remain on this PC. The app logs offsite copy failures and retries on later checks. It does not validate cloud sync or remote retention; verify the remote copy separately.

From `backend/`:

```powershell
npm run db:backup
npm run db:backup:verify
npm run db:backup:status
node scripts/sqlite-backup.js restore backups/latest.pmo-backup C:/PMO/restored.sqlite
```

The restore command refuses to overwrite an existing file or restore directly over the live database. Stop the app and take another verified backup before intentionally replacing the live SQLite file.

## Move to PostgreSQL

1. Prepare an empty PostgreSQL database using this app's schema migrations and a private `DATABASE_URL`. Keep the current SQLite app running until cutover.
2. Run `npm run db:backup:verify`, then `npm run db:import:plan`. This checks that the selected encrypted archive can be restored and reports table, row, and receipt counts.
3. Set `DATABASE_URL` to the target and run `npm run db:import:check`. This is read-only. It checks target schema, missing columns, required fields, UUID/JSON values, foreign-key order, and that application tables are empty. Fix reported issues before import.
4. During a maintenance window, stop writes to SQLite and run `npm run db:backup` again. Repeat the plan and target check against the final archive.
5. From `backend/`, run `node scripts/sqlite-to-postgres.js apply --confirm-target=THE_TARGET_DATABASE_NAME`. The import uses one PostgreSQL transaction, locks and rechecks target tables, preserves source IDs and receipt BLOBs, verifies row counts, and rolls back on failure. The migration ledger in PostgreSQL is left intact.
6. Verify login, projects, tasks, approvals, reports, and receipts in PostgreSQL before changing the app's `USE_LOCAL_DB` setting to `false`. Retain the final SQLite archive and its key for rollback.

The importer has not been run against a live PostgreSQL target in this workspace. A successful target check and a trial import into an empty test database are required before production cutover. Never import while users can write to the SQLite source.
