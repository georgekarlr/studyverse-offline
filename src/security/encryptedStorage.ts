// Device-local encryption. Never persist credentials in plaintext or export this vault.
const DB = 'studyverse_offline_auth_v1';
const STORE = 'vault';
const KEY = 'device-key';
type Envelope = { iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };
let database: Promise<IDBDatabase> | undefined;
function open() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Secure storage is blocked.'));
  });
}
async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? req.error ?? new Error('Secure storage failed.'));
  });
}
async function deviceKey(): Promise<CryptoKey> {
  const existing = await transaction('readonly', s => s.get(KEY)) as CryptoKey | undefined;
  if (existing) return existing;
  const candidate = await crypto.subtle.generateKey({name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
  // add, not put: concurrent tabs cannot replace an existing device key.
  try { await transaction('readwrite', s => s.add(candidate, KEY)); return candidate; }
  catch {
    const winner = await transaction('readonly', s => s.get(KEY)) as CryptoKey | undefined;
    if (winner) return winner;
    throw new Error('Unable to initialize secure storage.');
  }
}
const enc = new TextEncoder();
const aad = (name:string) => enc.encode(DB + ':' + name);
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn:()=>Promise<T>):Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(()=>undefined);
  return next;
}
export const encryptedStorage = {
  getItem(name:string):Promise<string|null> {
    return serial(async()=>{
      const record = await transaction('readonly',s=>s.get(name)) as Envelope | undefined;
      if (!record) return null;
      const plaintext = await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:aad(name)},await deviceKey(),record.ciphertext);
      return new TextDecoder().decode(plaintext);
    });
  },
  setItem(name:string,value:string):Promise<void> {
    return serial(async()=>{
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(name)},await deviceKey(),enc.encode(value));
      await transaction('readwrite',s=>s.put({iv,ciphertext},name));
    });
  },
  removeItem(name:string):Promise<void> {
    return serial(async()=>{await transaction('readwrite',s=>s.delete(name));});
  },
};

// An unprivileged generation marker prevents an old tab from restoring a
// verified entitlement after a different tab invalidates the account.
const EPOCH = 'access-generation';
export function accessGeneration():Promise<string> {
  return serial(async()=>{
    const existing = await transaction('readonly',s=>s.get(EPOCH)) as string|undefined;
    if(existing)return existing;
    const candidate=crypto.randomUUID();
    try{await transaction('readwrite',s=>s.add(candidate,EPOCH));return candidate;}
    catch{
      const winner=await transaction('readonly',s=>s.get(EPOCH)) as string|undefined;
      if(winner)return winner;
      throw new Error('Unable to initialize access generation.');
    }
  });
}
async function guardedMutation(generation:string|undefined, action:(store:IDBObjectStore)=>void):Promise<boolean>{
  const db=await open();
  return new Promise<boolean>((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
    let changed=false;
    const req=store.get(EPOCH);
    req.onsuccess=()=>{
      if(generation!==undefined&&req.result!==generation)return;
      action(store);changed=true;
    };
    tx.oncomplete=()=>resolve(changed);
    tx.onerror=tx.onabort=()=>reject(tx.error??new Error('Secure access update failed.'));
  });
}
export function setAccessRecord(name:string,value:string,generation:string):Promise<boolean>{
  return serial(async()=>{
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(name)},await deviceKey(),enc.encode(value));
    return guardedMutation(generation,s=>{s.put({iv,ciphertext},name);});
  });
}
export function invalidateAccessRecord(name:string,generation?:string):Promise<boolean>{
  return serial(()=>guardedMutation(generation,s=>{s.delete(name);s.put(crypto.randomUUID(),EPOCH);}));
}
