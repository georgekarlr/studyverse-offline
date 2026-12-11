import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WorkerInstallGate} from '../../src/pwa/updateManager.ts';

test('automatic retries are shared across tabs and reloads for the same build',()=>{
  const values=new Map();
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>values.get(key)??null,
    setItem:(key,value)=>values.set(key,value),
    removeItem:key=>values.delete(key),
  }});
  try{
    const tabA=new WorkerInstallGate();
    const tabB=new WorkerInstallGate();
    assert.equal(tabA.reserve('build-a',false,1000),true);
    assert.equal(tabB.reserve('build-a',false,1001),false);
    assert.equal(tabB.reserve('build-a',false,61000),true);
    assert.equal(tabA.reserve('build-a',false,120000),false);
    // Explicit retries and new deployments bypass the previous delay.
    assert.equal(tabA.reserve('build-a',true,120001),true);
    assert.equal(tabB.reserve('build-b',false,120002),true);
    // Verifying an older active worker must not clear the newer build's gate.
    tabA.verified('build-a');
    assert.equal(tabB.reserve('build-b',false,120003),false);
    tabA.verified('build-b');
    assert.equal(tabB.reserve('build-b',false,120004),true);
  }finally{
    if(old)Object.defineProperty(globalThis,'localStorage',old);
    else delete globalThis.localStorage;
  }
});
