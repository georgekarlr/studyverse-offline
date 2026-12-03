import {IndexedDbPersistenceBackend,OfflineSqliteDatabase,LIBRARY_IDB_NAME,LIBRARY_IDB_VERSION} from './sqliteDatabase';
// Preserve the legacy snapshot and only copy it after explicit consent.
export async function openAccountWorkspace(owner:string){
  const backend=new IndexedDbPersistenceBackend('account:'+owner);
  if(!await backend.loadBytes()){
    const legacy=await new IndexedDbPersistenceBackend().loadBytes();
    if(legacy){
      const lock=await new Promise<IDBDatabase>((resolve,reject)=>{
        const req=indexedDB.open(LIBRARY_IDB_NAME,LIBRARY_IDB_VERSION);
        req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};req.onerror=()=>reject(req.error);
      });
      try{
        const claimed=await new Promise<boolean>((resolve,reject)=>{
          const req=lock.transaction('database','readonly').objectStore('database').get('legacy_claimed');
          req.onsuccess=()=>resolve(Boolean(req.result));req.onerror=()=>reject(req.error);
        });
        if(!claimed&&window.confirm('Import the existing device library into this StudyVerse account? The original library will be preserved.')){
          await new Promise<void>((resolve,reject)=>{
            const tx=lock.transaction('database','readwrite'),store=tx.objectStore('database');
            const req=store.get('legacy_claimed');
            req.onsuccess=()=>{
              if(req.result)return;
              const target=store.get('account:'+owner);
              target.onsuccess=()=>{
                if(target.result)return;
                store.put(legacy,'account:'+owner);
                store.put(owner,'legacy_claimed');
              };
            };
            tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error);
          });
        }
      }finally{lock.close();}
    }
  }
  return OfflineSqliteDatabase.open({backend});
}
