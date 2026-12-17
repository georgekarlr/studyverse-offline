# 14 · Separate Owned Games from installed copies

**Implemented · No action needed.**

Owned Games already separates account ownership from installation on this device. Installing and resetting an existing copy require separate actions.

You can skip this folder. No Offline or backend edits, SQL, secret changes or deployment are required for this task.

Tasks 10–21 already have their source changes. If you have not finished the backend work, return to [the action list](../README.md).

**Next** — [22 · prepare desktop icons](../22/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../14-owned-games.md) · [Original SQL reference](14-supabase-update.sql) · [Configuration notes](14-cloudflare.md)

### Offline sources

- [src/marketplace/domain.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/domain.ts)
- [src/marketplace/localStore.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/localStore.ts)
- [src/components/ide/MarketplaceLibraryPanel.tsx](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/components/ide/MarketplaceLibraryPanel.tsx)
- [src/marketplace/management.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/management.ts)

[Application notes](14-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/reads.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/reads.ts)
- [src/offline-game-marketplace/transfer-access.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/transfer-access.ts)

[Backend notes](14-backend-repo.md)

</details>
