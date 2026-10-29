# Shared SQLite data snapshot

`database.shared.sqlite` contains project and workspace data for development. The
version committed to Git is a consistent SQLite backup of the local database.

Before committing the snapshot, local password hashes are replaced with a
disabled marker; sessions, login transactions, and chat records are removed;
and reset, verification, and invitation tokens are cleared. The local database
used by the running PMO server is not modified. Accounts restored from the Git
snapshot need fresh credentials before local password sign-in will work.

Keep environment secrets and live authentication data out of future commits.
