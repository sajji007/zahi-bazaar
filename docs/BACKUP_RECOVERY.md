# Backup and Recovery

## 3-2-1 plan
1. **Copy 1:** the live Supabase database (plus Supabase's own daily backups / point-in-time recovery on paid plans).
2. **Copy 2:** encrypted `pg_dump` made by `scripts/backup.sh` on the backup host.
3. **Copy 3:** the same file copied off-site (`OFFSITE_DIR`, e.g. a mounted R2 bucket or another provider) and checksum-verified.

Media: R2 buckets (public images, private documents). Plan: weekly copy of the private bucket to a second bucket in another
account/provider (needs owner credentials; not configured yet). Code: GitHub private repo (after approval).

## Backup script
```
DATABASE_URL=... BACKUP_DIR=/srv/zb-backups BACKUP_KEY_FILE=/root/.zb-backup-key OFFSITE_DIR=/mnt/offsite \
  KIND=database_daily RETENTION_DAYS=30 scripts/backup.sh
```
- Custom-format `pg_dump` → AES-256 (OpenSSL, PBKDF2 200k iterations) → SHA-256 file → off-site copy re-verified.
- Every run is written to `backup_records` (status, size, checksum, location, retention, error) and shown in Admin → Backups.
- Suggested schedule: daily 03:00 PKT, weekly full on Sunday, monthly restore test.

## Restore test (run monthly and after any schema change)
```
DATABASE_URL=... ADMIN_URL=postgres://.../postgres BACKUP_FILE=... BACKUP_KEY_FILE=... scripts/restore-test.sh
```
Decrypts, checks SHA-256, restores into a brand-new scratch database, checks table count, ledger balance and migrations, records the
result, then drops the scratch database. **It never touches the live database.**

Newest results: BACKUP_AND_RECOVERY_REPORT.md.

## Results from the development sandbox (2026-12-14)
| Test | Result |
|---|---|
| Daily backup of seeded DB | Succeeded: encrypted, checksum recorded, off-site copy verified |
| Restore test | PASSED: 98 tables, ledger balanced, 8 migrations |
| Tampered backup | Correctly refused (checksum mismatch), recorded as failed |
| Wrong key | Correctly failed at restore, recorded as failed |

## Real restore (disaster) — owner-approved only
1. Put the storefront in maintenance mode (Feature Manager → `maintenance_mode`).
2. Pick the newest backup that passed a restore test; verify its checksum.
3. Restore into a **new** Supabase project/database; run the restore checks.
4. Point Hyperdrive at the new database; turn maintenance mode off; reconcile orders placed after the backup time from logs,
   courier and seller records.
Target: RPO 24 hours with daily dumps (lower with Supabase PITR), RTO a few hours.

## The backup made before every deploy

It lies in a **draft release** on GitHub ("Encrypted live backup …", only the owner sees drafts): the data (`.dump.enc`) and its locked password (`.key`).
Only the owner's private key file `zahi-bazaar-backup-key.pem` opens it. That file is not on GitHub; without it these backups are useless.

```
openssl pkeyutl -decrypt -inkey zahi-bazaar-backup-key.pem -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -in X.dump.enc.key -out pass
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass file:pass -in X.dump.enc | pg_restore --no-owner --no-privileges -d NEW_DATABASE_URL
```
