import React from 'react';

const MANUAL_SECTIONS: Array<{ title: string; body: string[] }> = [
  {
    title: 'Navigation',
    body: [
      'Use the sidebar for Dashboard, Library, Games, Manual and Settings. On desktop, collapse it to icons or hide/show it using the header menu. Showing it restores your previous visible mode; the desktop preference is saved in this browser.',
      'Device Fullscreen: in Settings → Display, choose Enter Fullscreen to request native fullscreen for the entire app. Browser controls and system bars may be hidden where the device permits. To exit, use Exit Fullscreen in Settings, the header exit icon, the game fullscreen action when available, or your browser/device exit control (Escape on desktop). Device orientation is unchanged. Unsupported browsers keep their normal view, and the PWA installation state is separate from fullscreen. Fullscreen is not automatically restored on a new launch.',
      'On smaller screens, open the navigation drawer using the header menu. Choose a destination, click outside, use Close or press Escape to dismiss it. Study sessions retain their own navigation without the application sidebar. Account and available app-install actions remain in the header.',
      'Expand Games and choose Standard Study Games for item-level games, Study Session Games for continuous multi-item games, Study Adventure / RPG for persistent worlds, or Independent Games for study-free local games.',
    ],
  },
  {
    title: '1. Creating a Study Set',
    body: [
      'Click "Create Study Set" in the sidebar (or on the Dashboard) to open a new Study Set inside the 3-pane Studio Editor.',
      'Enter a descriptive Title, Subject, optional comma-separated Tags, and a short Description. Changes autosave automatically to your local SQLite database.',
    ],
  },
  {
    title: '2. Adding Each Study Item Type',
    body: [
      'Flashcard: Enter a Front prompt, Back answer, and optional Hint. Flashcards record completion review without skewing auto-graded accuracy.',
      'Multiple Choice: Add two or more options and select the single radio button next to the correct answer. Add an optional explanation shown after submission.',
      'Multiple Select: Check all correct options and choose Proportional partial credit (rewards correct selections while penalizing extra guesses) or Exact Match Only.',
      'Question and Answer: Write a question and private correct text answer, with optional accepted alternatives and explanation. Numbers are written as text.',
      'Fill in the Blank: Use the "+ Insert {{blank}}" button to place blanks inside your sentence. Configure expected text and accepted alternatives (such as CO2 and CO₂; Unicode subscripts and whitespace are normalized automatically).',
      'Matching: Enter paired Left and Right items. Learners see the right column shuffled and can pair via click, SVG lines, or keyboard.',
      'Math Numeric and Connect Dots are retired from active editing, study, ordinary imports/exports and games. Full-library backups preserve existing archived records; editing active items does not erase them. Explicit set deletion or whole-library replacement may remove them.',
      'Ordering: Add steps and arrange them in the exact Top-to-Bottom sequence in the editor. Learners reorder via drag-and-drop or accessible Move Up / Move Down buttons.',
    ],
  },
  {
    title: '3. Configuring Answers, Undo/Redo & JSON Mode',
    body: [
      'The Visual Editor is active by default, alongside a Live Learner Preview pane on the right so you can test every interaction before studying.',
      'Switch to the JSON tab inside the editor to inspect or edit the canonical StudyVerse item schema directly. Use Undo and Redo in the editor toolbar to step backward or forward.',
    ],
  },
  {
    title: '4. Configuring a Multi-Set Study Session',
    body: [
      'Click "Study" on any Study Set or "Multi-Set Study" in the Library to combine one or multiple Study Sets into a single study queue.',
      'Include or exclude individual items, reorder items with Move Up / Move Down to control what comes first, bulk-assign an installed custom IDE module to compatible items, or customize the module per item (defaulting to Study Standard).',
      'Review at End records responses automatically in both single-question and Paper Mode. Use Finish & Review for grading; individual Save/Submit buttons and saved-response notices are hidden. Flashcards retain Mark as Reviewed and custom games retain their answer actions. After Answering keeps individual submission and feedback.',
      'In Configure Study Session, Show correct answer is off by default: only result/score are visible. Turn it on for expected answers and explanations when grading is visible. Review at End still delays all grading feedback. Flashcards flip normally. Enable Repeat incorrect answers to prepare a fresh round of valid submitted wrong or partially correct graded items. Select Continue Review after results are saved. Each round uses the same settings, cleared responses, and a fresh timer if enabled; history is saved separately. Correct, completion-only, skipped and incomplete items are excluded. Stop at any results screen. Works with Study Standard, Paper Mode, per-item games and Study Session Games; Adventure and Independent workflows are unchanged.',
      'Continuous encounter games: choose Check after answering and Continuous encounter · Completion or Mastery under Session progression for compatible games such as Boss Arena 3D. Completion requires valid responses to all originals, plus one missed-item pass if Repeat incorrect answers is enabled. Mastery repeats misses until full credit; reviewed flashcards count as completion. The same game stays mounted. Health pauses during questions and host menus; the optional study timer continues. Results save latest accepted responses per original item. Normal session game preserves existing behavior. Preview with After Answering and a Continuous progression option in Session Live Test.',
    ],
  },
  {
    title: '5. Study Standard & Game Module IDE',
    body: [
      'Study Standard is the default core module supporting all seven current Study Item formats.',
      'To install a Game from StudyVerse Online, choose Download for Offline on its public Game page. In this app, open Games → Standard Study Games → Installed Modules → Import Runnable App and select the download. Assign the installed Game to an item of its supported type. Choose Play, then use the Game’s answer in Study Standard when you are ready.',
      'Open Games → Standard Study Games from the sidebar to create custom game modules in three steps: (1) select a Web Framework (Vanilla JS DOM, React 19 JSX + Hooks, HTML5 Canvas 2D, or Web Components Shadow DOM), (2) select the 1 Study Item Type your game supports, and (3) build multi-file projects (with nested folders, tabs, search, Problems diagnostics, console output) and test in a detachable, resizable Second Window or Full Screen Live Test Stage. Use "Download App" to build a standalone compiled runnable application (.studyverse-app.html) without editable source files, and use "Import Runnable App" on Installed Modules to install compiled apps directly into Study Standard.',
      'The Games / Standard Study Games heading identifies the active category. Installed Modules and Game Module IDE share the workspace. For a transition that would discard edits, Cancel keeps the draft, Discard changes continues without saving, and Save and continue proceeds only after a successful save. Tabs and sidebar visibility do not discard the draft. Legacy multi-type games remain playable; editing one warns that saving changes its supported type. If a local file import becomes stale, reopen it. Newly installed portable games without display-name metadata use a version-based name, not the filename; existing names remain unchanged.',
      'Standard standalone games: newly exported editable Standard games use the available viewport and a Game menu with Device fullscreen where supported. Resume Game returns to play; rotation does not reset the game. Play Again restarts the sample after submission. Authored fixed-size layouts may scroll or retain their aspect ratio. Re-export editable source for the updated host; previously compiled files keep their original host. Imported games keep the platform controls.',
      'Standard IDE preview: Window, Expand, Dock and Minimize/Restore keep the same running Live Test. Expanded controls adapt to portrait and landscape; Browser Fullscreen is available where supported. Device presets retain exact dimensions. Close hides the floating preview until reopened. Reload, Run Stage or Reset Preview intentionally restarts it.',
      'Three.js (WebGL 2): in a new Vanilla JavaScript project select Use Three.js Starter, or use a static named or namespace import from three in a JavaScript project. The local engine is prepared only for projects that import it. Save, then install from the module library; saving a changed Three.js source requires reinstalling. Live Test, Download App, Import Runnable App and Delete Code & Keep App use the same local bundle and supported PNG textures. The initial engine surface is limited to WebGLRenderer, Scene, PerspectiveCamera, PlaneGeometry, MeshBasicMaterial, Mesh, TextureLoader, SRGBColorSpace, NearestFilter and REVISION; no CDN, extra loaders or other npm packages. Three.js documents are limited to 2 MiB. If WebGL 2 is unavailable switch to Study Standard.',
      'Babylon.js (WebGL 2): choose Use Babylon.js Starter in a new Vanilla JavaScript project, or use a static named or namespace import from @babylonjs/core. Choose only one external 3D engine per project. Save, then install; changed source requires reinstalling. Live Test, Practice, Download App, Import Runnable App, and Delete Code & Keep App use the local engine and validated PNG textures. Supported API: Engine, Scene, FreeCamera, Vector3, Color3, StandardMaterial, Texture and CreatePlane. The 2 MiB document limit includes engine, code and encoded textures; a large texture set may exceed it even within the individual PNG limits. No external loaders, CDN, WebGPU or general npm imports. Use Study Standard if WebGL 2 is unavailable.',
      'Delete Code on an editable single-type module card removes the saved editable project and separate texture assets while keeping a compiled runnable application with the same game identity and installation status. Confirm Delete Code & Keep App. Test the saved game and export a full backup first if you may need to edit again. Compiled JavaScript remains inside HTML; this is not source secrecy. A failed build or save leaves the original project intact. Delete Module still removes the entire game.',
      'Local PNG textures (Vanilla JS): use Local PNG textures in Explorer, enter a project path and Add / replace PNG. Select a listed path to replace or remove a texture. Use window.StudyVerseAssets.getImageUrl(path) as an image source in Live Test. Auto-Run or Run Stage in Manual mode. Saving, importing source files or changing the entry file does not refresh the Manual preview; select Run Stage. Save Module saves source and textures together; reopen to edit. Unsaved textures are lost on discard/reload. Limits: four static PNGs, 256 KiB each, 512 KiB total, 1024 px per side, 2 megapixels total, 2 MiB preview document. Save Module leaves texture projects uninstalled. Install the saved project from the module library, then select it in Practice Setup. Switch to Study Standard if loading fails. Reinstall after saving changes. Use a complete library backup; Download App includes local PNG textures in compiled HTML. Remove and save texture removal before Export Source or GitHub push/pull. Save checks backup capacity, but later growth may exceed it. Confirm project deletion to remove saved assets too. Unsupported restored formats cannot be edited.',
      'PNG-bearing Vanilla games export self-contained compiled HTML (2 MiB texture-document limit), with built-in sample content rather than private Live Test items. Import validates the embedded texture block and installs a separate compiled copy; editable source is not recovered. Only open trusted runnable HTML. Runnable HTML must be an application exported by the StudyVerse Game Module IDE and fit the 10 MiB UTF-8 limit (10,485,760 bytes). If a malformed document cannot launch, export it again from its original project and reimport it. The installed copy is not automatically modified.',
      'Import from GitHub: enter a GitHub repository URL, choose a branch and folder, then load supported files as a new independent local project. Save unsaved work first. No GitHub login or tracking is required for public imports. For a private repository, request temporary access when prompted; import only reads repository files. The dedicated GitHub App must be configured and permitted to read the repository. No permanent account connection is retained. Keep the authorization window open until permission is confirmed; if it fails, return to StudyVerse and retry. Review source before preview; the imported project can be edited offline.',
      'Immersive games: custom games in single-question practice fill the available screen. Open the floating Session Menu for previous/next, timer, finish, Standard or exit. After Answering shows feedback over gameplay; Review at End shows continuation without correctness. Retry or Change Answer restarts the game. The timer continues. IDE device presets and custom dimensions resize the running preview.',
      'AI Prompt Guide: select the framework, item type and optional idea, then the Offline framework entry or HTML Module SDK profile (Vanilla JS with any supported Study Item type). Copy/download the prompt with fullscreen, safe-area, responsive device, submission and session-overlay requirements. Verify generated code using Live Test. Online private preview and release compatibility require independent checks.',
      'HTML games: import the source folder with its local HTML, module scripts and stylesheets. The HTML entry is selected automatically; for an older import, set the HTML document as entry, save and run. All seven Study Item types use the same universal offline HTML sandbox adapter. Cargo Crane is a local Vanilla JS Matching game: deliver every cargo before submitting. Compatible portable games support all seven types with trusted answer confirmation; Online compiler and publishing compatibility are separate.',
      'Pull from GitHub: open an existing editable game, choose any repository, branch and source folder, review file differences and explicitly confirm replacement. This replaces editor files including local-only files and unsaved changes; the saved game, settings and installation remain unchanged until Save. Review Problems and Run manually. Public repositories need no login; private access is temporary. No repository association is saved.',
      'Push to GitHub: choose a destination repository, authorize write access, enter an existing branch, optional folder and commit message. Review the current editor snapshot and confirm publication. Existing matching files may be overwritten; other remote files are preserved. No force push or remote deletions. Check destination visibility and sensitive content before confirming. The project remains independent with no saved repository association.',
      "Study Session Games — continuous multi-item games: Open Games → Study Session Games → Installed Modules or New Game Module. Choose Vanilla JS DOM, React JSX, Canvas 2D or Web Components, then one or more distinct active Study Item types. Edit the starter in the shared File Explorer and editor. AI Prompt Guide describes the persistent session contract (not the Standard per-item contract). Run Session tests a disposable sample queue, never your private study items or saved history. Use device presets, rotation, Window, Expand, Dock and Minimize/Restore to inspect the same running preview. In expanded view, controls and game stage adapt to the available space; choose Device fullscreen where supported, or Dock to return to the editor. Save Session Module and explicitly Install Session Module; saving edits requires reinstalling. Use the library to manage installed games. Session authoring does not use Standard's GitHub/portable-package or local PNG asset workflows.",
      "Play a session game: Choose Configure Study Session from the installed game library, or Study/Multi-Set Study from the Study Sets library. Include your items, select One item at a time and choose an installed Session game that supports every included type. Paper Mode uses Study Standard. The game fills the available screen in portrait and landscape. Open the floating Session game menu for Previous, Next, Retry Item / Edit Answer, Finish & Review, Exit Session and Device fullscreen where supported; Resume Game closes the menu. Immediate grading feedback opens the menu after a submitted response. If device fullscreen is unavailable, the game still fills the available screen. One isolated game instance persists across Previous/Next; existing per-item module assignments remain stored but are not used in this session. After Answering shows trusted grading feedback and Retry Item; Review at End hides correctness until Finish & Review, with Edit Answer for revisions. A prior accepted response is kept until a replacement is submitted. Confirm Finish & Review to save accepted responses and view results; Exit discards the session on confirmation. If the game fails, finish accepted responses or restart with Study Standard. Preview results are not study history.",
      "Session game distribution and backup: Download App creates a standalone sample-session HTML, without private study content. Newly downloaded files fill the available screen in portrait and landscape. Open Game menu for session controls and Device fullscreen where supported; Resume Game returns to the game. Re-download older files to use the updated host. Use Import Runnable App in the Study Session Games library for compatible Session exports (10 MiB UTF-8 limit); each import is a separate compiled game, initially uninstalled, with its saved display name rather than the filename. Install explicitly. Compiled games cannot be edited as source. Delete Code & Keep App on an editable saved session game compiles and validates it before removing editable files, retaining identity and installation state. Test and back up editable source first; this is not source secrecy. Delete Game removes the game, not past study results. Full library backup retains source and compiled games; restored session games require explicit reinstallation.",
      "Study Adventure / RPG — persistent worlds: Open Games → Study Adventure / RPG. Create a new adventure from the module library, choose Vanilla JS DOM, React JSX, Canvas 2D or Web Components and one or more distinct active study item types. Declare the world save schema version; change it when old saved state is incompatible. Edit using the shared explorer and IDE. AI Prompt Guide describes the Adventure contract. Adventure Live Test uses disposable sample activities and saves, never official history. Expand adapts controls and stage to portrait or landscape; Device fullscreen is available where supported. Device presets keep their exact simulated dimensions, and Dock returns to the editor. Save Adventure Module, then Install Adventure Module explicitly; reinstall after saving changes. Adventure uses its own persistent contract, not Standard or Session code, portable packages, separate PNG assets or native 3D engines.",
      "Play an adventure: From its installed library card choose Play or Continue. Continue Saved Adventure resumes a compatible world; Start New Game resets world progress with confirmation, not study history. Choose local Study Sets or Explore Only (works without study sets); only matching supported items enter activities. Select After Answering for immediate feedback or Review at End to hide correctness until Finish & Review. The world fills the available screen in portrait and landscape. Open the floating Adventure game menu for Study Activity, Save, Save & Exit, Exit and Device fullscreen where supported; Resume Game closes the menu. If device fullscreen is unavailable, the world still fills the available screen. Start or decline requested study activities, edit/retry accepted answers as offered, then Finish & Review and Confirm & Claim Rewards to record official study history and a reward receipt. Return to World Without Saving discards an unconfirmed activity. Save checkpoints or Save & Exit; Exit Without Saving leaves the last durable checkpoint. Pending recorded rewards can recover on Continue without repeating official history. Rewards are local game events, not money or entitlements.",
      "Adventure distribution and recovery: Download App creates a standalone HTML with sample study content and disposable in-page progress, not account data or persistent account saves. Newly downloaded files fill the available screen in both orientations; Game menu contains study, save, Continue Sample, Reset Sample and Device fullscreen where supported. Resume Game returns to the world. Re-download older files to use the updated host. Import Runnable App accepts compatible Adventure exports up to 10 MiB UTF-8; the imported copy uses its saved display name, has a new identity and starts uninstalled. Install explicitly. Compiled copies cannot be edited. Delete Code & Keep App validates and retains the same game ID, installation, saved world and receipts while removing editable code; keep a source backup first. Reset Game (confirm Reset Saved World) clears world state, preserves study history and the receipt ledger. Incompatible save versions block launch until reset or a compatible project is restored. Uninstall preserves world progress; Delete Game removes the project, world and its receipts, not study history. Version 3 full library backup preserves compatible Adventure source/compiled games, saves and receipts; review counts before restore and reinstall restored games explicitly.",
      "Independent Games — study-free local games: Open Games → Independent Games to author or import standalone games that require no Study Sets or study history. Choose Vanilla JS DOM, React JSX, Canvas 2D or Web Components, set an optional versioned save schema (state_version), and preview in Live Test with optional disposable local saves enabled or toggled off. Expand adapts controls and stage to portrait or landscape, Device fullscreen is available where supported, and Dock returns to the editor. Save Independent Module, then Install explicitly; reinstall after saving changes. Independent Games launch even with zero Study Sets in your library.",
      "Play & distribute independent games: From an installed Independent Game card choose Play or Continue. Choose whether to enable optional local saves, Continue Saved Game, or Start Fresh (resets local save with confirmation). Open the floating Game Menu for Save, Save & Exit, Exit and Device fullscreen where supported; Resume Game closes the menu. Download App builds a standalone HTML with disposable in-page saves; Import Runnable App accepts compatible Independent exports up to 10 MiB UTF-8 with a new identity and starts uninstalled. Delete Code & Keep App retains game ID, installation and local save while removing editable code. Reset Game clears only that game's saved state; Uninstall preserves saved state; Delete Game removes the project and its saved state. Version 3 full library backup preserves Independent source/compiled games and local saves without affecting study history.",
    ],
  },
  {
    title: '6. How Grading and Progress Work',
    body: [
      'All study modes and games share one deterministic grading engine. Scores fall between 0 and 1 (0%–100%).',
      'Progress is stored separately from your Study Sets. You can clear progress anytime in Settings → Reset Progress without deleting any Study Set.',
    ],
  },
  {
    title: '7. Importing and Exporting Study Sets',
    body: [
      'For offline opening, sign in online, verify membership, and wait for Settings → Offline App & Device Installation to report ready. The preparation bar shows actual cached asset counts when available, otherwise an indeterminate preparation or verification state. It is not a byte download or time estimate; wait for verified 100% readiness. If preparation fails, retry while connected. Select Install App in Settings: when the cache is ready and a browser prompt is available, follow it; otherwise use the displayed manual installation instructions. On iPhone/iPad Safari use Share → Add to Home Screen; on supported desktop or Android browsers use the install menu, or Mac Safari File → Add to Dock. If installation is unsupported, continue in the browser. Installation does not itself confirm offline readiness. Reopen the same installed app or browser profile. Do not clear site data; export backups regularly.',
      'Use "Export JSON" in the Library or Editor to save a canonical StudyVerse JSON file containing the standard "items" array plus optional metadata.',
      'Use Export to Word in the Library (one or up to ten sets) or Editor (current snapshot). Include or exclude items/types, reorder, randomize or group by set/type; default Mixed items, continuous question numbering, no type headings unless grouped by type. Choose no answers, inline answers or a separate answer key. Up to 2,000 items; invalid items must be fixed or excluded. The unencrypted Word document is created locally, without practice or upload. This Offline library does not store Online image attachments.',
      'Use "Import JSON" to load a file or paste JSON. Invalid items are reported clearly without modifying your existing library.',
    ],
  },
  {
    title: '8. Backing Up and Restoring All Data',
    body: [
      'Open Settings → Export Full Library Backup to download a complete JSON snapshot of Study Sets, items, revisions, sessions, game modules, preferences and saved binary assets. Ordinary libraries use version 1; binary libraries use version 2. Version 3 additionally preserves compatible Adventure and Independent source/compiled projects, saved game states and reward receipts, including binary assets. Review save and receipt counts before restore. Reinstall restored Adventure and Independent projects explicitly; compatible saves can then be continued. Legacy backups with game modules cannot replace save-bearing libraries. Unsaved draft textures are not included. Backups are limited to 20 MiB UTF-8 JSON. Version 2: 16 asset projects, 64 assets, 8 MiB binary total; four assets, 256 KiB each and 512 KiB per project.',
      'Use Restore from Backup JSON, review the version and counts, and confirm replacement or cancel. Binary installation is device-local: version 2 export and restore mark asset projects uninstalled without changing current installation on export. Reinstall compatible PNG projects locally; other binary formats remain preserved. Use a full backup. Confirmed complete version 1 backups can replace them, but older backups without modules cannot erase them. Restores run inside a database transaction so malformed files cannot corrupt existing data. Known retired built-in games are archived, not playable. If a saved game has incompatible metadata, the compatibility notice keeps Settings accessible without deleting records. A complete backup export may fail rather than omit incompatible records; retain prior backups and restore only a compatible backup you intend to replace your library with.',
    ],
  },
  {
    title: '9. Using StudyVerse Offline Without Internet',
    body: [
      'All fonts, styles, icons, grading logic, general game modules, the sandboxed Game Module IDE, and the SQLite WebAssembly engine are bundled inside the application.',
      'Sign in online with your existing StudyVerse account and verify an active membership on first launch. Your encrypted session and verified membership allow offline study until the saved subscription expiry. Reconnect to renew or verify access.',
    ],
  },
  {
    title: '10. Account and Membership',
    body: ['Open the account icon in the header to view membership, live pricing, confirmed subscription periods and payment history. Payments use the existing StudyVerse QR Ph checkout and require internet access. Pending checkout can be restored after online verification.', 'Local libraries belong to the signed-in account. Sign-out clears encrypted authentication but retains study data. An expired membership locks study tools without deleting the library; an authenticated account may export a local backup. The local library storage has an additive version update. Older open or cached versions may no longer open the library. Keep a copy of unsaved work, close old tabs, and reopen the updated application while online. Do not clear browser storage. Use one active editing tab per account and keep regular backups. If a save reports that another tab changed the library, keep a copy of unsaved work, close other StudyVerse tabs, and reopen before retrying. Failed transactions retain the last saved library.'],
  },
  {
    title: '11. Resolving Common Errors',
    body: [
      'Blank count mismatch: Make sure the number of {{blank}} tokens in a Fill in the Blank prompt matches the configured blank answer fields.',
      'Save error / sudden close: Local drafts are cached automatically before SQLite writes finish. Reopen the Study Set to restore your latest draft.',
    ],
  },
];

export function ManualView() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="holo-hero rounded-2xl p-6 sm:p-7 space-y-1.5">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          StudyVerse Offline User Manual
        </h1>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Complete offline reference for creating Study Sets, configuring the seven current item types,
          playing games, and managing backups.
        </p>
      </div>

      <div className="space-y-4">
        {MANUAL_SECTIONS.map((sec) => (
          <section key={sec.title} className="holo-card rounded-2xl p-6 space-y-2.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {sec.title}
            </h2>
            {sec.body.map((para, idx) => (
              <p
                key={idx}
                className="text-sm leading-relaxed text-slate-600 dark:text-slate-300"
              >
                {para}
              </p>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
