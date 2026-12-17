# 01 · Start with both projects open in your IDE

**Scope and ownership are complete. No action needed on the application.** The first unfinished item is [03 · database access](../03/README.md). Use these directions once if you need help finding the two terminals.

## Find your two projects

Keep the two production checkouts you have. No cloning, branch changes or source export is needed. A push can deploy to production. The local commands below do not push.

1. In the file explorer, right-click the **Offline** project root, `studyverse-offline`, and open an integrated terminal there. This is the folder with `src-tauri` and `docs`. Run the following from this terminal.

```sh
git rev-parse --show-toplevel
git status --short
node --version
```

2. If `git status --short` prints nothing and your local copy lacks the updated guides, update **Offline only** with `git pull --ff-only`. If you see work in progress, preserve it before updating. A failed fast-forward is a reason to stop and reconcile local work. Never reset it to follow this guide.
3. Open a second terminal on the **backend** project root, `studyverse-hyperdrive-worker`, where `wrangler.jsonc` lives. Run this one command and copy the folder path it prints. Keep it for 07, 09 and 23.

```sh
git rev-parse --show-toplevel
```

4. Return to **Offline**. Open `docs/implementation-plans/SV-GAME-MARKETPLACE-001/subtasks/code/03/README.md`. Start with its read-only query. Only SQL blocks go into **Supabase → SQL Editor**. Commands starting with `node` run in the Offline terminal using Node 20 or newer. They work with Bash or PowerShell and accept the backend path even if the folders are on different drives.

You can leave both projects open. Keep database passwords and provider credentials out of both repositories and the terminal commands.

**Next** — [03 · check the existing database access](../03/README.md) · [All folders](../README.md) · [Progress](../../README.md#progress)

<details>
<summary>Existing source and notes · reference only</summary>

[Guide](../../01-scope-and-ownership.md) · [Original SQL reference](01-supabase-update.sql) · [Configuration notes](01-cloudflare.md)

### Offline sources

- [src/marketplace/releasePolicy.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/releasePolicy.ts)
- [src/marketplace/runtimeLimits.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/runtimeLimits.ts)
- [src/marketplace/api.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/marketplace/api.ts)
- [src/persistence/migrations.ts](https://github.com/georgekarlr/studyverse-offline/blob/6cd44b8158bacf71e243537784d6dc409eee2fe0/src/persistence/migrations.ts)

[Application notes](01-offline-repo.md)

### Backend sources

- [src/offline-game-marketplace/release-policy.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/offline-game-marketplace/release-policy.ts)
- [src/db-routing.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/src/db-routing.ts)
- [AGENTS.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/AGENTS.md)
- [docs/offline-game-marketplace-operations.md](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/docs/offline-game-marketplace-operations.md)
- [wrangler.jsonc](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/c6655f69acc3bb9c129f33175188f71571644580/wrangler.jsonc)

[Backend notes](01-backend-repo.md)

</details>
