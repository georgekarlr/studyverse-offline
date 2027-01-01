# Crystal Boss Arena 3D – PlayCanvas

> This project is awaiting SDK 11 migration. Check the [catalog status](../README.md#migration-status) before using the import instructions below.

This edition runs the Crown Warden duel with PlayCanvas and JavaScript. The game uses the packaged models and animation clips and requires no WebAssembly module.

## Install after migration

1. In StudyVerse Offline, open **Games → Study Session Games** and create a new local game. Leave your existing project in place.
2. Choose **Import from GitHub**, enter [StudyVerse Offline](https://github.com/georgekarlr/studyverse-offline), and select **main**. Open `games/study-session-games/`.
3. Import the [complete PlayCanvas game folder](../study-session-games/crystal-boss-arena-3d-playcanvas). Save it as a separate game. While online, let StudyVerse prepare the PlayCanvas engine package and game assets for offline use.
4. Configure a continuous study session with **Completion** or **Mastery** and **Check After Answering**. Choose **Crystal Boss Arena 3D – PlayCanvas**. Look for **PLAYCANVAS** on the opening panel.

## Play the duel

Select **Enter arena**. Move with the joystick, WASD or arrow keys. When the blue target ring appears, tap the Warden, select **Strike**, or press **F** or **Space**. Five hits open a question. Correct answers restore vitality and increase attack power. Finish the study goal to defeat the Warden.

The north, west and east towers take turns firing. Move as the crystals light up. The Warden's arrows show the direction of the next volley. Use **Q** to guard, **Shift** to dash or **E** to blink. Press **H** to pause and open the guide. Choose **Practice** there to study without taking damage.

## Graphics and offline play

Use automatic graphics first. On slower devices try 30 FPS with **Shadows** and **Anti-aliasing** off. Attack markers stay visible. Anti-aliasing uses multisampling when supported. Turning it off frees the extra render targets. Lighting and floor details can look different from the WASM edition.

The game requests WebGPU on eligible devices and supports WebGL 2. If graphics are interrupted, the duel pauses during recovery. If the arena cannot start, check graphics acceleration and confirm the entire game and the PlayCanvas package are available locally.
