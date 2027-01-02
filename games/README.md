# StudyVerse game catalog

[StudyVerse Offline](https://github.com/georgekarlr/studyverse-offline) contains the platform and all nine PlayCanvas projects on `main`. The [catalog](docs/playcanvas-arenas.md) lists the folders, study modes and controls.

- [Standard Study](standard-study-games) contains Car Parking, Cargo Crane, Maze Quest and Crystal Arena.
- [Study Session](study-session-games) contains Boss Arena, [Breakwater Gauntlet](docs/breakwater-gauntlet.md), Breakwater Rush, Crystal Arena and Crystal Boss Arena.

## Import a game

All nine games use StudyVerse SDK 11.0.0 and the platform’s PlayCanvas 2.25.0 package. In **Games**, choose the matching category, start a new project and import one complete game folder from this repository on **main**. Check the parent category when selecting Crystal Arena. Run **Live Test**, save the module and install it. Existing offline copies keep their own code and saves.

Each game initializes a native `AppBase` with `AppOptions`, registers it with StudyVerse and uses the PlayCanvas frame loop. The games import only the systems and handlers their scenes need. See the [platform guide](../docs/offline-game-decoders.md).

## Playing on a phone

All nine games prepare the opening scene before the gameplay clock starts. Keep **Game Mode** and **Prepare shaders before play** enabled to let PlayCanvas prepare common effects, hazards and character materials during loading. Raising graphics quality after a compact launch can require additional model data.

On a touchscreen, tap a short answer or blank to use the game keyboard. **Next** moves to the next blank. **Done** closes the keyboard and leaves your answer ready to submit. **Phone keyboard** opens your usual keyboard for other languages or dictation. **Game keyboard** switches back. Physical keyboards still work. The player supplies these controls to installed study games. Re-export a standalone copy to include them outside StudyVerse.

Start with **Automatic**. StudyVerse targets 30 FPS on devices identified as low power. Automatic accounts for CPU time spent preparing the scene even when the performance overlay is closed. All nine games limit the 3D image to one rendering pixel per CSS pixel and a maximum of 518,400 pixels in the low profile. Study text and controls stay at screen resolution. If the game still stutters, use **Performance** or **Battery Saver** and turn off anti-aliasing. Set 3D resolution in the StudyVerse graphics menu. You can override the frame limit under **Advanced**. Import each updated game as a complete folder so its models, textures and scripts match.

On a phone, the last frame stays on screen during a resize until the next draw. Changing **3D resolution** while paused refreshes the picture without advancing play. If graphics are interrupted, wait for the scene to reappear. The game pauses until PlayCanvas draws a restored frame. Changes to size or resolution made while the game is hidden or graphics are unavailable take effect together on the next visible draw. Both Breakwater games keep the current course through repeated interruptions. If an interruption happens in a guide or question, close it when you are ready to play.

On low-power phones, the games prepare lighting for fixed scenery at startup. Characters, vehicles and machinery keep live lighting. Car Parking, Cargo Crane and Maze reuse the stationary view while moving objects continue to update. In the arenas, nearby combat and warning animations keep their timing even when distant movement shares poses.

The four arena games and Breakwater Gauntlet load native GLB characters. Keep all model variants together when importing so PlayCanvas can share their animation clips. Existing imported games keep their own code. Import each updated folder as a new project to use these changes.

## Run the checks

From the repository root with Node.js 26, run

```sh
npm install --ignore-scripts
npm --prefix games ci --ignore-scripts
npm run test:games
```

The [catalog check](../tests/games/catalog.test.ts) builds the platform PlayCanvas package and compiles the native starter and every game. It loads each scene with its packaged assets on the PlayCanvas null graphics device, submits frames and checks host pause, resume and cleanup. It also checks repeated graphics interruptions and resizing during paused play. This device does not draw pixels.

The catalog suite checks gameplay, portable copies and packaged assets. Passing these checks still leaves device testing in Live Test. Use `npm --prefix games test` to run the catalog suite alone.

## Shared game code

Each project must remain self-contained. The [sync script](tools/sync-game-display.mjs) lists the maintained source first in each group. After an intentional change to a shared adapter, run `node games/tools/sync-game-display.mjs` from the repository root. Use `--check` to compare copies without writing them.

The older design records and WebAssembly tools document retired editions. The [PlayCanvas catalog](docs/playcanvas-arenas.md) is the current inventory.
