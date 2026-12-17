# 24 · Record what actually went live

> **Historical instructions.** See the [HTML production record](../../../PROGRESS.md#html-marketplace-production) before using this reference. Do not repeat the original database grants, connection setup or release commands on production.

**No action until a marketplace release was attempted.** If the app was already live before this change, use the deployment that actually contains the marketplace changes. A generic production status or a local commit alone cannot tell you that.

1. Open **Cloudflare → Workers & Pages → studyverse-hyperdrive-worker → Deployments**. Copy the deployed version and its matching source revision. In Settings, note the presence of the maintenance binding and the effective cron expressions.
2. In **Workers & Pages → studyverse-offline → Deployments**, copy the production deployment reference for the matching Offline source revision. Include the signed build and delivery channel for each shipped desktop OS.
3. In your **Offline IDE**, open [the plan history](../../../PROGRESS.md). Append this block once per actual delivery, replacing the blanks with observed outcomes. Use `pending` or `deferred` for anything still open.

```md
### Marketplace delivery — YYYY-MM-DD HH:mm Asia/Manila

- Database migrations and shared approval references —
- Worker source revision and deployment version —
- Dedicated binding present and effective schedules —
- Accounting / maintenance / admission / server binary —
- Pages deployment / UI / client binary —
- Desktop OS / signed build / channel / owner —
- Provider recovery owner and procedure reference —
- Result, deferred targets, remaining blockers and owners —
```

4. In [the single tracker](../../README.md#progress), link the history entry beside the completed work. Move only completed items to the implemented list and update the existing count once. Keep any missing targets or unresolved incident open with the owner.

Do not include passwords, URLs containing credentials, private configuration IDs, provider keys or account identifiers. No SQL, service configuration, runtime code changes or repeat deployment are needed for this record.

**Done when** the recorded versions and feature settings explain what production users can access and what remains unavailable.

**Return to [the progress tracker](../../README.md#progress).** · [All folders](../README.md)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../24-release-record.md) · [Original SQL reference](24-supabase-update.sql) · [Configuration notes](24-cloudflare.md)

### Offline sources

- [src/marketplace/releasePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/releasePolicy.ts)

[Application notes](24-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/release-policy.ts)

[Backend notes](24-backend-repo.md)

</details>
