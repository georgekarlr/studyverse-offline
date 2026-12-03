import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import { GAME_FRAMEWORKS } from './frameworkCompiler';
import {
  buildMultiFileSandboxSrcDoc,
  generateModuleStarterFiles,
  normalizeFilePath,
  resolveModulePath,
  transformModuleImportsAndExports,
  validateProjectFiles,
} from './multiFileBundler';

test('normalizeFilePath and resolveModulePath handle relative paths and implicit extensions', () => {
  assert.equal(normalizeFilePath('./src//utils/../helpers.js'), 'src/helpers.js');

  const available = new Set([
    'src/Game.jsx',
    'src/helpers.js',
    'src/styles.css',
    'src/config.json',
    'src/ui/Button.jsx',
  ]);

  assert.equal(resolveModulePath('src/Game.jsx', './helpers', available), 'src/helpers.js');
  assert.equal(resolveModulePath('src/Game.jsx', './ui/Button', available), 'src/ui/Button.jsx');
  assert.equal(resolveModulePath('src/ui/Button.jsx', '../config.json', available), 'src/config.json');
  assert.equal(resolveModulePath('src/Game.jsx', 'react', available), '__builtin:react');
  assert.equal(resolveModulePath('src/Game.jsx', './missing.js', available), null);
});

test('transformModuleImportsAndExports rewrites default, named, CSS, JSON, and namespace imports cleanly', () => {
  const available = new Set(['src/Game.jsx', 'src/helpers.js', 'src/styles.css', 'src/config.json']);
  const source = `
    import React, { useState } from 'react';
    import './styles.css';
    import config from './config.json';
    import { formatOptionText, getTheme as readTheme } from './helpers.js';
    import * as Helpers from './helpers';

    export const version = 1;
    export default function Game({ item }) {
      const t = readTheme();
      return formatOptionText(config.accentColor + t.accent, 0);
    }
  `;

  const result = transformModuleImportsAndExports(source, 'src/Game.jsx', available);
  assert.equal(result.unresolvedImports.length, 0);
  assert.ok(result.code.includes('__require("__builtin:react")'));
  assert.ok(result.code.includes('__require("src/styles.css")'));
  assert.ok(result.code.includes('__require("src/config.json")'));
  assert.ok(result.code.includes('__require("src/helpers.js")'));
  assert.ok(result.code.includes('exports.version = version;'));
  assert.ok(result.code.includes('exports.default = Game;'));
});

test('validateProjectFiles detects JSON syntax errors, unresolved imports, and JS syntax errors', () => {
  const cleanStarter = generateModuleStarterFiles('react', 'multiple_choice');
  const cleanDiags = validateProjectFiles('react', cleanStarter.files, cleanStarter.entryFile);
  assert.deepEqual(cleanDiags, []);

  const brokenFiles = [
    {
      path: 'src/Game.jsx',
      content: `import { nope } from './doesNotExist.js';\nexport default function Game() { return <div>ok</div>; }`,
    },
    {
      path: 'src/config.json',
      content: `{ "badJson": `,
    },
  ];

  const diags = validateProjectFiles('react', brokenFiles, 'src/Game.jsx');
  assert.equal(diags.length, 2);
  assert.ok(diags.some((d) => d.filePath === 'src/Game.jsx' && d.message.includes('doesNotExist')));
  assert.ok(diags.some((d) => d.filePath === 'src/config.json' && d.message.includes('JSON syntax error')));
});

test('generateModuleStarterFiles & buildMultiFileSandboxSrcDoc compile all 4 frameworks x 8 types offline', () => {
  for (const fw of GAME_FRAMEWORKS) {
    for (const sampleItem of CANONICAL_SEED_FIXTURE.items) {
      const starter = generateModuleStarterFiles(fw.id, sampleItem.item_type);
      assert.equal(starter.files.length, 4);
      assert.ok(starter.files.some((f) => f.path === 'src/helpers.js'));
      assert.ok(starter.files.some((f) => f.path === 'src/styles.css'));
      assert.ok(starter.files.some((f) => f.path === 'src/config.json'));

      const diags = validateProjectFiles(fw.id, starter.files, starter.entryFile);
      assert.deepEqual(diags, [], `Unexpected diagnostics for ${fw.id} + ${sampleItem.item_type}`);

      const html = buildMultiFileSandboxSrcDoc({
        framework: fw.id,
        files: starter.files,
        entryFile: starter.entryFile,
        sourceCode: starter.files[0].content,
        publicItemPayload: { item_type: sampleItem.item_type, content: sampleItem.content },
        token: 'tok_multi_test',
      });

      assert.ok(html.includes('STUDYVERSE_CONSOLE'));
      assert.ok(html.includes('STUDYVERSE_SUBMIT'));
      assert.ok(html.includes('data-file="src/styles.css"'));
      assert.ok(html.includes('"src/helpers.js": function'));
      assert.ok(html.includes('"src/config.json": function'));
      assert.equal(/<script\s+[^>]*src\s*=/i.test(html), false);
      assert.equal(html.includes('answer_key'), false);
    }
  }
});

test('buildMultiFileSandboxSrcDoc bundles deep 4-level nested folder imports cleanly', () => {
  const files = [
    {
      path: 'src/Game.jsx',
      content: `import React from 'react';
import { getHudLabel } from './game/entities/player/hud.js';
export default function Game({ item, submit }) {
  return <button onClick={() => submit({ kind: 'flashcard', reviewed: true })}>{getHudLabel()}</button>;
}`,
    },
    {
      path: 'src/game/entities/player/hud.js',
      content: `import config from '../../../config.json';
import { prefix } from '../../shared/format.js';
export function getHudLabel() {
  return prefix(config.tag);
}`,
    },
    {
      path: 'src/game/shared/format.js',
      content: `export function prefix(val) { return 'NESTED:' + val; }`,
    },
    {
      path: 'src/config.json',
      content: `{ "tag": "LEVEL4" }`,
    },
  ];

  const diags = validateProjectFiles('react', files, 'src/Game.jsx');
  assert.deepEqual(diags, []);

  const html = buildMultiFileSandboxSrcDoc({
    framework: 'react',
    files,
    entryFile: 'src/Game.jsx',
    sourceCode: files[0].content,
    publicItemPayload: { item_type: 'flashcard', content: { front: 'A', back: 'B' } },
    token: 'tok_deep_nest',
  });
  assert.ok(html.includes('"src/game/entities/player/hud.js": function'));
  assert.ok(html.includes('"src/game/shared/format.js": function'));
  assert.ok(html.includes('__require("src/config.json")'));
  assert.ok(html.includes('__require("src/game/shared/format.js")'));
});



test('local HTML Matching SDK validates complete unique offered pairs and preserves Multiple Choice', async () => {
  const { LOCAL_HTML_PROPOSAL_DECODER } = await import('./localHtmlModuleSdk');
  const decode = new Function('return (' + LOCAL_HTML_PROPOSAL_DECODER + ')')();
  const item = {id:'item',item_type:'matching',content:{left:[{id:'l1'},{id:'l2'}],right:[{id:'r1'},{id:'r2'},{id:'extra'}]}};
  const valid = [{left:'l1',right:'r2'},{left:'l2',right:'r1'}];
  const proposal = (pairs: unknown) => ({item_id:'item',response:{pairs}});
  assert.deepEqual(decode(item,proposal(valid)),{kind:'matching_pairs',pairs:valid});
  for(const invalid of [[],[{left:'l1',right:'r1'}],[{left:'l1',right:'r1'},{left:'l1',right:'r2'}],[{left:'l1',right:'r1'},{left:'l2',right:'r1'}],[{left:'l1',right:'unknown'},{left:'l2',right:'r1'}]]) assert.throws(()=>decode(item,proposal(invalid)));
  assert.throws(()=>decode(item,{...proposal(valid),item_id:'other'}));
  assert.deepEqual(decode({id:'mc',item_type:'multiple_choice',content:{options:[{id:'a'}]}},{item_id:'mc',response:{value:'a'}}),{kind:'single_choice',choiceId:'a'});
  const html = buildMultiFileSandboxSrcDoc({framework:'vanilla',files:[{path:'index.html',content:'<html><body><main></main><script type="module" src="./main.js"></script></body></html>'},{path:'main.js',content:'console.log("Matching");'}],entryFile:'index.html',sourceCode:'',publicItemPayload:item,token:'matching-test'});
  assert.ok(html.includes('window.GameSDK'));
  assert.ok(html.includes('Invalid Matching answer proposal.'));
  assert.ok(html.includes('Answer already submitted.'));
  assert.equal(html.includes('answer_key'),false);
});

test('all seven types use the same sandbox and host answer contract', async () => {
  const {LOCAL_HTML_PROPOSAL_DECODER,normalizeGameAnswer,normalizeModuleProposal,projectPublicGameItem}=await import('./localHtmlModuleSdk');
  const decode=new Function('return ('+LOCAL_HTML_PROPOSAL_DECODER+')')();
  const cases=[
    ['flashcard',{front:'Q',back:'A'},{kind:'flashcard',reviewed:true},{kind:'flashcard',reviewed:false}],
    ['multiple_choice',{options:[{id:'a'},{id:'b'}]},{kind:'single_choice',choiceId:'a'},{kind:'single_choice',choiceId:'x'}],
    ['multiple_select',{options:[{id:'a'},{id:'b'}]},{kind:'multiple_select',choiceIds:['a','b']},{kind:'multiple_select',choiceIds:['a','a']}],
    ['short_answer',{question:'Q'},{kind:'exact_text',answers:['A']},{kind:'exact_text',answers:[' ']}],
    ['fill_blank',{blanks:[{},{}]},{kind:'exact_text',answers:['A','B']},{kind:'exact_text',answers:['A']}],
    ['matching',{left:[{id:'l'}],right:[{id:'r'}]},{kind:'matching_pairs',pairs:[{left:'l',right:'r'}]},{kind:'matching_pairs',pairs:[{left:'l',right:'x'}]}],
    ['ordering',{choices:[{id:'a'},{id:'b'}]},{kind:'sequence_order',order:['b','a']},{kind:'sequence_order',order:['a','a']}],
  ] as const;
  for(const [item_type,content,good,bad] of cases){
    const item={id:'test',item_type,content};
    assert.deepEqual(normalizeGameAnswer(item,good),good);
    assert.deepEqual(normalizeModuleProposal(item,{item_id:'test',response:good}),good);
    assert.deepEqual(decode(item,{item_id:'test',response:good}),good);
    assert.throws(()=>normalizeGameAnswer(item,bad));
    assert.throws(()=>decode(item,{item_id:'test',response:bad}));
    assert.throws(()=>decode(item,{item_id:'wrong',response:good}));
  }
  for(const item_type of ['math_numeric','connect_dots'])assert.throws(()=>normalizeGameAnswer({item_type,content:{}},{kind:'exact_text',answers:['2']}));
  const privateItem={item_type:'multiple_choice',content:{question:'Q',options:[{id:'a',text:'A',correct:true}],private:'hidden'},answer_key:{grading_policy:'auto',evaluator:{strategy:'single_choice',correct_choice_id:'a'}}} as const;
  const projection=projectPublicGameItem(privateItem as any);
  assert.equal(JSON.stringify(projection).includes('answer_key'),false);
  assert.equal(JSON.stringify(projection).includes('private'),false);
  assert.equal(JSON.stringify(projection).includes('correct'),false);
});
