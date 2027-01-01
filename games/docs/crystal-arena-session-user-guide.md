# Crystal Arena 3D — Study Session Edition

> This project is awaiting SDK 11 migration. Check the [catalog status](../README.md#migration-status) before using the import instructions below.

Independent Study Session copy of the asset-first Crystal Arena. The original Standard Study game is unchanged.

## Import after migration

Use the Study Session game IDE with the Vanilla framework. Import the complete [Crystal Arena 3D Session – PlayCanvas](../study-session-games/crystal-arena-3d-playcanvas) folder under `games/study-session-games/` in [StudyVerse Offline](https://github.com/georgekarlr/studyverse-offline) on `main`, or select that folder from a fresh local checkout. Keep the root game metadata, source and all offline assets together. Do not import the entire repository, Standard Study edition or repository-level documentation, tests or development tools. The game folder deliberately contains only supported runtime files. Use Live Test to verify the imported module before saving or starting a study session.

## How to play

Move with WASD, arrows or the joystick. Approach a passive lettered golem and use Attack (R) five times to collect its crystal. You carry one at a time. Use Interact (F) near a holder to deposit, retrieve, or swap. Tap/click a nearby world label to select a target manually. Dash (Shift) and Blink (1/E) retain their original movement and cooldowns. Tap the small carried-crystal letter square and confirm Return to reform only its original golem. No full-width return panel.

The larger circular touch joystick stays at the bottom left and scales with Compact, Standard and Large control sizes, including portrait, landscape, tablet and desktop screens. The inner thumb scales with the circle; very limited safe areas constrain its diameter to avoid crowding other controls. The four circular action buttons have fixed, separate positions at the bottom right: Dash and Blink on the upper row, Interact on the lower left and Attack on the lower right, with extra horizontal spacing between the two columns. The same arrangement is used for Compact, Standard and Large control sizes; short screens keep compact action buttons and a larger, height-aware movement joystick. The question, information, settings and carried-crystal controls wrap as needed, and session progress stays beneath them. The status message and interaction hint have their own space. Keyboard bindings and gameplay rules are unchanged.

| Question | Goal |
|---|---|
| Multiple Choice | Fill the single answer holder with your choice |
| Multiple Select | Place one or more selected crystals |
| Matching | Place each source crystal into its destination holder; use Question for the identity reference |
| Ordering | Place crystals in numbered order |
| Flashcard | Fill four energy holders, activate central crystal, reveal and review |
| Fill in the Blank | Fill four energy holders, activate, enter blank answers |
| Short Answer | Fill four energy holders, activate, enter response |

Interact with the central Energy Crystal when ready. For physical-answer modes it sends your placed response; for the three energy modes it opens the study input modal. In immediate-check sessions, StudyVerse supplies the official feedback, then Continue advances. In review-at-end, correctness is not shown during play. Completion and Mastery follow the host's repetition rules. After the final accepted response, the Interact control is labeled Finish & Review. Approach the golden Energy Crystal and tap its world label or the Finish & Review control once (or press F). StudyVerse opens its official confirmation; no long press is required. If the request is not confirmed, tap again. The session game does not grade responses. The Question button opens a reference (or unlock instructions); previous-question navigation is not available inside the arena. Use host controls for exit and mandatory session navigation.

Waves and tower hazards retain original timing and send the avatar to START on unprotected contact. Choice modes reset placed crystals; Matching, Ordering and energy modes preserve placed crystals. A carried crystal returns to its golem. Already accepted responses are not changed. The arena adapts between questions while preserving valid player position, orientation, camera preferences and mobility cooldowns. Local gameplay pauses while study dialogs are open; the host timer remains authoritative.

Settings preserve camera mode/distance, reduced motion, UI size, reading text size, contrast, and sound. The arena starts with Medium detail, a 75% base resolution scale, a 1.2-million-pixel cap and a 512 × 512 shadow map on compatible devices. Adjust frame rate, resolution, dynamic resolution, anti-aliasing and shadows on the final step of **Configure Study Session** or in the StudyVerse game menu. For slower devices, try 30 FPS, Low shadows and anti-aliasing off. The detailed interface, world labels, controls and study dialogs remain at native screen resolution. In Settings, select **Refresh performance data** to see recent frame intervals from StudyVerse and the CPU time spent preparing the scene. GPU time appears when supported. Normal viewport resizing and distance-based mesh selection are retained. The arena has no decorative pillars; floor markings, the hazard tower, the central Energy Crystal and gameplay are unchanged. All models and pose assets are offline; PlayCanvas manages the graphics resources. Required resources are validated before launch. The host must support Study Session games and the applicable session configuration. Continuous modes require immediate checking.

## Development

The source copy was taken from the working Standard Study baseline. The session manifest uses the public StudyVerse renderSession contract. The runtime uses public question and response data only; gameplay ownership is local. The new holder, central crystal and collectible are complete indexed assets generated offline by tools/generate-crystal-arena-session-assets.mjs. Do not generate geometry during play. See repository docs/crystal-arena-session-implementation-plan.md for the design and acceptance criteria.

From the repository root, run `node --test games/tests/crystal-arena-session.test.mjs`. Development files live outside the importable game folder. Actual host compiler, real WebGL and device performance require separate validation.
