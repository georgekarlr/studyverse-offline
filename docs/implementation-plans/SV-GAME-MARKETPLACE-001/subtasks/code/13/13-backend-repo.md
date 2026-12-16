# 13 · Backend Worker

[Complete My Publications in each category](../../13-my-publications.md) · [Shared progress](../../README.md#progress)

[Offline](13-offline-repo.md) · [Backend](13-backend-repo.md) · [Supabase SQL](13-supabase-update.sql) · [Cloudflare](13-cloudflare.md)

[Full files for step 13](README.md) · [Configuration](../CLOUDFLARE.md) · [SQL order](../DATABASE.md)

**Target** [studyverse-hyperdrive-worker / stage-1](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/stage-1) · [Source snapshot 0ab933b](https://github.com/georgekarlr/studyverse-hyperdrive-worker/tree/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb)

Keep edit and deletion separate. The metadata path preserves the current runtime. Deletion must retain the cleanup journal and minimum ownership history.

## Existing code to reuse

These are source excerpts. Open each heading for the complete implementation and imports. Do not paste a second copy into the project.

### [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/publication-writes.ts#L129-L148)

```ts
export async function editGamePublicationMetadata(
  db: Client, identity: Identity | null, publicationId: string, expectedGeneration: number, input: unknown,
): Promise<{metadataGeneration: number}> {
  const id = requireUuid(publicationId);
  const generation = safeInteger(expectedGeneration, 1);
  const metadata = parseGamePublicationMetadata(input);
  requireFreeGamePublication(metadata);
  return withAccountTransaction(db, identity, async owner => {
    const p = await lockedPublication(db, owner, id);
    if (p.status !== 'published' || p.pricing_kind !== 'free' || safeInteger(p.metadata_generation,1) !== generation) conflict('Refresh this publication before editing it.');
    if (metadata.versionLabel !== p.version_label || metadata.releaseNotes !== p.release_notes) conflict('Version and release notes require a runtime submission.');
    const result = await db.query(`UPDATE studyverse_private.offline_game_publications SET title=$3,description=$4,tags=$5,
      youtube_video_id=$6,visibility=$7,metadata_generation=metadata_generation+1,updated_at=clock_timestamp()
      WHERE id=$1 AND creator_account_id=$2 RETURNING metadata_generation::text`,
      [id, owner, metadata.title, metadata.description, metadata.tags, metadata.youtubeVideoId, metadata.visibility]);
    return {metadataGeneration: safeInteger(result.rows[0].metadata_generation,1)};
  });
}

/** Internal evidence only: produced by the storage/format validator, never HTTP JSON. */
```

### [src/offline-game-marketplace/publication-writes.ts](https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/src/offline-game-marketplace/publication-writes.ts#L238-L271)

```ts
export async function deleteOwnGamePublication(db:Client,identity:Identity|null,publicationId:string):Promise<void>{
  const id=requireUuid(publicationId);
  return withAccountTransaction(db,identity,async owner=>{
    const p=await lockedPublication(db,owner,id);
    if(p.status==='deleted')return;
    if(p.pricing_kind!=='free')conflict('Paid publication deletion is not available.');
    const uploads=await db.query(`SELECT * FROM studyverse_private.offline_game_transfers
      WHERE publication_id=$1 AND creator_account_id=$2 AND account_id=$2
      AND operation IN ('publish','publish_update')
      AND status IN ('staging','paused','verifying','committing') FOR UPDATE`,[id,owner]);
    for(const s of uploads.rows){
      await db.query(`INSERT INTO studyverse_private.offline_game_cleanup
        (id,creator_account_id,publication_id,object_key,object_version,multipart_upload_id,
         object_bytes,reason,transfer_id,not_before)
        VALUES($1,$2,$3,$4,$5,$6,$7,'canceled',$8,clock_timestamp()+interval '2 minutes')`,
        [crypto.randomUUID(),owner,id,s.staging_object_key,s.completed_object_version,s.provider_upload_id,s.target_bytes,s.id]);
    }
    if(p.current_object_key){
      await db.query(`INSERT INTO studyverse_private.offline_game_cleanup
        (id,creator_account_id,publication_id,object_key,object_version,object_bytes,reason,not_before)
        VALUES($1,$2,$3,$4,$5,$6,'deleted',clock_timestamp()+interval '2 minutes')`,
        [crypto.randomUUID(),owner,id,p.current_object_key,p.current_object_version,p.current_bytes]);
    }
    await db.query(`UPDATE studyverse_private.offline_game_transfers SET status='canceled',
      net_reserved_bytes=0,staged_reserved_bytes=0,updated_at=clock_timestamp()
      WHERE publication_id=$1 AND creator_account_id=$2 AND account_id=$2
      AND operation IN ('publish','publish_update')
      AND status IN ('staging','paused','verifying','committing')`,[id,owner]);
    await db.query(`UPDATE studyverse_private.offline_game_publications SET status='deleted',
      current_revision=NULL,current_sha256=NULL,current_bytes=NULL,current_format=NULL,current_object_key=NULL,current_object_version=NULL,
      deleted_at=clock_timestamp(),updated_at=clock_timestamp(),metadata_generation=metadata_generation+1
      WHERE id=$1 AND creator_account_id=$2`,[id,owner]);
  });
}
```
