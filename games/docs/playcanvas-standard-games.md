# PlayCanvas driving, cargo and maze games

These three editions run in **Standard Study Games** in StudyVerse Offline. Each uses PlayCanvas, JavaScript and locally packaged assets.

| Import folder | Study item | How to submit |
| --- | --- | --- |
| [Car Parking 3D – PlayCanvas](../standard-study-games/car-parking-3d-playcanvas) | Multiple Choice with 2–24 options | Stop inside the numbered bay and select **Park**. |
| [Cargo Crane 3D – PlayCanvas](../standard-study-games/cargo-crane-3d-playcanvas) | Matching | Deliver every container to a separate bay, then select **Submit**. |
| [Maze Quest 3D – PlayCanvas](../standard-study-games/maze-3d-playcanvas) | Multiple Choice with 2–30 options | Reach a numbered gate and select **Enter gate**. |

## Install a separate copy

1. While connected, open **Games → Standard Study Games → Local** in StudyVerse Offline.
2. Start a new project and choose **Import from GitHub**. Select [StudyVerse Offline](https://github.com/georgekarlr/studyverse-offline) and the **main** branch. Open `games/standard-study-games/`.
3. Import the complete folder linked in the table. Save it as a new game so your existing project stays intact. Let StudyVerse prepare the offline assets and engine.
4. Configure a compatible study session and choose the full game title ending in **PlayCanvas**. Use the StudyVerse session menu to leave a game.

## Play

Use the touch controls, arrow keys or WASD to move. Press **I** to review the current question or manifest and **R** to reset your position.

- **Car Parking** — Match the option number to a bay. Tap a bay for assisted driving. Use **View** to switch between chase and overhead cameras. Brake with Space or B and confirm with P or Enter. A collision sends you back to the start.
- **Cargo Crane** — Check the manifest for container and bay numbers. Use M for the map and B to brake. Align the crane, then press Space to lift or lower. Avoid the forklift while carrying a load. Press Enter to submit all pairs.
- **Maze Quest** — Use Q&A to track a gate. Switch pages to see more than four choices. M opens the explored map. Dodge arrows in the corridors and press Enter at the gate you choose. Tracking an option leaves your answer open until you confirm.

## Graphics

Start with **Auto**. Open graphics settings in the question or manifest panel to select **Low** for simpler models. Low and low-power Auto skip loading the high-detail models until you choose a setting that uses them. Resume play to apply changes. The report shows the graphics backend, render dimensions, batches, triangles and CPU time spent preparing the scene. Use the StudyVerse graphics menu for frame limits, resolution and anti-aliasing.

In Cargo Crane and Maze Quest, the 3D view can stay still between visible changes. Movement, incoming traffic, arrows, and screen changes refresh it automatically. Timers and input continue while the view is still.

These editions need hardware-accelerated WebGL 2 or a compatible WebGPU device. In Maze Quest, holding a direction and moving arrows continue throughout a long Live Test. Opening the map or question pauses the arrows. If graphics cannot recover, reopen the game with acceleration enabled.
