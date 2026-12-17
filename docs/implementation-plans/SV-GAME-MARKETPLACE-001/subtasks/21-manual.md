# 21 · Update only changed manual instructions

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 20](20-accessible-layout.md) · [Next · 22](22-native-readiness.md)

**Parent phase** P14 &nbsp; · &nbsp; **Depends on** [01](01-scope-and-ownership.md)–[20](20-accessible-layout.md)

**Targets** Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/21/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/21/21-offline-repo.md) · [Backend](code/21/21-backend-repo.md) · [Supabase · no SQL](code/21/21-supabase-update.sql) · [Cloudflare](code/21/21-cloudflare.md)

## What changes

The manual still directs users to an Online download for a Standard game. The finished marketplace uses authenticated ownership and explicit installation.

## Implementation reference

1. **Offline** — Once construction is complete, open [`src/components/views/ManualView.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/views/ManualView.tsx). Compare Navigation and section 5, “Study Standard & Game Module IDE”, with the final category labels. Replace obsolete Online acquisition guidance while retaining working ordinary Import Runnable App instructions.

2. Describe editable project preparation, the creator’s required Live Test confirmation, required metadata, submission, My Publications, listing edits, replacement and deletion. Explain that creator source stays local and that public visibility does not add a store to Offline.

3. Distinguish Fetch Games from Install, Owned Games from Installed Modules and local Uninstall from cloud Delete Publication. Explain save reset only after successful update, ownership after uninstall, and reinstall limits after deletion.

4. Amend sections 6, 8, 9 and 11 only where the final implementation changes progress, backup boundaries, offline access or error recovery. Include quota, pause, reconnect, cancel and restart guidance where relevant. Preserve unchanged instructions. Use user-visible control labels only.

5. **Worker, Supabase and Cloudflare** — No changes. Keep internal paths and operational procedures out of the application. Leave the Online manual untouched.

## Current outcome

Manual sections 5 and 8 preserve local import help. Marketplace instructions follow feature availability.

[Return to the shared tracker](README.md#progress).
