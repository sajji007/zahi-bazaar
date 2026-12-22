# Backup and Recovery Report

Date: 2026-12-22. Tried on the development machine with a copy of demo data. How to do it: BACKUP_RECOVERY.md.

| Test | Result |
|---|---|
| Encrypted backup with a second copy, checksum compared | Succeeded (440 KB) |
| Restore into a new empty database | **PASSED**: 110 tables, ledger balanced, 16 migrations |
| Restore with a wrong key | Refused, as it should be |
| Restore of a damaged file | Refused (checksum) |
| Windows app's backup, with all photos, restored and people can sign in | Passed (backup.test, 5 tests) |

**What is not proven:** a backup of the live database, a real second location, and the daily backup on the owner's own PC. Those need the owner's accounts.

**3-2-1:** copy 1 is the live database, copy 2 the owner's PC through the Windows app, copy 3 still needs a place (a USB drive kept elsewhere, or a cloud folder).
The daily copy runs only while the Windows app is open. How long copies are kept is set in the Settings Center.

**Before going live:** take a backup first; that file is also the way back.
