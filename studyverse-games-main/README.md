# StudyVerse Games

The [PlayCanvas catalog](docs/playcanvas-arenas.md) lists four Standard Study games and four Study Session games. Crystal Arena has a separate project in each category.

In StudyVerse Offline, choose the category, select **Import from GitHub** and use the `main` branch. Import a complete game folder, including its assets. Previously installed games and saves stay on your device.

- [Standard Study Games](standard-study-games) includes Car Parking, Cargo Crane, Maze Quest and Crystal Arena.
- [Study Session Games](study-session-games) includes Boss Arena, Breakwater Rush, Crystal Arena and Crystal Boss Arena.

These projects require the updated StudyVerse Offline runtime with SDK 4.0.0 and PlayCanvas 2.25.0. Controls, menus and study questions use accessible HTML. After updating StudyVerse, check **Settings → Offline game packages** while connected and run Live Test before disconnecting.

## Development

Use Node.js 22. Run `npm ci --ignore-scripts` and then `npm test` from the repository root. The development dependency supplies the same version of PlayCanvas as StudyVerse Offline for tests. Import only the game folder into the editor. The tests cover the catalog, gameplay and packaged assets. Use Live Test in StudyVerse Offline to check rendering and device performance.

### Shared runtime code

All eight projects are self-contained. Edit the first source in each group in [the sync script](tools/sync-game-display.mjs), then run `node tools/sync-game-display.mjs`. The test suite checks that portable copies match. No build step is needed for import.

Each game starts one PlayCanvas application. The platform owns display timing, adaptive resolution and device recovery. Simulation can continue on engine ticks between capped presentations. A game requests a draw only when its scene needs one. The offline asset service loads GLBs. Baked pose pages, surface maps and PCM cue banks retain their game-specific data formats.

The [previous catalog](https://github.com/georgekarlr/studyverse-games/tree/ee2ccae319c214cd6a185bda3d8e0ebe62d10311) preserves the retired editions, their design notes and the original Boss Arena browser benchmark. Use that revision in a separate checkout for the legacy WebAssembly tools and the full Boss Arena model generator. They depend on sources from those editions. The PlayCanvas games already include their runtime assets.
