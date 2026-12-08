import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSessionSandboxDocument} from './sessionSandboxDocument';
import {SANDBOX_CSP_POLICY} from './sandboxPolicy';
const source={framework:'vanilla' as const,entryFile:'src/main.js',sourceCode:'',files:[
  {path:'src/main.js',content:"import {label} from './label.js'; export function renderSession(ctx){ctx.container.textContent=label;return ctx.subscribe(s=>{ctx.container.dataset.index=String(s.index);});}"},
  {path:'src/label.js',content:"export const label='Session';"},
]};
test('session document uses the shared compiler, early CSP and a separate persistent session entry',()=>{
  const html=buildSessionSandboxDocument(source,'token</script>');
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.indexOf(SANDBOX_CSP_POLICY)<html.indexOf('<script>'));
  assert.match(html,/renderSession/);
  assert.match(html,/STUDYVERSE_SESSION_READY/);
  assert.match(html,/STUDYVERSE_SESSION_DISPOSED/);
  assert.doesNotMatch(html,/token<\/script>|answer_key|src\/main\.js|STUDYVERSE_SUBMIT['"]/);
});
test('session document rejects unsupported frameworks, unresolved imports and raw-text injection',()=>{
  assert.throws(()=>buildSessionSandboxDocument({...source,framework:'unsupported' as typeof source.framework},'t'),/Unsupported session runtime/);
  assert.throws(()=>buildSessionSandboxDocument({...source,files:[source.files[0]]},'t'),/diagnostics/);
  assert.throws(()=>buildSessionSandboxDocument({...source,files:[...source.files,{path:'src/unsafe.css',content:'/* </style > */'}]},'t'),/inline/);
});

test('React candidate uses a named session component and one isolated local React root',()=>{
  const html=buildSessionSandboxDocument({framework:'react',entryFile:'src/SessionGame.jsx',sourceCode:"import React from 'react'; export function SessionGame({state}){return <p>{state.index}</p>;}"},'token');
  assert.match(html,/window\.ReactDOM/);
  assert.match(html,/entry\.SessionGame/);
  assert.match(html,/root\.unmount/);
  assert.ok(html.indexOf(SANDBOX_CSP_POLICY)<html.indexOf('<script>'));
  assert.doesNotMatch(html,/src\/SessionGame\.jsx|answer_key/);
});


test('Canvas 2D candidate adds bounded persistent guest capabilities without legacy item grading',()=>{
  const html=buildSessionSandboxDocument({framework:'canvas2d',sourceCode:'export function renderSession(ctx){ctx.onFrame(()=>ctx.g.fillRect(0,0,4,4));}'},'t');
  assert.match(html,/createSessionCanvas/);
  assert.match(html,/4194304/);
  assert.match(html,/canvasRuntime\?\.dispose/);
  assert.match(html,/cancelAnimationFrame/);
  assert.match(html,/ResizeObserver/);
  assert.doesNotMatch(html,/answer_key|STUDYVERSE_SUBMIT['"]/);
  assert.ok(html.indexOf(SANDBOX_CSP_POLICY)<html.indexOf('<script>'));
});

test('Web Components candidate uses a named persistent element with SDK assigned before connection',()=>{
  const html=buildSessionSandboxDocument({framework:'web_components',sourceCode:'export class StudySessionElement extends HTMLElement {connectedCallback(){this.attachShadow({mode:"open"});}}'},'t');
  assert.match(html,/entry\.StudySessionElement/);
  assert.match(html,/customElements\.define/);
  assert.ok(html.indexOf("Object.defineProperty(element,'ctx'")<html.indexOf('container.append(element)'));
  assert.match(html,/return \(\)=>element\.remove\(\)/);
  assert.ok(html.indexOf(SANDBOX_CSP_POLICY)<html.indexOf('<script>'));
  assert.doesNotMatch(html,/answer_key|STUDYVERSE_SUBMIT['"]/);
});

test('Vanilla session sandbox injects project-local StudyVerseAssets API and disposal without embedding binaries',()=>{
  const vanilla=buildSessionSandboxDocument(source,'t');
  assert.match(vanilla,/Object\.defineProperty\(window,'StudyVerseAssets'/);
  assert.match(vanilla,/STUDYVERSE_SESSION_ASSETS/);
  assert.match(vanilla,/disposeSessionAssets\(\)/);
  assert.match(vanilla,/getModelData/);
  assert.match(vanilla,/getGlbBytes/);
  assert.ok(vanilla.indexOf(SANDBOX_CSP_POLICY)<vanilla.indexOf('<script>'));
  assert.doesNotMatch(vanilla,/"dataBase64"|iVBORw0KGgo/);

  for(const fw of ['react','canvas2d','web_components'] as const){
    const code=fw==='react'?'export function SessionGame(){return null;}':fw==='canvas2d'?'export function renderSession(){}':'export class StudySessionElement extends HTMLElement{}';
    const other=buildSessionSandboxDocument({framework:fw,sourceCode:code},'t');
    assert.doesNotMatch(other,/Object\.defineProperty\(window,'StudyVerseAssets'/);
    assert.doesNotMatch(other,/disposeSessionAssets\(\)/);
  }
});

