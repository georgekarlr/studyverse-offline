import assert from 'node:assert/strict';
import test from 'node:test';
import { discoverGamesInRepository, parseGithubRepoSpecifier } from './githubRepoParser';
import { buildRunnableAppHtml } from './runnableAppBuilder';

test('parseGithubRepoSpecifier parses shorthand, HTTPS URLs, .git suffixes, and /tree/branch URLs', () => {
  assert.deepEqual(parseGithubRepoSpecifier('octocat/study-games'), {
    owner: 'octocat',
    repo: 'study-games',
    fullName: 'octocat/study-games',
  });

  assert.deepEqual(
    parseGithubRepoSpecifier('https://github.com/alice-dev/arcade-pack.git'),
    {
      owner: 'alice-dev',
      repo: 'arcade-pack',
      fullName: 'alice-dev/arcade-pack',
    }
  );

  assert.deepEqual(
    parseGithubRepoSpecifier('https://github.com/alice-dev/arcade-pack/tree/feature/v2'),
    {
      owner: 'alice-dev',
      repo: 'arcade-pack',
      fullName: 'alice-dev/arcade-pack',
      branch: 'feature/v2',
    }
  );

  assert.equal(parseGithubRepoSpecifier('not-a-repo'), null);
  assert.equal(parseGithubRepoSpecifier('https://example.com/a/b'), null);
});

test('discoverGamesInRepository discovers multiple games in one repository across subfolders, JSON exports, and compiled apps', () => {
  const compiledHtml = buildRunnableAppHtml({
    name: 'Orbit Math Blitz',
    description: 'Compiled arcade game for text answers.',
    framework: 'canvas2d',
    supportedType: 'short_answer',
    sourceCode:
      'export function renderGame(ctx) { ctx.g.fillText("Solve", 10, 20); ctx.submit({ kind: "exact_text", answers: ["42"] }); }',
  });

  const games = discoverGamesInRepository(
    [
      { path: 'README.md', content: '# My StudyVerse Games' },
      { path: 'package.json', content: '{"name":"monorepo"}' },
      // Game 1: Vanilla subfolder with src/ and comment hint
      {
        path: 'games/car-parking/src/main.js',
        content: `import './styles.css';\n// Supported Study Item Type: multiple_choice\nexport function renderGame(ctx) { ctx.submit({ kind: 'single_choice', choiceId: 'a' }); }`,
      },
      {
        path: 'games/car-parking/src/styles.css',
        content: '.stage { color: white; }',
      },
      // Game 2: React subfolder with studyverse.game.json manifest
      {
        path: 'games/word-rocket/studyverse.game.json',
        content: JSON.stringify({
          name: 'Word Rocket',
          description: 'React JSX fill-blank rocket game',
          framework: 'react',
          supported_types: ['fill_blank'],
          entry_file: 'src/Game.jsx',
        }),
      },
      {
        path: 'games/word-rocket/src/Game.jsx',
        content: `import React from 'react';\nexport default function Game({ item, submit }) { return <button onClick={() => submit({ kind: 'exact_text', answers: ['H2O'] })}>Go</button>; }`,
      },
      // Game 3: Exported JSON module
      {
        path: 'exports/order-sprint.json',
        content: JSON.stringify({
          name: 'Order Sprint',
          framework: 'web_components',
          supported_types: ['ordering'],
          entry_file: 'src/StudyGameElement.js',
          files: [
            {
              path: 'src/StudyGameElement.js',
              content:
                'export class StudyGameElement extends HTMLElement { connectedCallback() {} }',
            },
          ],
        }),
      },
      // Game 4: Compiled runnable HTML app
      {
        path: 'dist/orbit-math.studyverse-app.html',
        content: compiledHtml,
      },
    ],
    { repoName: 'alice/multi-games' }
  );

  assert.equal(games.length, 4);

  const car = games.find((g) => g.repoPath === 'games/car-parking');
  assert.ok(car);
  assert.equal(car.kind, 'source_module');
  assert.equal(car.name, 'Car Parking');
  assert.equal(car.framework, 'vanilla');
  assert.equal(car.supportedType, 'multiple_choice');
  assert.equal(car.entryFile, 'src/main.js');
  assert.equal(car.files?.length, 2);

  const rocket = games.find((g) => g.repoPath === 'games/word-rocket');
  assert.ok(rocket);
  assert.equal(rocket.name, 'Word Rocket');
  assert.equal(rocket.framework, 'react');
  assert.equal(rocket.supportedType, 'fill_blank');
  assert.equal(rocket.detectionSource, 'game_manifest');

  const order = games.find((g) => g.repoPath === 'exports/order-sprint.json');
  assert.ok(order);
  assert.equal(order.name, 'Order Sprint');
  assert.equal(order.framework, 'web_components');
  assert.equal(order.supportedType, 'ordering');
  assert.equal(order.detectionSource, 'module_json');

  const orbit = games.find((g) => g.repoPath === 'dist/orbit-math.studyverse-app.html');
  assert.ok(orbit);
  assert.equal(orbit.kind, 'compiled_app');
  assert.equal(orbit.name, 'Orbit Math Blitz');
  assert.equal(orbit.framework, 'canvas2d');
  assert.equal(orbit.supportedType, 'short_answer');
});

test('discoverGamesInRepository honors root studyverse.repo.json manifest and supports single-game root repos', () => {
  const manifestGames = discoverGamesInRepository(
    [
      {
        path: 'studyverse.repo.json',
        content: JSON.stringify({
          games: [
            {
              path: 'alpha',
              name: 'Alpha Matching',
              framework: 'vanilla',
              supported_types: ['matching'],
              entry_file: 'src/index.js',
            },
          ],
        }),
      },
      {
        path: 'alpha/src/index.js',
        content:
          "export function renderGame(ctx) { ctx.submit({ kind: 'matching_pairs', pairs: [] }); }",
      },
    ],
    { repoName: 'team/repo' }
  );

  assert.equal(manifestGames.length, 1);
  assert.equal(manifestGames[0].name, 'Alpha Matching');
  assert.equal(manifestGames[0].supportedType, 'matching');
  assert.equal(manifestGames[0].entryFile, 'src/index.js');
  assert.equal(manifestGames[0].detectionSource, 'repo_manifest');

  const singleRootGames = discoverGamesInRepository(
    [
      {
        path: 'src/Game.jsx',
        content:
          "import React from 'react'; export function Game({ submit }) { return <div />; }",
      },
      {
        path: 'src/styles.css',
        content: '.box { display: flex; }',
      },
    ],
    { repoName: 'solo/flashcard-hero' }
  );

  assert.equal(singleRootGames.length, 1);
  assert.equal(singleRootGames[0].repoPath, '');
  assert.equal(singleRootGames[0].framework, 'react');
  assert.equal(singleRootGames[0].name, 'Flashcard Hero');
  assert.equal(singleRootGames[0].files?.length, 2);
});
