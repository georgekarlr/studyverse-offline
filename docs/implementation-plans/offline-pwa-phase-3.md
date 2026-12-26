# StudyVerse Offline PWA phase 3 — Web game engines

## Goal and decisions

Support heavier web games in the existing PWA across operating systems. Reuse the sandbox, Game Mode and the existing Settings design. Keep the optional downloads out of initial app installation. Let the project choose one 3D engine and always plan a fallback for unsupported graphics devices.

## Before and after

| Cause | Previous experience | Phase 3 solution |
| --- | --- | --- |
| Source labels checked only two root imports | Projects could have no engine label or a generic Three.js label | Use the resolved dependency graph in the library, editor and preparation path |
| Package loading had a separate list of physics packages | Decoder-only projects could miss their WebAssembly requirement | Read the registered runtime requirements |
| The offline indicator checks the main application | First use of an optional package could fail after disconnecting | Offer per-package preparation and verified status in Settings |
| New graphics paths depend on hardware and game code | Changing platform settings alone cannot upgrade a game | Document fallback, explicit shader warm-up and rebuilding existing games |

## Architecture and logic

```mermaid
flowchart TD
  Source[Project imports] --> Graph[Dependency graph]
  Graph --> Labels[Library and editor]
  Graph --> Loader[Game preparation]
  Settings[Offline game packages] --> Worker[Active service worker]
  Loader --> Worker
  Worker --> Cache[Verified build cache]
  Cache --> Loader
  Loader --> Guest[Sandbox and Game Mode]
```

The worker accepts one optional package from the current build manifest per preparation request. It reuses verified bytes, shares concurrent writes and checks the stored digest before reporting readiness. Game launches still load on demand. The settings screen never executes game code. WebGPU and WebGL inside Three.js count as one engine. The decoder package handles standalone resources with scoped workers. Strict embedded model rules are unchanged.

## Steps and UI

1. Register pinned PlayCanvas, Three.js WebGPU and decoder packages and emit sandbox factories.
2. Bind supported rendering loops to Game Mode. Allow games to request shader warm-up during loading.
3. Resolve renderer labels, reject mixed 3D engines and derive WebAssembly needs from package metadata.
4. Use the existing Offline App & Device Installation card once the current build is ready. Show one row per optional package with Prepare, Preparing, Ready offline and reconnect states. Provide Check packages and a recoverable error message.
5. Update creator guidance and the manual. Keep core installation, repair and local saves independent of optional package selection.
6. Release from main through the direct production build. Check the active production revision. Device performance, disconnected launches and fallback behavior require separate runtime validation.
