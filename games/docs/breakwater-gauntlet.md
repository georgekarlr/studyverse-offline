# Breakwater Gauntlet

In **Games**, import [Breakwater Gauntlet](../study-session-games/breakwater-gauntlet-3d-playcanvas) as a new **Study Session** game. Use **Live Test**, save and install it. Choose **Completion** or **Mastery** with **Check After Answering**. All seven study item types are supported.

## One question per round

1. Clear eight obstacles drawn from the twenty [Breakwater Rush obstacles](breakwater-rush-3d.md). Jump from the white stripes. A fall or three drone hits restarts the current obstacle. Each dock is a checkpoint.
2. Cross the last dock. The gate closes behind you and the battle controls appear. The camera tracks the boss automatically. There is no battle timer.
3. Watch the red markings, leave the danger zone and dodge through expanding waves. If the boss defeats you, both fighters restart at full health in the same arena. Your study item stays unattempted.
4. At **1 HP**, the boss becomes vulnerable and the fight stops. A correct answer lands the finishing strike. For a flashcard choose **Reveal**, then **Reviewed**. A wrong answer triggers a boss counterattack.
5. Read the feedback. Choose **Next round** for another course and boss or **Finish & Review** when available. StudyVerse handles scoring and any repeats in Mastery.

## Controls

| Action | Touch | Keyboard | Effect |
| --- | --- | --- | --- |
| Move | Stick | WASD or arrows | During combat, advance, retreat or circle the boss |
| Jump | Jump | Space | Available on the course |
| Sword | Hold Attack | Hold J or Space | Close the gap and chain three strikes. Use movement to steer |
| Dodge | Dodge | K | Evade in the movement direction, or sidestep from rest. Recharges in 1 second |
| Fireball | Fireball | F | Home in on the boss. Recharges in 3 seconds |
| Heal | Heal | H | Recover up to 30 of 100 HP. Recharges in 20 seconds and stays available at full health |
| Pause | Pause | P | Find Controls, left-handed mode, reduced motion and sound |

For typed answers use the in-game keyboard, **Phone keyboard** or a physical keyboard.

## Boss guide

Each group of eight rounds shuffles all eight bosses. A new group starts with a different boss from the previous round. Short sessions can finish at any point.

| Boss | Arena | Tactic |
| --- | --- | --- |
| Iron Guardian | Ancient fortress | Back away from the hammer, then sidestep the charge |
| Shadow Assassin | Moonlit ruins | Leave the marked teleport spot and avoid both cuts |
| Flame Golem | Volcanic stone | Keep moving after the magma shot to escape the eruption |
| Frost Knight | Frozen temple | Dodge the ice lance to keep your movement speed |
| Thunder Titan | Storm sanctuary | Leave the lightning target and dodge across the shockwave |
| Venom Beast | Toxic jungle | Circle away from poison pools before the lunge |
| Cyber Samurai | Neon stronghold | Dodge the dash and keep clear until all three cuts finish |
| Abyss Kraken | Sunken harbor | Avoid the tentacle strike, then dodge through the wave |

## Offline graphics

Keep **Prepare shaders before play** enabled on a phone. The course, warrior, arena and selected boss load before the round starts. The course and fight use the same PlayCanvas app. Once inside the arena, completed decks stop rendering. The next round releases the old boss and reuses any shared obstacle models.

## Maintaining the portable project

Run these commands from the repository root after changing the shared course or artwork. The art builder uses Python 3, NumPy and Pillow. Keep the generated GLBs and their catalog together.

```sh
node games/tools/sync-game-display.mjs
python -B games/tools/build-gauntlet.py
npm run test:games
```
