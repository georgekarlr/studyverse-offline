# 02 · Align client and Worker contracts

**Implemented · No action needed.**

Offline and the backend already agree on account IDs, publication IDs, revisions, file sizes, runtime formats and SHA-256 checksums. Older records without a format are read as HTML.

You can skip this folder. No Offline or backend edits, SQL, secret changes or deployment are required for this task.

**Next** — [03 · check the existing database access](../03/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../02-contracts.md) · [Original SQL reference](02-supabase-update.sql) · [Configuration notes](02-cloudflare.md)

### Offline sources

- [src/marketplace/domain.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/domain.ts)
- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)
- [src/marketplace/runtimeLimits.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/runtimeLimits.ts)

[Application notes](02-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/contracts.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/contracts.ts)
- [src/offline-game-marketplace/metadata.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/metadata.ts)
- [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/routes.ts)
- [src/offline-game-marketplace/reads.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/reads.ts)
- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/release-policy.ts)

[Backend notes](02-backend-repo.md)

</details>
