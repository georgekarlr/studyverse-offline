# 06 · Connect publication and ownership routes

**Implemented · No action needed.**

The backend already routes signed-in requests for publications, ownership and transfers. Missing database access is handled in 03. Do not add duplicate routes.

You can skip this folder. No Offline or backend edits, SQL, secret changes or deployment are required for this task.

If you are just starting, open [03 · database access](../03/README.md) first.

**Next** — [07 · prepare the backend code](../07/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../06-authenticated-api.md) · [Original SQL reference](06-supabase-update.sql) · [Configuration notes](06-cloudflare.md)

### Offline sources

- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)

[Application notes](06-offline-repo.md)

### Backend sources

- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/index.ts)
- [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/routes.ts)
- [src/db-routing.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/db-routing.ts)
- [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/publication-writes.ts)
- [src/offline-game-marketplace/reads.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/reads.ts)
- [src/offline-game-marketplace/transfer-access.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-access.ts)

[Backend notes](06-backend-repo.md)

</details>
