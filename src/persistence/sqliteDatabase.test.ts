import assert from 'node:assert/strict';
import test from 'node:test';
import { OfflineSqliteDatabase, MemoryPersistenceBackend, LocalLibraryConflictError } from './sqliteDatabase';
import { StudyRepository } from './repository';

const key = 'durability_probe';
function title(db: OfflineSqliteDatabase): string {
  return String(db.raw.exec("SELECT theme FROM user_preferences WHERE id = 1")[0].values[0][0]);
}
function change(db: OfflineSqliteDatabase, value: string): Promise<void> {
  return db.runInTransaction(raw => { raw.run('UPDATE user_preferences SET theme = ? WHERE id = 1', [value]); });
}

test('failed persistence preserves the live database and the reopened durable snapshot', async () => {
  class Backend extends MemoryPersistenceBackend {
    fail=false;
    override async compareAndSwapBytes(expected:Uint8Array|null,bytes:Uint8Array) {
      if(this.fail) throw new Error('Simulated quota failure');
      return super.compareAndSwapBytes(expected,bytes);
    }
  }
  const backend=new Backend();
  const db=await OfflineSqliteDatabase.open({backend});
  const before=title(db);
  backend.fail=true;
  await assert.rejects(()=>change(db,'light'),/quota failure/i);
  assert.equal(title(db),before);
  const reopened=await OfflineSqliteDatabase.open({backend});
  assert.equal(title(reopened),before);
  reopened.close();
  backend.fail=false;
  await change(db,'light');
  assert.equal(title(db),'light');
  db.close();
});

test('pending writes are not visible and writes in one workspace serialize', async () => {
  let release!:()=>void;
  let entered!:()=>void;
  const gate=new Promise<void>(r=>{release=r;});
  const started=new Promise<void>(r=>{entered=r;});
  class Backend extends MemoryPersistenceBackend {
    hold=false;
    override async compareAndSwapBytes(expected:Uint8Array|null,bytes:Uint8Array) {
      if(this.hold){this.hold=false;entered();await gate;}
      return super.compareAndSwapBytes(expected,bytes);
    }
  }
  const backend=new Backend();
  const db=await OfflineSqliteDatabase.open({backend});
  const before=title(db);
  backend.hold=true;
  const first=change(db,'light');
  await started;
  const second=db.runInTransaction(raw=>{
    assert.equal(raw.exec('SELECT theme FROM user_preferences WHERE id = 1')[0].values[0][0],'light');
    raw.run("UPDATE user_preferences SET theme = 'dark' WHERE id = 1");
  });
  assert.equal(title(db),before);
  release();
  await Promise.all([first,second]);
  assert.equal(title(db),'dark');
  db.close();
});

test('stale open workspace cannot overwrite another workspace durable commit', async () => {
  const backend=new MemoryPersistenceBackend();
  const a=await OfflineSqliteDatabase.open({backend});
  const b=await OfflineSqliteDatabase.open({backend});
  await change(a,'light');
  await assert.rejects(()=>change(b,'dark'),LocalLibraryConflictError);
  const reopened=await OfflineSqliteDatabase.open({backend});
  assert.equal(title(reopened),'light');
  a.close();b.close();reopened.close();
});

test('simultaneous empty database opens retry without replacing a winner', async () => {
  const backend=new MemoryPersistenceBackend();
  const [a,b]=await Promise.all([OfflineSqliteDatabase.open({backend}),OfflineSqliteDatabase.open({backend})]);
  assert.deepEqual(a.raw.exec('SELECT * FROM schema_migrations ORDER BY id'),b.raw.exec('SELECT * FROM schema_migrations ORDER BY id'));
  a.close();b.close();
});

test('callback failure and foreign keys remain enforced after successful exports', async () => {
  const db=await OfflineSqliteDatabase.open({backend:new MemoryPersistenceBackend()});
  await db.runInTransaction(raw=>{
    raw.run('CREATE TABLE probe_parent (id TEXT PRIMARY KEY); CREATE TABLE probe_child (id TEXT PRIMARY KEY, parent TEXT REFERENCES probe_parent(id))');
  });
  await assert.rejects(()=>db.runInTransaction(raw=>{raw.run('INSERT INTO probe_child VALUES (?,?)',[key,'missing']);}),/FOREIGN KEY/i);
  await assert.rejects(()=>db.runInTransaction(raw=>{raw.run('INSERT INTO probe_parent VALUES (?)',[key]);throw Error('cancelled');}),/cancelled/i);
  assert.equal(db.raw.exec('SELECT COUNT(*) FROM probe_parent')[0].values[0][0],0);
  assert.equal(db.raw.exec('PRAGMA foreign_keys')[0].values[0][0],1);
  db.close();
});

test('repository backup restore failure preserves prior library and progress', async () => {
  class Backend extends MemoryPersistenceBackend {
    fail=false;
    override async compareAndSwapBytes(expected:Uint8Array|null,bytes:Uint8Array) {
      if(this.fail) throw new Error('Simulated durable failure');
      return super.compareAndSwapBytes(expected,bytes);
    }
  }
  const backend=new Backend();
  const db=await OfflineSqliteDatabase.open({backend});
  const repo=new StudyRepository(db);
  await repo.ensureBuiltinGameModules();
  const before=repo.exportFullBackup();
  backend.fail=true;
  await assert.rejects(()=>repo.restoreFullBackup({...before,preferences:{...before.preferences,theme:'light'}}),/durable failure/i);
  const reopened=await OfflineSqliteDatabase.open({backend});
  assert.deepEqual(repo.getPreferences(),before.preferences);
  assert.deepEqual(new StudyRepository(reopened).getPreferences(),before.preferences);
  db.close();reopened.close();
});
