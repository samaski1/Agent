# Private PMO data transfer

`backend/database.shared.pmo-backup` is an encrypted snapshot of the local SQLite database at the time of the commit. It uses the application's AES-256-GCM backup format. The live `backend/database.shared.sqlite` and credential files are not part of this commit.

The decryption key is `backend/.backup.key` on the source computer. Transfer that key separately through a secure channel. Do not commit it or the real `.env` files. If the key is lost, the archive cannot be restored.

After placing the key at `backend/.backup.key` on the destination computer, restore to a new file:

```powershell
cd backend
node scripts/sqlite-backup.js restore database.shared.pmo-backup restored.sqlite
```

Set up the destination's `backend/.env` and `frontend/.env` from their tracked `.env.example` files with credentials appropriate to that machine. Review the restored data before making it a live database; it includes user and session records.
