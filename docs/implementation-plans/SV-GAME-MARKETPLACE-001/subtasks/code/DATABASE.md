# Database inventory and remaining work

> **Historical reference.** The [HTML production record](../../PROGRESS.md#html-marketplace-production) supersedes the setup and revision details below. Requests and cleanup use separate, uncached connections. Do not replay the original rollout or grant game table access to the general application login.

[One progress tracker](../README.md#progress) · [Worker files](COMPLETE.md) · [Cloudflare](CLOUDFLARE.md)

**Do not run the initial migrations again.** The 17 December catalog review found the private tables, row security, diagnostic functions, exposure calculation, object breakdown, disabled maintenance principal and its private policies. The following installation files are historical references. Presence does not establish byte-for-byte identity or operational acceptance.

| Order | Installation reference | Result and boundary |
| --- | --- | --- |
| 1 | [03 foundation](03/03-review-only.sql) | Creates eight private tables, constraints, indexes, transition guards and denial rules. No client access. |
| 2 | [04 diagnostics](04/04-review-only.sql) | Creates the owner-only inspection functions for the exact foundation. Run [04 definition inventory](04/04-supabase-update.sql) before using them. |
| 3 | [05 reserve calculation](05/05-reserve-policy.sql) | Adds an owner-only, fail-closed arithmetic function for before/after exposure. Does not link unapproved budgets to writes. |
| 4 | [07 object accounting](07/07-object-exposure.sql) | Adds an owner-only breakdown of current bytes, pending growth and retained deletion bytes. Do not add this total to an existing Worker total that already includes games. |
| 5 | [09 restricted role](09/09-maintenance-role.sql) | Creates a disabled role with no password or membership. Requires role creation authority. If the managed database restricts role administration, the authorized database administrator must handle this migration. |
| 6 | [09 private permissions](09/09-private-permissions.sql) | Adds only the private table column grants and row policies for the disabled role. Requires the exact existing transition guards and reviewed scope. No changes to shared profiles or login. |

## Remaining integration

The [03A policies and profile guard](03/03-request-and-profile.sql) are installed. Maintenance has the ID lock permissions and cannot sign in. The request role still lacks the [03B table grants](03/03-request-grants.sql). Confirm backend-only credential custody before granting them. The existing private triggers cover identity and maintenance transitions. The shared usage, breakdown and enforcement path still needs marketplace integration.

| Required input | Integration point | While unresolved |
| --- | --- | --- |
| Shared owners approve the usage and breakdown definitions, private write policy and lock order | Worker transaction owner lock and private functions, including every peer definition pin | Keep the request switch closed. The existing trigger covers public relations only. |
| Approved byte ceiling and worst-case reserve per operation | 05 calculation and the Worker transaction helper | Keep ordinary growth disabled. Never use a client-provided budget. |
| Terminal history, replay-fence lifetime and account removal rules | Owner inventory and existing account removal service | Retain obligations. No automatic deletion. |
| Approved runtime access, profile locking and independent maintenance isolation | Worker identity and transition guards, reviewed database grants and restricted connection | Leave the role disabled. No profile UPDATE grant or privileged fallback is supplied here. |

A live activation migration must be coordinated with these owners. Neither the arithmetic helper nor the diagnostic functions authorize account writes. See [row security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [the Worker operations guide](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/stage-1/docs/offline-game-marketplace-operations.md).

Use the existing [read-only role inventory](09/09-supabase-update.sql) and [shared-definition inventory](04/04-supabase-update.sql) for future changes. Resolve drift with an additive change reviewed against the live database. Never replay the foundation, recreate an existing role or run the entire directory.
