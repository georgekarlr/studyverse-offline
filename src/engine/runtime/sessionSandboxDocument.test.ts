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
  assert.throws(()=>buildSessionSandboxDocument({...source,framework:'react'},'t'),/Vanilla/);
  assert.throws(()=>buildSessionSandboxDocument({...source,files:[source.files[0]]},'t'),/diagnostics/);
  assert.throws(()=>buildSessionSandboxDocument({...source,files:[...source.files,{path:'src/unsafe.css',content:'/* </style > */'}]},'t'),/inline/);
});
