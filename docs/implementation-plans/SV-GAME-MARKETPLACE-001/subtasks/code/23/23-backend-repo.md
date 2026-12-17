# 23 · Backend Worker

[Guide](../../23-release-order.md) · [Current status](../../README.md#progress) · [Local export](../COMPLETE.md)

Accounting, request admission, binary format and maintenance remain independently controlled. The Offline UI is enabled for local use. Keep Worker admission and binary formats closed until their respective access, quota, recovery and delivery requirements are met.

## Committed Worker · stage-1

- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/release-policy.ts)
- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/index.ts)
- [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/routes.ts)
- [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/accounting.ts)
- [src/account-storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-storage.ts)
- [src/account-storage-inventory.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-storage-inventory.ts)

Copy the complete source only when restoring the corresponding revision. These edits are already present. Do not apply the original proposed patch again.
