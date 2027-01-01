# Boss Arena 3D graphics

## Playing on a phone

Start with **Automatic** in the StudyVerse graphics menu. StudyVerse controls the 3D resolution and frame limit. On a low-power phone, Automatic targets 30 FPS. If the game stutters, turn off anti-aliasing and try Battery Saver. Anti-aliasing uses extra render targets on supported devices. Turning it off releases them.

| Profile | Maximum 3D pixels | Maximum device pixel ratio | Character detail |
| --- | ---: | ---: | --- |
| Low power | 518,400 | 1 | Low |
| Other profiles | 1,200,000 | 1.6 | Based on projected size |

The interface, answer text, controls and icons stay at screen resolution. The arena keeps its scenery visible at both detail levels. Smaller characters use fewer triangles. Hero and guardian shields share one translucent shell and one patterned mask. Cyan marks the hero’s shield and violet marks the guardian’s.

## Settings and performance

Open **Menu** to pause the encounter and freeze the last arena frame. Edit the display, difficulty or controller preferences, then select **Resume** to apply them together. The StudyVerse session timer may continue during a local pause.

**Menu → Display** shows recent frame rates and the time spent preparing the scene and updating gameplay. Expand **Frame stability by action** to check spikes during skills, movement or summons. A lower frame limit reduces the number of displayed frames. The combat simulation still uses fixed 60 Hz steps, with interpolation between positions. Blinks snap to the destination.

## Offline loading and recovery

Import the complete Boss Arena folder from the current catalog. The game needs the base mesh library, interface artwork, shield model and mask, eight geometry packages and every linked animation page. Mixing files from different releases can prevent the encounter from starting. If graphics recovery fails, reopen the encounter and check that the complete game is installed.

## Maintaining the assets

Each of the six character types uses a mesh for its current costume and a native PlayCanvas skin. Gameplay samples the authored poses and blends action layers. The GPU applies the matrices to the vertices. A small color texture carries changes to glow and paint. Each variant has either low or normal detail. The environment contains the visible scenery groups and their placements.

Run `node games/tools/generate-boss-arena-assets.mjs --check` from the repository root to verify the rigid library, costume meshes, animation descriptors, effects, shields and interface artwork. The packed part lists, environment and animation pages are authored inputs. Keep a copy when editing them. Running the tool without `--check` rebuilds the derived assets from those inputs. Run `npm run test:games` to verify asset integrity, graphics settings, gameplay and scene loading.
