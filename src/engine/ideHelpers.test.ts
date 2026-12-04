import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFileTree,
  clampWindowRect,
  collectAllFolderPaths,
  deleteFolderFromProject,
  duplicateCurrentLine,
  filterQuickOpenFiles,
  formatCodeContent,
  getAncestorFolderPaths,
  importDroppedEntriesIntoProject,
  normalizeFolderPath,
  renameFolderInProject,
  searchProjectFiles,
  toggleLineComment,
  tokenizeCodeLines,
} from './ideHelpers';

test('buildFileTree & collectAllFolderPaths support multi-nested folders and explicit empty folders', () => {
  const files = [
    { path: 'src/Game.jsx', content: '' },
    { path: 'src/game/entities/player/hud/Badge.jsx', content: '' },
    { path: 'src/game/entities/enemy.js', content: '' },
  ];
  const explicitFolders = ['src/assets/sprites/effects', 'docs'];

  const allFolders = collectAllFolderPaths(files, explicitFolders);
  assert.ok(allFolders.includes('docs'));
  assert.ok(allFolders.includes('src/assets/sprites/effects'));
  assert.ok(allFolders.includes('src/game/entities/player/hud'));

  const tree = buildFileTree(files, explicitFolders);
  assert.equal(tree[0].name, 'docs');
  assert.equal(tree[0].isDir, true);
  assert.equal(tree[1].name, 'src');

  const srcNode = tree[1];
  const gameDir = srcNode.children.find((n) => n.name === 'game' && n.isDir);
  assert.ok(gameDir);
  const entitiesDir = gameDir.children.find((n) => n.name === 'entities' && n.isDir);
  assert.ok(entitiesDir);
  const playerDir = entitiesDir.children.find((n) => n.name === 'player' && n.isDir);
  assert.ok(playerDir);
  const hudDir = playerDir.children.find((n) => n.name === 'hud' && n.isDir);
  assert.ok(hudDir);
  assert.equal(hudDir.children[0].path, 'src/game/entities/player/hud/Badge.jsx');

  assert.deepEqual(getAncestorFolderPaths('src/game/entities/player/hud/Badge.jsx'), [
    'src',
    'src/game',
    'src/game/entities',
    'src/game/entities/player',
    'src/game/entities/player/hud',
  ]);
  assert.equal(normalizeFolderPath('./src/ui///'), 'src/ui');
});

test('renameFolderInProject updates nested files, empty folders, tabs, active file, and entry without touching sibling prefixes', () => {
  const files = [
    { path: 'src/ui/hud/Score.jsx', content: 'score' },
    { path: 'src/ui/Button.jsx', content: 'btn' },
    { path: 'src/ui-kit/Card.jsx', content: 'card' },
  ];

  const res = renameFolderInProject({
    files,
    explicitFolders: ['src/ui/emptySub', 'src/ui-kit'],
    openTabs: ['src/ui/hud/Score.jsx', 'src/ui-kit/Card.jsx'],
    activeFilePath: 'src/ui/hud/Score.jsx',
    entryFile: 'src/ui/Button.jsx',
    savedSnapshots: {
      'src/ui/hud/Score.jsx': 'score',
      'src/ui-kit/Card.jsx': 'card',
    },
    oldFolderPath: 'src/ui',
    rawNewFolderPath: 'src/components/view',
  });

  assert.equal(res.ok, true);
  assert.deepEqual(
    res.files.map((f) => f.path),
    ['src/components/view/hud/Score.jsx', 'src/components/view/Button.jsx', 'src/ui-kit/Card.jsx']
  );
  assert.ok(res.explicitFolders.includes('src/components/view/emptySub'));
  assert.ok(res.explicitFolders.includes('src/ui-kit'));
  assert.deepEqual(res.openTabs, ['src/components/view/hud/Score.jsx', 'src/ui-kit/Card.jsx']);
  assert.equal(res.activeFilePath, 'src/components/view/hud/Score.jsx');
  assert.equal(res.entryFile, 'src/components/view/Button.jsx');
  assert.equal(res.savedSnapshots['src/components/view/hud/Score.jsx'], 'score');

  const selfNest = renameFolderInProject({
    files,
    explicitFolders: [],
    openTabs: ['src/ui/Button.jsx'],
    activeFilePath: 'src/ui/Button.jsx',
    entryFile: 'src/ui/Button.jsx',
    savedSnapshots: {},
    oldFolderPath: 'src/ui',
    rawNewFolderPath: 'src/ui/sub',
  });
  assert.equal(selfNest.ok, false);
});

test('deleteFolderFromProject removes nested folder contents and makes project cleanly empty when last folder is deleted', () => {
  const files = [
    { path: 'src/Game.jsx', content: 'main' },
    { path: 'src/game/entities/a.js', content: 'a' },
    { path: 'src/game/entities/nested/b.js', content: 'b' },
  ];

  const deleted = deleteFolderFromProject({
    files,
    explicitFolders: ['src/game/entities/nested/empty'],
    openTabs: ['src/game/entities/a.js', 'src/game/entities/nested/b.js'],
    activeFilePath: 'src/game/entities/a.js',
    entryFile: 'src/Game.jsx',
    savedSnapshots: { 'src/Game.jsx': 'main', 'src/game/entities/a.js': 'a' },
    targetFolderPath: 'src/game/entities',
  });

  assert.equal(deleted.ok, true);
  assert.deepEqual(deleted.files.map((f) => f.path), ['src/Game.jsx']);
  assert.deepEqual(deleted.openTabs, ['src/Game.jsx']);
  assert.equal(deleted.activeFilePath, 'src/Game.jsx');

  const deletedAll = deleteFolderFromProject({
    files: [{ path: 'src/Game.jsx', content: 'main' }],
    explicitFolders: ['src'],
    openTabs: ['src/Game.jsx'],
    activeFilePath: 'src/Game.jsx',
    entryFile: 'src/Game.jsx',
    savedSnapshots: { 'src/Game.jsx': 'main' },
    targetFolderPath: 'src',
  });
  assert.equal(deletedAll.ok, true);
  assert.deepEqual(deletedAll.files, []);
  assert.deepEqual(deletedAll.explicitFolders, []);
  assert.deepEqual(deletedAll.openTabs, []);
  assert.equal(deletedAll.activeFilePath, '');
  assert.equal(deletedAll.entryFile, '');
  assert.deepEqual(deletedAll.savedSnapshots, {});
});

test('importDroppedEntriesIntoProject preserves nested folders, skips unsupported/ignored files, and auto-selects entry script', () => {
  const res = importDroppedEntriesIntoProject({
    files: [],
    explicitFolders: [],
    openTabs: [],
    activeFilePath: '',
    entryFile: '',
    entries: [
      { path: 'my-game', content: '', isDir: true },
      { path: 'my-game/empty-assets', content: '', isDir: true },
      { path: 'my-game/engine/physics.js', content: 'export const g = 9.8;' },
      { path: 'my-game/main.js', content: 'export function renderGame(ctx) {}' },
      { path: 'my-game/styles.css', content: '.stage { color: #fff; }' },
      { path: 'my-game/README.md', content: '# ignored' },
      { path: 'my-game/node_modules/pkg/index.js', content: 'ignored' },
    ],
  });

  assert.equal(res.importedFilesCount, 3);
  assert.deepEqual(res.skippedPaths, ['my-game/README.md']);
  assert.ok(res.explicitFolders.includes('my-game/empty-assets'));
  assert.ok(res.explicitFolders.includes('my-game/engine'));
  assert.equal(res.entryFile, 'my-game/main.js');
  assert.equal(res.activeFilePath, 'my-game/main.js');
  assert.ok(res.openTabs.includes('my-game/main.js'));
  assert.ok(!res.files.some((f) => f.path.includes('node_modules')));
});

test('searchProjectFiles & filterQuickOpenFiles return accurate multi-file matches and ranked paths', () => {
  const files = [
    { path: 'src/Game.jsx', content: 'import { score } from "./game/engine/score.js";\nreturn score();' },
    { path: 'src/game/engine/score.js', content: 'export function score() {\n  return 100;\n}' },
    { path: 'src/styles.css', content: '.scoreboard { color: #fff; }' },
  ];

  const groups = searchProjectFiles(files, 'score', { wholeWord: true });
  assert.equal(groups.length, 2);
  assert.equal(groups[0].filePath, 'src/Game.jsx');
  assert.equal(groups[0].matches.length, 3);

  const quick = filterQuickOpenFiles(files, 'score.js');
  assert.equal(quick[0].path, 'src/game/engine/score.js');
});

test('tokenizeCodeLines, formatCodeContent, toggleLineComment, and duplicateCurrentLine work accurately', () => {
  const tokens = tokenizeCodeLines('const total = 42; // answer\nreturn "ok";', 'js');
  assert.ok(tokens[0].some((t) => t.type === 'keyword' && t.text === 'const'));
  assert.ok(tokens[0].some((t) => t.type === 'number' && t.text === '42'));
  assert.ok(tokens[0].some((t) => t.type === 'comment' && t.text.includes('answer')));
  assert.ok(tokens[1].some((t) => t.type === 'string' && t.text === '"ok"'));

  const formattedJs = formatCodeContent('function f(){\nreturn 1;\n}', 'js');
  assert.equal(formattedJs, 'function f(){\n  return 1;\n}\n');

  const commented = toggleLineComment('const a = 1;\nconst b = 2;', 0, 18, 'js');
  assert.equal(commented.nextCode, '// const a = 1;\n// const b = 2;');
  const uncommented = toggleLineComment(commented.nextCode, 0, commented.nextCode.length, 'js');
  assert.equal(uncommented.nextCode, 'const a = 1;\nconst b = 2;');

  const dup = duplicateCurrentLine('const a = 1;\nconst b = 2;', 2, 2);
  assert.equal(dup.nextCode, 'const a = 1;\nconst a = 1;\nconst b = 2;');
});

test('clampWindowRect keeps floating Live Test window inside viewport bounds', () => {
  const clamped = clampWindowRect({ x: -120, y: 2000, width: 900, height: 900 }, 1280, 800);
  assert.equal(clamped.x, 12);
  assert.equal(clamped.y, 12);
  assert.equal(clamped.width, 900);
  assert.equal(clamped.height, 776);

  const mobileClamped = clampWindowRect({ x: 300, y: 50, width: 520, height: 600 }, 390, 844);
  assert.ok(mobileClamped.width <= 366);
  assert.equal(mobileClamped.x, 12);
  for (const [width,height] of [[320,568],[568,320],[390,844],[844,390],[1366,390]]) {
    const rect=clampWindowRect({x:2000,y:2000,width:520,height:600},width,height);
    assert.ok(rect.x>=12&&rect.y>=12&&rect.x+rect.width<=width-12&&rect.y+rect.height<=height-12,JSON.stringify({width,height,rect}));
  }
});

