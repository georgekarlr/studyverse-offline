import test from 'node:test';
import assert from 'node:assert/strict';
import {commitSessionRecovery,SessionWriteError} from '../../src/persistence/sessionRecoveryCommit.ts';
import {writeOwnedSessionRecovery} from '../../src/persistence/sessionRecoveryWorkerClient.ts';
import {restoreSessionQueues,sessionQueueKey} from '../../src/persistence/sessionRecoveryQueues.ts';
import {immutableSessionQueue} from '../../src/engine/runtime/immutableSessionQueue.ts';

// A deterministic IDB transaction test double: cloned reads, request callbacks,
// atomic commit/abort. Real browser/worker integration must also be tested.
test('compact session checkpoint writes preserve revision, queue and rollback contracts',async()=>{
  const previous=globalThis.indexedDB;let rows=new Map(),sideWrites=0;
  globalThis.indexedDB={open(){const req={result:{objectStoreNames:{contains:()=>true},close(){},transaction(){
    const draft=new Map(rows);const tx={error:null,aborted:false,objectStore(){return {get:key=>read(draft.get(key)),getKey:key=>read(draft.has(key)?key:undefined),put(value){draft.set(value.key,structuredClone(value));if(value.key.startsWith('::session-queues::'))sideWrites++;},delete(key){draft.delete(key);}}},abort(){tx.aborted=true;queueMicrotask(()=>tx.onabort?.())}};
    let count=0;function read(value){count++;const rq={readyState:'pending',result:undefined};queueMicrotask(()=>{if(tx.aborted)return;rq.readyState='done';rq.result=structuredClone(value);rq.onsuccess?.();if(--count===0&&!tx.aborted){rows=draft;queueMicrotask(()=>tx.oncomplete?.());}});return rq;}return tx;
  }}};queueMicrotask(()=>req.onsuccess?.());return req;}};
  try{
    const key='owner::session_study::run',base={key,ownerId:'owner',activityId:'run',schemaVersion:1};
    const configQueue=immutableSessionQueue(Array.from({length:120},(_,i)=>({queueKey:'q'+i,title:'学習 😀 '+i,prompt:'abcdefgh'.repeat(40)}))),controllerQueue=immutableSessionQueue([...configQueue].reverse());
    const state=n=>({round:1,config:{queue:configQueue,shuffle:true},controllerSnapshot:{queue:controllerQueue,answers:{q0:n},revision:n},savedToLedger:false});
    const first=await writeOwnedSessionRecovery({...base,expectedRevision:0,state:state(1)});assert.equal(first.revision,1);assert.equal(first.queue.ref.length,64);
    const second=await writeOwnedSessionRecovery({...base,expectedRevision:1,state:state(2)});assert.equal(second.revision,2);assert.equal(sideWrites,1);
    const row=rows.get(key),side=rows.get(sessionQueueKey(key));assert.equal(row.state.config.queue,undefined);assert.equal(row.state.controllerSnapshot.queue,undefined);assert.deepEqual(restoreSessionQueues(row.state,side,key,row.sessionQueueRef),state(2));
    const thirdRequest={...base,expectedRevision:2,state:state(3),writeId:'lost-reply'};
    assert.equal((await commitSessionRecovery(thirdRequest)).revision,3);assert.equal((await commitSessionRecovery(thirdRequest)).revision,3);
    await assert.rejects(commitSessionRecovery({...base,expectedRevision:1,state:state(4),writeId:'stale'}),e=>e instanceof SessionWriteError&&e.code==='conflict'&&e.actualRevision===3);
    await assert.rejects(commitSessionRecovery({...base,expectedRevision:3,state:{...state(4),extra:'x'.repeat(11*1024*1024)},writeId:'too-big'}),e=>e.code==='invalid');assert.equal(rows.get(key).revision,3);
    rows.delete(sessionQueueKey(key));assert.equal((await writeOwnedSessionRecovery({...base,expectedRevision:3,state:state(4)})).revision,4);assert.equal(rows.get(sessionQueueKey(key)).ref,first.queue.ref);
    const legacyKey='owner::session_study::legacy';rows.set(legacyKey,{key:legacyKey,checkpointId:legacyKey,ownerId:'owner',activityId:'legacy',activityType:'session_study',schemaVersion:1,revision:7,updatedAt:Date.now(),state:state(1)});assert.equal((await commitSessionRecovery({...base,key:legacyKey,activityId:'legacy',expectedRevision:7,state:state(5),writeId:'legacy'})).revision,8);
    const deletedKey='owner::session_study::deleted';rows.set('::revision-floor::'+deletedKey,{key:'::revision-floor::'+deletedKey,floor:10});assert.equal((await commitSessionRecovery({...base,key:deletedKey,activityId:'deleted',expectedRevision:0,state:state(1),writeId:'recreated'})).revision,11);
  }finally{if(previous===undefined)delete globalThis.indexedDB;else globalThis.indexedDB=previous;}
});
