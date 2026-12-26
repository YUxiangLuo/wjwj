# PostgreSQL migrations

Run `bun run db:migrate` from the repository root with `DATABASE_URL` set. A fresh database needs the **entire** [journal](meta/_journal.json), not just `0000`.

| Migration | Change and upgrade considerations |
| --- | --- |
| [0000](0000_amusing_rage.sql) | Empty-database baseline with `citext`; replaces the pre-baseline history. |
| [0001](0001_friendly_mother_askani.sql) | Removes student and teacher account status. Previously disabled accounts become active; review them before upgrading. |
| [0002](0002_even_talos.sql) | Adds variable dictionaries and revisions, sampling generations, saved analyses and references. |
| [0003](0003_superb_obadiah_stane.sql) | Adds five-stage, multi-wave fieldwork, adjustment plans and wave numbers. Does not reconstruct historical fieldwork; check old drafts and submissions. |

The [migrator](../../src/db/migrate.ts) accepts an existing application database when its ordered migration timestamps match a nonempty prefix of the journal and no legacy `public.submission` remains. This checks history, not the live schema. Back up the database and `storage/` together and rehearse pending migrations on an isolated copy. If history is incompatible, preserve the original and plan a transfer to a new database. **Never reset to upgrade.**

For schema changes, edit [schema.ts](../../src/db/schema.ts), run `bun run db:generate`, then review and commit the SQL, snapshot and journal together. Do not rewrite applied migrations. `bun run db:check` validates local snapshots, not a deployed database. Test both fresh installation and incremental migration; see [DATABASE.md](../../DATABASE.md) for isolation, restore, destructive operations and collation repair.
