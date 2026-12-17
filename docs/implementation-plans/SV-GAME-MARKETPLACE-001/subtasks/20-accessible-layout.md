# 20 · Finish keyboard, narrow-screen and progress states

> Implementation reference. The changes are in source. [See current status](README.md#progress) before using these instructions.

[Progress and step guide](README.md) · [Previous · 19](19-workspace-lifecycle.md) · [Next · 21](21-manual.md)

**Parent phase** P13 &nbsp; · &nbsp; **Depends on** [12](12-ide-submission.md), [13](13-my-publications.md), [14](14-owned-games.md), [19](19-workspace-lifecycle.md)

**Targets** Offline  
[Offline `main`](https://github.com/georgekarlr/studyverse-offline/tree/main) is the application and documentation branch. Backend reference only · [Worker `stage-1`](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1). No backend edit in this step.

## Code and settings

[Full source files and exact commands](code/20/README.md) · [SQL sequence](code/DATABASE.md) · [Cloudflare values](code/CLOUDFLARE.md)

[Offline](code/20/20-offline-repo.md) · [Backend](code/20/20-backend-repo.md) · [Supabase · no SQL](code/20/20-supabase-update.sql) · [Cloudflare](code/20/20-cloudflare.md)

## What changes

Current controls can repeat without game context. A pause button can appear too late or persist during a different operation. Reuse the existing theme and dialog system.

## Implementation reference

1. **Offline** — In [`src/components/ide/GameModuleLibrary.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/GameModuleLibrary.tsx) keep Installed Modules, Owned Games and My Publications reachable by keyboard. Preserve the existing pressed-button group, label the controlled region, expose the active choice and retain visible focus. Keep the existing IDE entry and category navigation.

2. In [`MarketplaceLibraryPanel.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/MarketplaceLibraryPanel.tsx) and [`PendingPublicationPanel.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/PendingPublicationPanel.tsx) associate each article and repeated action with its game title. Allow titles and action rows to wrap. Keep the project picker and dialog footer reachable on narrow screens, including the 390-pixel desktop minimum. Use existing card and button tokens.

3. In [`PublicationDialog.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ide/PublicationDialog.tsx) share [`src/components/ui/TopLayerDialog.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ui/TopLayerDialog.tsx) and [`ConfirmDialog.tsx`](https://github.com/georgekarlr/studyverse-offline/blob/main/src/components/ui/ConfirmDialog.tsx) conventions for initial focus, Escape and focus return. Make destructive confirmations explicit. Keep scrolling within the active dialog and avoid competing focus traps.

4. In all three transfer surfaces render the operation type explicitly. Offer Pause from the start of an interruptible transfer, disable repeated pause requests and clear old progress on cancellation or discard. Label progress by action and game. Show indeterminate progress until acknowledged bytes are available.

5. Give loading, empty, offline, sign-in, restricted, quota, stale revision, incompatible format, retry and completion states distinct messages. Announce changes without reading every chunk. Hide filenames, storage keys and internal errors. **Worker, Supabase and Cloudflare** require no changes.

## Current outcome

Library controls, named cards, narrow dialogs and a shared progress component cover uploads, resumes and downloads. Finalizing remains separate from completion.

[Return to the shared tracker](README.md#progress).
