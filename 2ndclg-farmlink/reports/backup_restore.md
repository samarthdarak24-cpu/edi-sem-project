# PostgreSQL backup and restore drill

Date: 2026-11-29 (second drill, 2026-11-29 11:28 UTC, on the live Docker stack)

## Commands

```bash
./scripts/backup_restore.sh backup
./scripts/backup_restore.sh restore reports/backups/kisannexus-20261128T220819Z.dump
```

## Measured result

| Item | Result |
|---|---:|
| Backup file | `reports/backups/kisannexus-20261128T220819Z.dump` |
| Backup duration | 5 s |
| Restore duration into `kisannexus_restore_drill` | 10 s |
| Restored public tables | 17 |
| Restore verification | `SELECT count(*) FROM information_schema.tables WHERE table_schema='public'` |

## RPO / RTO statement

- Current routine is **manual**, so the demonstrated RPO is unbounded until a scheduled backup job is configured; if the documented daily schedule is adopted, the intended RPO is 24 h.
- The measured database restore time is 10 s. Full-service RTO (including container restart and health checks) was not measured in this drill.
- A 17-table restore count confirms the dump contains the current schema; row-level checksum comparison was not performed.
