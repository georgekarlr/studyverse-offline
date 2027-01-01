# StudyVerse game catalog

[StudyVerse Offline](https://github.com/georgekarlr/studyverse-offline) contains the platform and all eight PlayCanvas projects on `main`. The [catalog](docs/playcanvas-arenas.md) lists the folders, study modes and controls.

- [Standard Study](standard-study-games) contains Car Parking, Cargo Crane, Maze Quest and Crystal Arena.
- [Study Session](study-session-games) contains Boss Arena, Breakwater Rush, Crystal Arena and Crystal Boss Arena.

## Migration status

All eight projects are awaiting migration to StudyVerse SDK 11.0.0. The platform and the games use PlayCanvas 2.25.0. The current compiler rejects the old application constructor in all eight projects and SDK namespace imports in seven. Keep existing installations and saves until the replacement project passes compilation and Live Test.

SDK 11 uses named package imports, `AppBase` and `AppOptions`. Call `registerPlayCanvasApp(app)` after initialization for managed graphics, loading and gameplay. See the [platform guide](../docs/offline-game-decoders.md).

## Run the checks

From the repository root with Node.js 26, run

```sh
npm install --ignore-scripts
npm --prefix games ci --ignore-scripts
npm run test:games
```

The compiler check builds the platform PlayCanvas package and compiles a native starter. It checks every project against the compiler and reports the exact outstanding migration errors. Unexpected errors fail the check. Once a project compiles with SDK 11, remove its entry from the [pending list](../tests/games/catalog.test.ts) to guard against regressions.

The catalog suite checks gameplay, portable copies and packaged assets. Passing these checks still leaves device testing in Live Test. Use `npm --prefix games test` to run the catalog suite alone.

## Shared game code

Each project must remain self-contained. The [sync script](tools/sync-game-display.mjs) lists the maintained source first in each group. After an intentional change to a shared adapter, run `node games/tools/sync-game-display.mjs` from the repository root. Use `--check` to compare copies without writing them.

The older design records and WebAssembly tools document retired editions. The [PlayCanvas catalog](docs/playcanvas-arenas.md) is the current inventory.
