# Playing the 3D WASM editions

These seven games install separately alongside the originals. Choose a WASM edition to use WebAssembly for movement, collision checks and drawing detail. The games keep their original controls, study rules and graphics menus. Performance depends on the device, camera view and chosen graphics settings.

## Import and play

1. Open the **Standard Study** or **Study Session** game IDE and start a new project. Keep your existing game if you want both editions.
2. Choose **Import from GitHub**, enter `https://github.com/georgekarlr/studyverse-games` and choose `main`.
3. Select one complete game folder from the table. Keep the source, metadata and offline assets together.
4. Save it as a separate module. Choose its **WASM** title when configuring a compatible study session.
5. On the final configuration step, choose your graphics settings. For a lighter workload, try 30 FPS with dynamic resolution enabled and anti-aliasing off.

| Game | Study mode and item type | Complete folder |
| --- | --- | --- |
| Car Parking 3D WASM | Standard, multiple choice | [Parking](../standard-study-games/car-parking-3d-wasm) |
| Cargo Crane 3D WASM | Standard, matching | [Cargo](../standard-study-games/cargo-crane-3d-wasm) |
| Maze Quest 3D WASM | Standard, multiple choice | [Maze](../standard-study-games/maze-3d-wasm) |
| Crystal Arena 3D WASM | Standard, multiple select | [Crystal Arena](../standard-study-games/crystal-arena-3d-wasm) |
| Crystal Arena 3D — Session WASM | Session, seven study item types | [Session Crystal Arena](../study-session-games/crystal-arena-3d-wasm) |
| Boss Arena 3D WASM | Session, continuous encounters with immediate checking | [Boss Arena](../study-session-games/boss-arena-3d-wasm) |
| Crystal Boss Arena 3D WASM | Session, Completion or Mastery with Check After Answering | [Crystal Boss Arena](../study-session-games/crystal-boss-arena-3d-wasm) |

## Choosing a camera in Boss Arena 3D WASM

**Crystal follow** is the default. It looks down from higher up and follows part of your movement, keeping more of the arena in view. The guardian’s Blink and Dash do not move or zoom this camera. Reduced motion turns off the gradual follow.

Open **Camera → View** and select **Classic · Follow player** for the original centered view. To follow both characters, select **Frame player and guardian**. **Reset camera** restores Crystal follow. Camera choices last for the current session.

The gold rings are fixed floor markings. The floor stays clear of distance fog even when you zoom out. Shadows under the hero and guardian follow the platform’s shadow setting. If an older copy shows flickering rings or moving bands behind the guardian, pull the complete updated **Boss Arena 3D WASM** folder, including its assets, and save the module again.

## Starting Crystal Boss Arena

Wait for **The Crown Warden** and select **Enter arena** to start the duel. StudyVerse can show **Running** while the arena is still loading. Frame statistics begin during play.

Move with the stick, WASD or arrow keys. When the blue target ring appears, tap the Warden, choose **Strike**, or press F or Space. Tap again near the end of a strike to queue the next one. A quick five-strike combo ends with **Radiance**. The five gold diamonds track hits toward your next question, even if you pause between strikes.

- **Three fireball towers** take turns firing from the north, west and east. The timer names the next tower, even when it’s off screen. After the first shot, a tower fires every second. When its crystal lights up, keep moving. Each orange fireball aims at your position when it launches.
- **Crown Warden** raises his arms and marks the volley with floating arrows. Move between the arrows or use Guard (Q), Dash (Shift) or Blink (E). At half health, he fires five shots instead of three. The blue ring marks your strike range and deals no damage.
- **Study goal** keeps the Warden at a minimum of 1 HP until StudyVerse clears the goal. Correct answers restore vitality and boost attack power. Press H or select Pause to open the guide.

To update an older installation, import the whole Crystal Boss Arena folder and save it again. Each 3D object has its own model. Animated objects also need their matching motion data. Both are included for offline play.

If **Arena unavailable** appears, read the message and choose **Exit**. For missing assets, pull the complete Crystal Boss Arena folder again and save the module. For a WebGL 2 or WebAssembly message, use a browser that supports both. **Runtime Diagnostics** also records startup errors.

## Offline use and compatibility

Use an updated StudyVerse player with packaged WebAssembly support. Each project includes both a standard WebAssembly build and a SIMD build. StudyVerse automatically chooses SIMD when supported so one instruction can process two coordinates or two camera boundaries together. If that version cannot load, the game uses standard WebAssembly. No setting or extra download is needed. All seven games support WebGL 2. The Crystal games can also choose WebGPU automatically. Maze retains its software drawing fallback. If the player cannot load the WASM module, import the complete folder again or choose the original edition.

WebAssembly checks which objects are in view. Parking, Cargo and Maze also use it to estimate projected size. Both Crystal Arena editions process groups of objects to choose mesh detail, and Boss Arena checks scenery bounds and moving actors. JavaScript handles the controls, study rules and StudyVerse integration.

## Graphics and recovery

- **Crystal Arena, Standard and Session** try WebGPU on eligible devices. If the device is unavailable, startup takes longer than five seconds or graphics are interrupted, the game attempts WebGL 2. Wait for the recovery message before resuming. Labels and study controls stay in place. A low performance profile starts directly in WebGL 2.
- **Boss Arena** keeps its existing WebGL 2 graphics, shields and camera. The automatic profile can lower the count of floating decorative particles. Guardian actions and warning indicators still run on the encounter clock.
- **Car Parking, Cargo Crane and Maze Quest** use the device profile in Auto. Lower profiles favor simpler objects and can disable surface texture detail. A manually selected in-game quality level keeps its own detail settings.

For graphics troubleshooting, use **Live Test → Performance** to check the active renderer, graphics memory estimate and timing. GPU timing is available only where supported. The Crystal Arena triangle estimate includes all instances submitted for GPU filtering. Large assets use verified ranges when the player supports them. Imported copies need to be saved again and published copies need a rebuilt release.

## Lighting and shadows

Start with automatic graphics. If you notice moving bands on the floor, try **Shadows → Off** in the StudyVerse graphics controls. This removes the dark patches beneath characters and vehicles. Answer markings, tower warnings and attack indicators stay visible.

- **Crystal Arena and Crystal Boss Arena** use matte floors and soften distant tile lines. **Low** reduces shadow resolution and can update shadows less often. **Medium** and **High** use finer shadows that update every frame.
- **Boss Arena** keeps shadows close to the player and guardian. Turning off material detail keeps the arena floor pattern.
- **Car Parking, Cargo Crane and Maze Quest** adjust the darkness of contact shadows. Parking markers keep their painted colors. Yard joints and maze tile borders soften in the distance.

The [Phase 9 rendering notes](wasm-3d-phase-9.md) describe how the settings work in each edition.

## Offline scenery and graphics

Import the entire updated game folder. Maze Quest now needs its base and detailed model libraries and its material pack before play begins. The same assets work with randomized routes and changing answer gates. If a package is incomplete, import it again from the current branch. The software drawing fallback remains available when WebGL is unavailable.

- **Maze Quest** uses prebuilt floors, walls, gates, explorer parts and a directional hazard. The explorer’s steps and gate pulse follow stored motion curves. Reduced motion keeps them still.
- **Car Parking and Cargo Crane** reuse street and dock pieces. Bay counts and cargo positions still follow your study item.
- **Both Crystal Arenas** reuse prepared decoration layouts sized to each arena. **Boss Arena** loads prepared scenery bounds for its camera checks.

In Maze Quest, Car Parking and Cargo Crane, the renderer keeps base meshes on the GPU while the game is open. Larger objects can switch to detailed models as they come into view. Choose **Low** in the game’s graphics settings to release detailed models and use the base library. StudyVerse graphics controls still adjust the frame limit and resolution.

## Movement and collisions

| Edition | What WebAssembly calculates |
| --- | --- |
| Car Parking | Motion, edge turns and collisions for all five traffic cars together |
| Cargo Crane | Acceleration, yard limits and sliding along barriers |
| Maze Quest | Arrow flight and hits along the path between frames |
| Both Crystal Arenas | Separation from neighboring golems, using their latest positions |
| Boss Arena and Crystal Boss Arena | Player acceleration, arena limits and projectile movement and hits |

To use these updates with an earlier WASM installation, import the full updated WASM folder and save the new version. Keep the original edition available if you want to compare them. For a fair comparison, use the same device, study set, camera view and graphics settings.

## Rebuilding the editions

Maintainers can run `node tools/wasm-3d/build.mjs` from the repository root to compile both builds for each game, rebuild the scenery libraries and distribute the shared loader and renderer. Run this after changing the source models or environment layout so the stored bounds stay in sync. Each game loads one build at a time. Each module has a fixed 64 KiB memory and no imports. Keep the build tools outside the game folders. Existing installations and marketplace releases remain separate.

For rendering-only updates, run `node tools/wasm-3d/sync-rendering.mjs`. Edit shared modules in the build tools and use the Crystal Boss Arena source for shared shaders, texture encoding and GPU timing. The sync step copies those modules into each applicable game. The [Phase 8 plan](wasm-3d-phase-8.md) describes the renderer boundaries.
