# PlayCanvas games in StudyVerse Offline

The nine projects live under `games/` on [StudyVerse Offline main](https://github.com/georgekarlr/studyverse-offline/tree/main/games). They use StudyVerse SDK 11.0.0 and PlayCanvas 2.25.0. The [catalog checks](../README.md#run-the-checks) compile every project against the platform’s offline engine.

## Choose your game

| Game and import folder | StudyVerse category | Session setup |
| --- | --- | --- |
| [Car Parking 3D – PlayCanvas](../standard-study-games/car-parking-3d-playcanvas) | Standard Study Games | Multiple Choice with 2–24 options |
| [Cargo Crane 3D – PlayCanvas](../standard-study-games/cargo-crane-3d-playcanvas) | Standard Study Games | Matching |
| [Maze Quest 3D – PlayCanvas](../standard-study-games/maze-3d-playcanvas) | Standard Study Games | Multiple Choice with 2–30 options |
| [Boss Arena 3D – PlayCanvas](../study-session-games/boss-arena-3d-playcanvas) | Study Session Games | Completion or Mastery with Check After Answering |
| [Breakwater Gauntlet](../study-session-games/breakwater-gauntlet-3d-playcanvas) | Study Session Games | Completion or Mastery with Check After Answering |
| [Breakwater Rush 3D](../study-session-games/breakwater-rush-3d-playcanvas) | Study Session Games | Completion or Mastery with Check After Answering |
| [Crystal Arena 3D – PlayCanvas](../standard-study-games/crystal-arena-3d-playcanvas) | Standard Study Games | Multiple Select |
| [Crystal Arena 3D Session – PlayCanvas](../study-session-games/crystal-arena-3d-playcanvas) | Study Session Games | Completion or Mastery with Check After Answering |
| [Crystal Boss Arena 3D – PlayCanvas](../study-session-games/crystal-boss-arena-3d-playcanvas) | Study Session Games | Completion or Mastery with Check After Answering |

## Import a project

1. While connected, open **Games** in StudyVerse Offline and select the category in the table.
2. Create a new local project and choose **Import from GitHub**. Enter [StudyVerse Offline](https://github.com/georgekarlr/studyverse-offline), choose **main** and open `games/`.
3. Select the complete folder linked above. The two Crystal Arena folders share the same final name, so check the parent category. Save as a separate game and let StudyVerse prepare the PlayCanvas package and offline assets.
4. Run **Live Test** on your device, then save and install the game. Choose its title when configuring study. Start with automatic graphics.

## How to play

**Car Parking, Cargo Crane and Maze Quest** — See the [controls and answer submission guide](playcanvas-standard-games.md).

**Breakwater Gauntlet** — Clear eight obstacles, fight a boss down to 1 HP and answer one question to finish the round. See the [controls and boss guide](breakwater-gauntlet.md).

**Breakwater Rush 3D** — Clear eight obstacles to unlock a question. After feedback, choose **Next run** for a new course. See the [installation, course and controls guide](breakwater-rush-3d.md).

**Boss Arena** — Move with the stick, WASD or arrows. Use Attack, Space or F to strike. Watch the guardian's warnings, dodge its attacks and answer questions to progress. The camera menu offers Crystal follow, classic follow and other views. Use **Display → Frame stability by action** to inspect slow frames around skills, blink and summons.

**Crystal Arena, Standard** — Use the stick, WASD or arrows to approach a golem. Use Attack or R to land five hits and select its crystal. Open the selected crystals to review the answers and confirm submission. Use StudyVerse's own exit control if the in-game exit option is unavailable.

**Crystal Arena, Session** — Open the question, gather the matching crystals and follow the prompts for the active item type. Use the marked holders when shown. Interact with the central energy crystal to check your response or finish the session when eligible.

**Crystal Boss Arena** — See the [duel controls and study guide](crystal-boss-arena-playcanvas.md).

## Graphics and recovery

To update an existing installation, import the complete game folder as a separate project. Existing local copies keep their previous code. WebGPU cameras use reversed depth to keep distant surfaces distinct. WebGL 2 uses standard depth. The game selects the graphics path automatically. Automatic targets 30 FPS on low-power devices. Adjust resolution and the frame limit in the StudyVerse graphics menu. Both Crystal Arena editions and Boss Arena skip the extra character detail files on low-power launches. Higher profiles can use those models close up. Crystal Boss Arena uses one compact model for each duelist. All four games use native PlayCanvas animation and soft ground contacts. On low- and medium-tier phones, both Crystal Arena games group distant golems by walking pose in rounds with eight or more choices. Medium-tier phones retain the detailed model for closer characters. They use the same lit model and colors. Nearby golems, attack targets and golems reacting to hits keep individual animations. Attacks and warning cues keep their normal timing. In Study Session Crystal Arena, empty and filled holders each share one lit mesh. The game checks nearby holders for collisions and keeps each answer and label separate. In crowded Crystal Arena rounds, nearby targets get priority over distant labels. Move closer to see a hidden label. For a lighter GPU workload, turn shadows off. Anti-aliasing uses PlayCanvas multisampling where supported. Turn it off to release the extra render targets. Study text stays at screen resolution. PlayCanvas interprets the models’ painted colors as sRGB before shading, so dark colors retain their contrast.

On low-power and medium-tier phones, the arenas calculate the light on fixed scenery when the scene loads. Characters stay dynamically lit. In the Crystal arenas, selecting a shadow map restores live scenery lighting. Both Crystal Arena editions still simulate movement at 60 steps per second when the display target is 30 FPS. The games reuse draw data between frames and skip work for objects outside the camera view. Projectiles, damage, transfers and warning cues keep their gameplay timing.

Boss Arena selects the available character models at startup. Enabled shadow levels use soft ground contacts. Across all nine games, play pauses during a graphics interruption until the first restored frame is drawn. Boss Arena retains the last view behind static information and question panels. Resizing, camera previews and returning to play refresh the view. Boss Arena keeps trying after ten seconds. You can wait or choose **Exit session**. Crystal Boss Arena offers **Exit session** after ten seconds. Boss Arena shows engine render time on the CPU. Both Crystal Arena games show scene preparation time and recent frame intervals. GPU timing appears in Crystal Arena when the platform supplies it. The frame rate measures presented frames. A frame limit can reduce this number even when input and simulation run more often. On a graphics interruption, allow the game to recover. If the recovery message persists, reopen the game with graphics acceleration enabled.
