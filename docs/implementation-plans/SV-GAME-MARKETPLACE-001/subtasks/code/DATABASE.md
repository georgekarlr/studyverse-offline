# Supabase SQL Editor sequence

[Complete files](COMPLETE.md) · [Progress](../README.md#progress)

Run only the step authorized for the selected project. The client uses its existing account API. Local SQLite migrations belong to Offline. A SQL file marked **NO SQL** is intentionally comments only.

## Selection and order

1. Select the project whose URL matches the Worker's existing `SUPABASE_URL` and whose primary is used by the approved fresh database binding. Open **SQL Editor → New query**. Keep connection strings, IDs of people and secret values outside Git.
2. Open a linked SQL file, select **Raw**, and copy the entire file into one query. Read the first lines before choosing **Run**. A read-only file uses a transaction ending in `ROLLBACK`. A change script ends in `COMMIT` and persists its changes. If the editor leaves a failed transaction open, issue `ROLLBACK;` in that session before continuing.
3. Start with [01 context](01/01-supabase-update.sql), [02 column inventory](02/02-supabase-update.sql) and [03 prerequisites](03/03-supabase-update.sql). The foundation requires the existing private schema, profile table and listed roles. If any required role is missing or any marketplace table already exists, stop the initial installation. Obtain an additive delta for the observed schema.
4. Use the following sequence for an approved initial installation. Each script is a distinct action. Store the approved SQL version in the Worker's normal migration history. Never run the entire documentation directory as a batch.

| Order | Persistent SQL | Result and boundary |
| --- | --- | --- |
| 1 | [03 foundation](03/03-review-only.sql) | Creates eight private tables, constraints, indexes, transition guards and denial rules. No client access. |
| 2 | [04 diagnostics](04/04-review-only.sql) | Creates the owner-only inspection functions for the exact foundation. Run [04 definition inventory](04/04-supabase-update.sql) before using them. |
| 3 | [05 reserve calculation](05/05-reserve-policy.sql) | Adds an owner-only, fail-closed arithmetic function for before/after exposure. Does not link unapproved budgets to writes. |
| 4 | [07 object accounting](07/07-object-exposure.sql) | Adds an owner-only breakdown of current bytes, pending growth and retained deletion bytes. Do not add this total to an existing Worker total that already includes games. |
| 5 | [09 restricted role](09/09-maintenance-role.sql) | Creates a disabled role with no password or membership. Requires role creation authority. If the managed database restricts role administration, the authorized database administrator must handle this migration. |
| 6 | [09 private permissions](09/09-private-permissions.sql) | Adds only the private table column grants and row policies for the disabled role. Requires the exact existing transition guards and reviewed scope. No changes to shared profiles or login. |

The role scripts are a preparation path for an approved design. A deployment with a different role design needs its own migration. Each file uses one-time creation and stops on conflicts. Preserve all existing profiles, ownership, publications, runtime pointers and journals. Never drop a schema, grant browser access or weaken the shared quota trigger to recover from a conflict.

## Owner-scoped SQL

After the approved diagnostics exist, use [04 owner comparison](04/04-owner-comparison.sql) and [05 dependency inventory](05/05-supabase-update.sql). Replace `REPLACE_WITH_AUTHORIZED_OWNER_UUID` only in the owner's private SQL Editor session. Use an existing authorized account. The owner comparison intentionally stops when the shared predecessor functions differ.

## Decisions before exposure

| Required input | Integration point | While unresolved |
| --- | --- | --- |
| Shared owners approve the usage and breakdown definitions, private write policy and lock order | Worker transaction owner lock and private functions, including every peer definition pin | Keep the request switch closed. The existing trigger covers public relations only. |
| Approved byte ceiling and worst-case reserve per operation | 05 calculation and the Worker transaction helper | Keep ordinary growth disabled. Never use a client-provided budget. |
| Terminal history, replay-fence lifetime and account removal rules | Owner inventory and existing account removal service | Retain obligations. No automatic deletion. |
| Approved runtime access, profile locking and independent maintenance isolation | Worker identity and transition guards, reviewed database grants and restricted connection | Leave the role disabled. No profile UPDATE grant or privileged fallback is supplied here. |

A live activation migration must be coordinated with these owners. Neither the arithmetic helper nor the diagnostic functions authorize account writes. See [row security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [the Worker operations guide](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/docs/offline-game-marketplace-operations.md).
