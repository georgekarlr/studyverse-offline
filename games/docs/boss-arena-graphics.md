# Boss Arena 3D graphics

## Playing on a phone

Start with **Automatic** in the StudyVerse graphics menu. StudyVerse controls the 3D resolution and frame limit. On a low-power phone, Automatic targets 30 FPS. If the game stutters, turn off anti-aliasing and try Battery Saver. Anti-aliasing uses extra render targets on supported devices. Turning it off releases them.

| Profile | Maximum 3D pixels | Maximum device pixel ratio | Character detail |
| --- | ---: | ---: | --- |
| Low power | 518,400 | 1 | Low |
| Medium on a touch device | 518,400 | 1 | Based on projected size |
| Other profiles | 1,200,000 | 1.6 | Based on projected size |

Boss Arena chooses the available character models when you open it. To change which models load, select a different graphics profile and reopen the game. The 3D resolution can still adjust during play. The interface, answer text, controls and icons stay at screen resolution. The arena keeps its scenery visible at both detail levels. Smaller characters use fewer triangles. Hero and guardian shields share one translucent shell and one patterned mask. Cyan marks the hero’s shield and violet marks the guardian’s.

## Settings and performance

Open **Menu** to pause the encounter and freeze the last arena frame. Edit the display, difficulty or controller preferences, then select **Resume** to apply them together. The StudyVerse session timer may continue during a local pause.

**Menu → Display** shows recent frame rates and the time spent preparing the scene and updating gameplay. Expand **Frame stability by action** to check spikes during skills, movement or summons. A lower frame limit reduces the number of displayed frames. The combat simulation still uses fixed 60 Hz steps, with interpolation between positions. Blinks snap to the destination.

## Offline loading and recovery

Import the complete Boss Arena folder from the current catalog. The game needs the complete character models, spell effects, environment, shield and interface artwork. Mixing files from different releases can prevent the encounter from starting. During a graphics interruption the fight pauses. A recovery message and the HUD stay visible until PlayCanvas draws the arena again. If graphics recovery fails, reopen the encounter and check that the complete game is installed.

## Maintaining the assets

Each of the six character types uses one skinned body mesh for each visible costume. The low-detail models include the shared animation clips. Additional detail models use the same joint names and add curves only for extra joints. Keep the attack and shield attachment nodes in the hero and guardian rigs. The renderer uses PlayCanvas animation layers at the encounter clock time. Visibility and distance can reduce decorative motion while attacks and warnings keep their timing.

All enabled shadow settings draw soft ground contacts in a single batch. Off hides them. Directional and ambient lighting on the characters stay active at every setting. The scenery GLB contains prebuilt groups with normals and painted vertex colors. Repeated effects share the same meshes and upload only changed ranges of transforms and tints. The Display menu reports how many character models have loaded and their combined file size. GPU memory and working memory can differ from that number.

Run `node games/tools/generate-boss-arena-assets.mjs --check` from the repository root to verify the scenery, effect shapes, shields and interface artwork. The character GLBs are authored assets. The asset generator leaves them intact. Run `npm run test:games` to verify model import, animation playback, graphics settings, gameplay and scene loading.
