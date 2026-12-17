# 23 · Release the marketplace on the existing production connections

> **Historical instructions.** See the [HTML production record](../../../PROGRESS.md#html-marketplace-production) before using this reference. Do not repeat the original database grants, connection setup or release commands on production.

**This is the release step.** Skip any stage already delivered. Your current app can be live while the marketplace stays closed. Do not enable a switch to work around missing permissions or a blocked cleanup job.

Before you start, the shared database changes must be in place, provider recovery accepted, the approved 07 edits ready and the dedicated 09 connection provisioned. Include [22](../22/README.md) for any desktop target being released. If a requirement is still open, keep online requests closed.

## How to use each command

1. Run **one command at a time** in the **Offline terminal**. For backend changes paste the backend directory from [07](../07/README.md). When prompted, enter the final word of the command exactly. This writes local code only.
2. Open **Source Control** in the repository named in the step. Review the changes, stage only the intended files and commit locally. A previously edited release-policy file must be saved and committed before the next edit. Avoid an automatic “Commit and Push” while assembling the release.
3. For each approved delivery, use your existing production connection. If a push deploys the app, push that reviewed revision once. If you normally deploy the Worker manually, its existing command is `npm run deploy` in the **backend terminal**. It changes production. Use only one delivery method.
4. Wait for the deployed version to appear in the corresponding Cloudflare **Deployments** page. Save its ID for [24](../24/README.md). Stop if a deployment failed or the live version does not match the approved revision.

## A. Backend · accounting and recovery first

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/local-ide.mjs worker-recovery
```

Include the reviewed backend edits from 07 and 09, the recovery note from 08 and `src/offline-game-marketplace/release-policy.ts`. This stage enables accounting and maintenance and **closes new requests**. Skip it if they are already active and requests are open. Deliver the backend revision. In Cloudflare check that the dedicated binding and both schedules are present and existing operational records show no isolation or cleanup blocker.

## B. Backend · open authenticated requests

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/local-ide.mjs worker-open
```

Deliver this backend policy change after recovery is available. The Worker still checks identity, membership, ownership and storage limits.

## C. Binary packages · only if included

For HTML-only delivery, skip both commands and record binary support as deferred. Otherwise deliver the backend binary switch first.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/local-ide.mjs worker-binary
```

After that version is live, prepare the matching Offline switch.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/local-ide.mjs client-binary
```

Commit the local change to `src/marketplace/releasePolicy.ts` in **Offline**. Keep it for the same client delivery as D.

## D. Offline · confirm marketplace access

The client UI is enabled in source. Skip the command below unless restoring access after a pause. While the Worker is unavailable, creators can prepare and test games locally. New submissions check availability before recording an upload request. After Worker activation, verify authenticated fetches against the deployed client.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/local-ide.mjs client-open
```

Review `src/marketplace/releasePolicy.ts` in **Offline**. Deliver the client through the existing Pages production connection. Keep the current API URL and `dist` output. Deliver approved desktop packages through their signing and distribution channels. The app reuses the existing marketplace screens.

## Pause if needed

Only if a released feature must be paused, prepare and deliver the backend pause first.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/local-ide.mjs worker-pause
```

Then prepare and deliver the Offline pause.

```sh
node docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/local-ide.mjs client-pause
```

These pauses preserve accounting, recovery and data already saved. Record partial delivery or a pause in 24. Never use a database reset to hide the marketplace.

**Next** — [24 · record the actual delivery](../24/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../23-release-order.md) · [Original SQL reference](23-supabase-update.sql) · [Configuration notes](23-cloudflare.md)

### Offline sources

- [src/marketplace/releasePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/releasePolicy.ts)

[Application notes](23-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/release-policy.ts)
- [src/index.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/index.ts)
- [src/offline-game-marketplace/routes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/routes.ts)
- [src/offline-game-marketplace/accounting.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/accounting.ts)
- [src/account-storage.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-storage.ts)
- [src/account-storage-inventory.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/account-storage-inventory.ts)

[Backend notes](23-backend-repo.md)

</details>
