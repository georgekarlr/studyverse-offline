import { glbImageSources } from './glbImageSources.js';
import { jpegDimensions } from './jpegDimensions.js';

// Inject the native container hooks only for projects that declare GLB assets.
export const MODEL_RUNTIME = String.raw`
  const __jpegDimensions=(${jpegDimensions.toString()});
  const __glbImageSources=(${glbImageSources.toString()});
  // A different texture limit does not change rigid geometry. Ask the
  // native container parser for materials and images only, and give each
  // render its own references to the existing PlayCanvas meshes. Skins,
  // morph targets and specialized geometry still require a full parse.
  function __shareModelMeshes(asset,donor){
    const data=donor?.resource?.data, gltf=data?.gltf;
    if (!data?.renders?.length || gltf?.skins?.length || data.gsplats?.some(Boolean) ||
        !gltf?.meshes || !data.materials || data.renders.length!==gltf.meshes.length ||
        gltf.meshes.some(m=>m.primitives.some(p=>p.targets?.length)) ||
        data.renders.some(r=>!r.meshes?.length || r.meshes.some(m=>!m?.vertexBuffer))) return;
    // PlayCanvas appends flat materials for primitives without normals.
    // Match their native indices to authored materials, never by name.
    // If any mapping is ambiguous leave the complete parse to PlayCanvas.
    const count=gltf.materials?.length || 0;
    if (count>data.materials.length) return;
    const flat=Array(data.materials.length-count).fill(null);
    if (flat.length) {
      if (Object.keys(data.meshVariants).length) return;
      for (let i=0;i<data.renders.length;i++) {
        const meshes=data.renders[i].meshes, primitives=gltf.meshes[i].primitives;
        if (meshes.length!==primitives.length) return;
        for (let j=0;j<meshes.length;j++) {
          const index=data.meshDefaultMaterials[meshes[j].id];
          if (!(index>=count)) continue;
          // PlayCanvas generates one extra flat material for primitives
          // without an authored material. Keep it distinct from material 0.
          const source=primitives[j].material ?? -1;
          if (!data.materials[index]?.flatShading || source>=count ||
              (flat[index-count]!=null && flat[index-count]!==source)) return;
          flat[index-count]=source;
        }
      }
      if (flat.includes(null)) return;
    }
    // Take the references before parsing so the donor can unload immediately.
    const implicit=flat.indexOf(-1);
    const defaultFlat=implicit<0 ? null : data.materials[count+implicit].clone();
    const renders=data.renders.map(source=>{
      const render=new source.constructor();
      render.meshes=source.meshes.slice();
      return render;
    });
    const original=asset.options;
    const {meshDefaultMaterials,meshVariants}=data;
    asset.options={...original,skipMeshes:true,global:{postprocess(_gltf,result){
      for (const index of flat) {
        const material=index===-1 ? defaultFlat : result.materials[index].clone();
        material.flatShading=true;
        material.update();
        result.materials.push(material);
      }
      result.renders=renders;
      result.meshDefaultMaterials=meshDefaultMaterials;
      result.meshVariants=meshVariants;
    }}};
    return failed=>{
      asset.options=original;
      if (failed) {
        defaultFlat?.destroy();
        for (const render of renders) render.destroy();
      }
    };
  }

  // Use the guest's existing evictable byte budget for quality changes.
  // Never keep a second unbudgeted copy on the container or its unload hook.
  function __rememberModelBytes(group,revision,contents){
    const path=group.path, byteLength=contents.byteLength;
    if (group.edge<=1 || !byteLength || __underPressure || __inlineAssetStore.has(path) ||
        __cachedEncodedEntries.has(path) || __pendingUrlPromises.has(path) ||
        byteLength>__maxEncodedCacheBytes/2 || __cacheBytes+byteLength>__maxEncodedCacheBytes) return;
    __changeCache(__cachedEncodedEntries,path,{path,revision,byteLength,bytes:new Uint8Array(contents),model:group});
    __evictUnprotectedEncodedCache(path);
  }
  function __forgetModel(groups,base,group){
    if (group.live.size || group.pending || groups.get(base)!==group) return;
    groups.delete(base);
    const path=group.path;
    if (__cachedEncodedEntries.get(path)?.model===group && !__isPathProtected(path))
      __changeCache(__cachedEncodedEntries,path);
  }
  function __rememberModel(groups,base,group,size,asset){
    group.live.set(size,asset);
    groups.set(base,group);
    function forget(){
      asset.off('unload',forget);
      asset.off('remove',forget);
      if (group.live.get(size)===asset) group.live.delete(size);
      __forgetModel(groups,base,group);
    }
    asset.once('unload',forget);
    asset.once('remove',forget);
  }

  function __registeredModel(app,group,size){
    const asset=group?.live.get(size);
    if (asset?.loaded && asset.resource && app.assets.getByUrl(asset.file.url)===asset) return asset;
  }
  function __modelVariantUrl(base,group,limit){
    if (!group) return base;
    const size=Math.min(group.edge,limit);
    return size===group.first ? base : 'studyverse-model/'+size+'/'+base;
  }
  async function __loadModelVariant(app,clean,base,revision,opts,buffer){
    const state=__engineFor(app), {pc,loading}=state, registry=app.assets;
    const groups=state.modelGroups ??= new Map();
    let limit=Math.min(app.graphicsDevice.maxTextureSize || 8192,__textureLimit(opts));
    let group=groups.get(base);
    const size=group ? Math.min(group.edge,limit) : limit;
    const ready=__registeredModel(app,group,size);
    if (ready) return ready;
    // The first parse measures the largest source edge. Concurrent callers
    // share those bytes and only create another asset for a different result.
    const url=__modelVariantUrl(base,group,limit);
    const retiring=loading.get(url);
    if (retiring?.discard) {
      // The native loader still owns this URL. A late retry must not join a
      // container whose queued images have already been discarded.
      await __awaitEngineLoad(retiring.promise.catch(()=>{}),opts.signal);
      __checkAssetWork(opts.signal);
      return __loadModelVariant(app,clean,base,revision,opts,buffer);
    }
    const result=await __joinEngineLoad(loading,url,opts,async(controller,work)=>{
      const initial=!group;
      group ??= {path:clean,live:new Map(),pending:0,edge:0,first:0};
      group.pending++;
      try {
        const cached=__cachedEncodedEntries.get(clean);
        if (cached?.model===group && cached.revision===revision && !__isPathProtected(clean)) {
          cached.queue?.touch(cached);
          buffer=cached.bytes.buffer;
        }
        const contents=buffer || await __readAssetBuffer(clean,{
          signal:controller.signal,priority:opts.priority,revision,cache:false
        },true);
        if (controller.signal.aborted) throw Error('Asset request aborted.');
        // The first container has no size-specific registry key yet. If a
        // solitary caller lowered automatic quality during transport, avoid
        // decoding the discarded high-resolution images altogether. Never
        // increase the admission cost or change an explicit or shared load.
        if (initial && work.users===1 && opts.maxSize==null && !opts.original)
          limit=Math.min(limit,__textureLimit());
        const existing=registry.getByUrl(url);
        const asset=existing || new pc.Asset('container','container',{url,filename:clean});
        const dimensions={edge:0};
        const releaseMeshes=__shareModelMeshes(asset,group.live.values().next().value);
        const finishImages=__limitModelImages(app,asset,opts,work,limit,dimensions,group);
        await __loadNativeSource(registry,asset,contents,work,!existing,failed=>{
          finishImages?.(failed);
          releaseMeshes?.(failed);
        });
        if (initial) {
          group.edge=dimensions.edge;
          group.first=Math.min(limit,group.edge);
        }
        __rememberModelBytes(group,revision,contents);
        const selected=Math.min(limit,group.edge);
        __rememberModel(groups,base,group,selected,asset);
        return {asset,selected,edge:group.edge,buffer:initial ? contents : null};
      } finally {
        group.pending--;
        __forgetModel(groups,base,group);
      }
    });
    __checkAssetWork(opts.signal);
    return Math.min(limit,result.edge)===result.selected ? result.asset :
      __loadModelVariant(app,clean,base,revision,opts,result.buffer);
  }

  // Each native container owns its texture assets. Only immutable, original
  // pixels can have the same size across different model caps. Keep them
  // within this application's path + revision group, until the last unload.
  let __modelSequence=0;
  function __retainModelImage(sources,index,pixels,asset){
    pixels.refs++;
    asset.once('unload',()=>{
      if (--pixels.refs) return;
      if (sources.get(index)===pixels) sources.delete(index);
      pixels.image.close?.();
    });
  }
  function __modelImageSize(bytes,type){
    if (type==='image/jpeg') return __jpegDimensions(bytes,true) || {};
    if (bytes.byteLength<24) return {};
    const header=new DataView(bytes.buffer,bytes.byteOffset,24);
    return {width:header.getUint32(16),height:header.getUint32(20)};
  }
  function __limitModelImages(app,model,opts,work,limit,dimensions,group){
    if (model.options?.image) return;
    const original=model.options, registry=app.assets, state=__engineFor(app);
    const signal=work.controller.signal;
    let pending,children,documentData,gate,remaining,queue,unused;
    // PlayCanvas builds meshes after resolving buffer views, before awaiting
    // textures. Hold one view until all textures succeed. This
    // prevents unreachable vertex/index buffers on a first-load image error.
    function releaseGeometry(failed){
      if (failed) {
        options.skipMeshes=true;
        queue?.abort();
      }
      if (!gate) return;
      gate(null,null);
      gate=null;
    }
    work.cancelImages=()=>{
      work.discard=true;
      releaseGeometry(true);
    };
    function respond(job,error,asset){
      if (error) releaseGeometry(true);
      if (job.targets) {
        for (const {texture,done} of job.targets) {
          // Discarded slots have no resource for a second sampler to clone.
          // Only the abandoned parser's private document can take this path.
          if (unused && asset===unused) texture.sampler=undefined;
          done(null,job.index);
        }
      }
      job.done(error,asset);
    }
    function skip(job){
      unused ??= new state.pc.Asset('unused','texture');
      respond(job,null,unused);
    }
    function retain(job,asset,source){
      job.source=source;
      __retainModelImage(group.images,job.index,source,asset);
      children.add(asset);
    }
    function textureAsset(job){
      const name=(job.image.name || 'gltf-texture')+'-'+(++__modelSequence);
      const filename=name+(job.image.mimeType==='image/png'?'.png':'.jpg');
      return new state.pc.Asset(name,'texture',{url:'studyverse-image/'+__modelSequence,filename},{srgb:!!job.srgb});
    }
    function open(job,asset,source){
      const texture=__openTexture(registry,asset,source.image);
      retain(job,asset,source);
      __publishTexture(registry,asset,texture);
      respond(job,null,asset);
    }
    function reuse(job){
      const source=group.images.get(job.index);
      if (!source || source.edge>limit || signal.aborted) return false;
      open(job,textureAsset(job),source);
      return true;
    }
    async function decode(job,buffer){
      if (work.discard) return skip(job);
      if (reuse(job)) return;
      const view=documentData.bufferViews[job.image.bufferView], type=job.image.mimeType;
      const bytes=buffer.subarray(view.byteOffset||0,(view.byteOffset||0)+view.byteLength);
      const meta=__modelImageSize(bytes,type), asset=textureAsset(job);
      const bitmap=await __decodeBitmap(bytes,type,meta,limit,signal,__imageParser(app),asset);
      if (work.discard || signal.aborted || __assetDisposed || !app.graphicsDevice) {
        bitmap.close?.();
        return skip(job);
      }
      const actual=Math.max(bitmap.width,bitmap.height);
      const edge=Math.max(meta.width||0,meta.height||0,__textureSizes.get(meta)||0,actual);
      dimensions.edge=Math.max(dimensions.edge,edge);
      const source={image:bitmap,refs:0,edge};
      try {open(job,asset,source);}
      catch (error) {if (!job.source) bitmap.close?.();throw error;}
      if (edge===actual) group.images.set(job.index,source);
    }
    function loadImages(buffer){
      if (!pending) return;
      // Compare embedded payloads just once per live path and revision. Keep
      // only source indices and color roles, never the GLB or pixel bytes.
      const layout=group.layout ??= __glbImageSources(documentData,buffer);
      for (let i=0;i<layout.length;i++) {
        const job=pending[i], slot=layout[i];
        if (!job.targets) continue;
        job.srgb=slot.srgb;
        if (slot.source===i) continue;
        job.alias=pending[slot.source];
        job.alias.targets.push(...job.targets);
        job.targets=null;
      }
      for (let i=0;i<pending.length;i++){
        const job=pending[i];
        job.index=i;
        if (!job.targets || work.discard || signal.aborted) {skip(job);continue;}
        children ??= new Set();
        group.images ??= new Map();
        try {
          if (reuse(job)) continue;
        } catch (error) {respond(job,error);continue;}
        if (!queue) {
          queue=new AbortController();
          __trackPriority(queue,{signal,priority:opts.priority});
        }
        __queueBitmap({signal:queue.signal,priority:opts.priority},()=>decode(job,buffer)).catch(error=>{
          if (work.discard) skip(job);
          else respond(job,error);
        });
      }
    }
    // The native parser collects view, image and texture callbacks before
    // global.preprocess. Resolve the indices from that single parsed document.
    // Validated GLBs have one embedded binary chunk. Use its native byte
    // views directly. No second parse, image copy, name tags or add listener.
    const options=model.options={...original,buffer:{
      postprocess(description,buffer){loadImages(buffer);}
    },image:{
      processAsync(image,done){
        (pending ??= []).push({image,done});
      }
    },texture:{
      processAsync(texture,images,done){
        (pending[texture.source].targets ??= []).push({texture,done});
      },
      postprocess(texture,asset){
        const source=pending[texture.source];
        const job=source.alias || source;
        if (job.source && !children.has(asset)) retain(job,asset,job.source);
        if (!--remaining) releaseGeometry(false);
      }
    },global:{...original?.global,preprocess(gltf){
      original?.global?.preprocess?.(gltf);
      remaining=gltf.textures?.length || 0;
      if (!remaining) releaseGeometry(false);
      documentData=gltf;
    }}};
    if (!options.skipMeshes) options.bufferView={
      processAsync(view,buffers,done){
        // The image path reads the binary chunk independently. Any one
        // view can hold mesh creation, even if the first view is an image.
        if (gate || options.skipMeshes) done(null,null);
        else gate=done;
      }
    };
    return function(failed){
      work.cancelImages=null;
      model.options=original;
      if (failed) {
        releaseGeometry(true);
        if (children) for (const asset of children) {
          asset.unload();
          registry.remove(asset);
        }
      }
    };
  }
`;
