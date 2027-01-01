# Breakwater Rush 3D

Cross eight obstacles in a row to unlock a study question. Answer it and choose **Next run** to race a different route.

![Two drones and a locked target on Piston Pier, the second of eight obstacles](breakwater-rush-3d.png)

## Install

1. While connected, open **Games → Study Session Games**. Create a separate local project and select **Import from GitHub**.
2. Enter [georgekarlr/studyverse-offline](https://github.com/georgekarlr/studyverse-offline). Choose `main` and open `games/study-session-games/`. For an existing copy, use **Pull from GitHub**, check the source and model changes together and save the module.
3. Import the entire [Breakwater Rush 3D folder](../study-session-games/breakwater-rush-3d-playcanvas), including its assets. Allow StudyVerse to prepare PlayCanvas and the local models.
4. Run **Live Test** with two or more items to see the route change. Save and install the game. For offline use, verify that it opens after disconnecting.
5. When configuring study, select **Breakwater Rush 3D**, **Completion** or **Mastery**, and **Check After Answering**.

## Run first, then answer

1. The countdown starts automatically once the course is ready. Move when the countdown ends.
2. Cross all eight obstacles without stopping at a menu. The counter identifies the current obstacle. The yellow bar tracks your progress to the single checkered gate. If you fall, you automatically return to the start of your current obstacle with a short countdown.
3. Finish the course to open one question. Select **Submit answer** and read StudyVerse’s feedback. For flashcards, use **Reveal** and then **Reviewed**. For matching, choose a different partner for each row. Use the up and down arrows to order items. Open the StudyVerse menu for referenced images.
4. Choose **Next run** to start another eight-obstacle course. Each run draws eight different obstacles from a pool of twenty. The next run always starts with a different obstacle and includes at least one obstacle from outside the last eight. This also applies to later Mastery attempts. Falls and retries keep your lineup. The hazard clock cycles from 1.25× up to 1.45× in steps of 0.05×. Your running speed stays constant.
5. Select **Finish & Review** when StudyVerse confirms that you are eligible. A completed final answer needs no extra run.

## Dodge the drones

The first obstacle is a warm-up. On obstacles 2 through 8, two drones take turns firing foam balls. Each checkpoint starts you with **three hearts**.

- Watch for **Target locked** and a red ring. The aim stays fixed for 1.3 seconds, even at the highest hazard speed. The white ring shrinks as the shot approaches.
- Move clear of the ring, slow down to let the shot land ahead, or jump when **Dodge now!** appears. On a moving platform, watch where the deck will carry you.
- Each drone hit costs one heart. A third hit restarts only that obstacle with three fresh hearts and the same lineup. Other hazards can knock you back without costing hearts. Falling into the water still restarts the obstacle immediately.

## Cross the harbor

Move with **WASD**, the **arrow keys** or the on-screen stick. Hold forward and press **Space** or tap **Jump** at a white stripe. Aim for the mint diamonds. Release and press again for the next jump.

On any platform, release movement as you land to stop near an edge. Hold forward to keep running. Wind and obstacle hits can still push you off.

| Section | How to clear it |
| --- | --- |
| Lantern Steps | Jump across three staggered pontoons and leap once more to reach the dock. |
| Signal Boom | Watch the striped arm sweep across the deck. Jump as it approaches. |
| Crosscurrent | Release movement to ride the ferry as it changes direction. Line up with the next deck and take a running jump from the white stripe. The ferry stops carrying you as soon as you jump. |
| Wind Locks | Watch the flags and text cues. Wait for calm air or steer against the gust. The second vent blows the other way. |
| Beacon Leap | Run straight over the mint spring pad. It launches you automatically. Land, then jump the sliding striped hurdle. If it knocks you back, wait for your footing and try the jump again. |
| Bell Swing | Watch the two hanging buoys. Run past each one on the side it just swung away from. |
| Barrel Run | Take a running jump at each white stripe to clear the rolling drums. |
| Floodgates | Stay on the deck. Run under each gate as it lifts high enough to clear your helmet. |
| Switchback | Follow the white arrows right, then left, then back to the center. Running straight takes you off the bridge. |
| Surge Rafts | These rafts slide forward and backward. Ride each one and take a running jump from the white stripe as the gap narrows. |
| Punch Pier | Wait for each padded arm to pull back, or run around the tip. |
| Buoy Hop | Take a running jump from each white stripe to land on the next round float. |
| Slalom Dock | Pass the first wall on the right and the second on the left. Follow the mint arrows. |
| Whitecap | Jump as the crest of the oncoming wave approaches. |
| Belt Wharf | Steer against the moving belts or jump over them. Their arrows show the direction of travel. |
| Piston Pier | Wait for a row of pistons to sink or jump at the white stripe when the tops are low. |
| Turntables | Correct for the spin of each circular deck. Take a running jump from the white stripe. |
| Drop Deck | Keep running. Each board starts sinking about 1.5 seconds after you step on it. |
| Sliding Doors | Track the gap in each wall and steer through it. |
| Spring Chain | Run over both mint pads to launch automatically across two gaps. |

A hit from a buoy, drum or gate knocks you back along the deck. Recover your footing and try the crossing again.

Clear all eight without getting hit, falling or retrying to earn a gold pennant. Your course awards have no effect on grades. They last for the current game only. If StudyVerse restores a session, you return to the dock with the answers it retained.

## Controls and recovery

Press **P** or select **Pause**. Choose **Resume** to continue in place or **Retry checkpoint** to restart the current obstacle. Open **Controls** to swap the stick and jump button with **Left-handed**, reduce motion or enable sound cues. Adjust 3D resolution and frame rate in the StudyVerse graphics menu. With **Reduce motion** on, boats and water stay still and the camera stays steady on landing. The obstacles keep their timing. Use the StudyVerse menu for session controls and graphics presets. A local pause stops the runner. StudyVerse owns any study timer.

If graphics are interrupted, wait for the course to reload and choose **Resume**. If graphics remain unavailable, check graphics acceleration and the imported assets, then select **Reload course**. The question stays locked until you finish the course.

## For maintainers

The installable folder contains prebuilt local GLBs. The courier has seven animation clips. Stride speed follows movement speed. Turning and landing animations leave the jump window and steering response unchanged. Each section has its own mesh set. Both harbor versions use embedded color maps and baked lighting. The light version uses smaller water and sky textures, fewer shoreline details and a single water layer. The renderer prepares the eight selected obstacle models before each run. When the route changes, it keeps shared sections and releases the rest before loading replacements. All decks use one local timber texture. It rehearses effects before play and hides completed sections behind the camera. There are 125,970 possible sets of eight and 5,079,110,400 ordered courses. The fixed 60 Hz movement step is independent of the display rate. The StudyVerse SDK controls adaptive resolution and frame scheduling. The simulation stops on study screens.

- From the repository root, run `node --test games/tests/breakwater-rush.test.mjs` with Node 26 to check model metadata, eight-obstacle routes, drone dodges, damage, moving decks, retries and the study bridge.
- To edit the original art, use [the offline builder](../tools/build-breakwater.py) with Python 3, NumPy and Pillow. Run `python games/tools/build-breakwater.py` from the repository root. Review the generated catalog, timber texture and GLBs together, rerun tests and validate the import in StudyVerse.
- After a run, open **Controls** to inspect the renderer, average FPS, frame interval percentiles, worst interval and frames over 50 ms. The rolling report holds up to 8,192 frame intervals and 256 immediate jumps. Jump timing ends at the PlayCanvas post-render event for the first drawn frame after the jump. It excludes jumps buffered until a later tick and cannot measure when the pixels become visible.
- Before release, repeat a 60-second route three times per device and backend. Include a cold launch, first jump, splash, at least 30 immediate jumps and a 15-minute sustained run. Compare the first and last three minutes. Check 20 course changes, retries and mount/dispose cycles for resource growth. Test offline launch, graphics loss, recovery, one installed result and a Live Test without history. Keep device results separate from simulation replay results.
