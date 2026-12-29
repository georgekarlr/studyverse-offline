import { jpegDimensions } from './jpegDimensions.js';

// Inject the native container hooks only for projects that declare GLB assets.
export const MODEL_RUNTIME = String.raw`
  const __jpegDimensions=(${jpegDimensions.toString()});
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
          const source=primitives[j].material;
          if (!data.materials[index]?.flatShading || source==null || source>=count ||
              (flat[index-count]!=null && flat[index-count]!==source)) return;
          flat[index-count]=source;
        }
      }
      if (flat.includes(null)) return;
    }
    // Take the references before parsing so the donor can unload immediately.
    const renders=data.renders.map(source=>{
      const render=new source.constructor();
      render.meshes=source.meshes.slice();
      return render;
    });
    const original=asset.options;
    const {meshDefaultMaterials,meshVariants}=data;
    asset.options={...original,skipMeshes:true,global:{postprocess(_gltf,result){
      for (const index of flat) {
        const material=result.materials[index].clone();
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
      if (failed) for (const render of renders) render.destroy();
    };
  }

  function __rememberModel(groups,base,group,size,asset){
    group.live.set(size,asset);
    groups.set(base,group);
    function forget(){
      asset.off('unload',forget);
      asset.off('remove',forget);
      if (group.live.get(size)===asset) group.live.delete(size);
      if (!group.live.size && !group.pending && groups.get(base)===group) groups.delete(base);
    }
    asset.once('unload',forget);
    asset.once('remove',forget);
  }

  async function __loadModelVariant(app,clean,base,revision,opts,buffer){
    const state=__engineFor(app), {pc,loading}=state, registry=app.assets;
    const groups=state.modelGroups ??= new Map();
    const limit=Math.min(app.graphicsDevice.maxTextureSize || 8192,__textureLimit(opts));
    let group=groups.get(base);
    const size=group ? Math.min(group.edge,limit) : limit;
    const ready=group?.live.get(size);
    if (ready?.loaded && ready.resource) return ready;
    // The first parse measures the largest source edge. Concurrent callers
    // share those bytes and only create another asset for a different result.
    const url=group && size!==group.first ? 'studyverse-model/'+size+'/'+base : base;
    const result=await __joinEngineLoad(loading,url,opts,async(controller,work)=>{
      const initial=!group;
      group ??= {live:new Map(),pending:0,edge:0,first:0};
      group.pending++;
      try {
        const contents=buffer || await __readAssetBuffer(clean,{
          signal:controller.signal,priority:opts.priority,revision,cache:false
        },true);
        if (controller.signal.aborted) throw Error('Asset request aborted.');
        const existing=registry.getByUrl(url);
        const asset=existing || new pc.Asset('container','container',{url,filename:clean});
        const dimensions={edge:0};
        const releaseMeshes=__shareModelMeshes(asset,group.live.values().next().value);
        const finishImages=__limitModelImages(app,asset,opts,controller.signal,limit,dimensions,group);
        await __loadNativeSource(registry,asset,contents,work,!existing,failed=>{
          finishImages?.(failed);
          releaseMeshes?.(failed);
        });
        if (initial) {
          group.edge=dimensions.edge;
          group.first=Math.min(limit,group.edge);
        }
        const selected=Math.min(limit,group.edge);
        __rememberModel(groups,base,group,selected,asset);
        return {asset,selected,edge:group.edge,buffer:initial ? contents : null};
      } finally {
        group.pending--;
        if (!group.pending && !group.live.size && groups.get(base)===group) groups.delete(base);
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
    if (type==='image/jpeg') return __jpegDimensions(new Uint8Array(bytes),true) || {};
    if (bytes.byteLength<24) return {};
    const header=new DataView(bytes,0,24);
    return {width:header.getUint32(16),height:header.getUint32(20)};
  }
  function __modelSourceIndex(texture){
    return texture.extensions?.KHR_texture_basisu?.source ?? texture.extensions?.EXT_texture_webp?.source ?? texture.source;
  }
  function __limitModelImages(app,model,opts,signal,limit,dimensions,group){
    if (model.options?.image) return;
    const original=model.options, registry=app.assets, state=__engineFor(app);
    let pending,children;
    function release(asset){
      asset.unload();
      registry.remove(asset);
    }
    function retain(job,asset,source){
      job.source=source;
      __retainModelImage(group.images,job.index,source,asset);
      children.add(asset);
    }
    function reuse(job){
      const source=group.images.get(job.index);
      if (!source || source.edge>limit || signal.aborted) return false;
      // Like a PlayCanvas sampler clone, keep the asset and GPU texture
      // private to its container. TextureHandler applies the color space.
      const name=(job.image.name || 'gltf-texture')+'-variant-'+(++__modelSequence);
      const filename=name+(job.image.mimeType==='image/png'?'.png':'.jpg');
      const asset=new state.pc.Asset(name,'texture',{url:'studyverse-image/'+__modelSequence,filename},{srgb:source.srgb});
      asset.resource=registry.loader.getHandler('texture').open(filename,source.image,asset);
      asset.loaded=true;
      retain(job,asset,source);
      registry.add(asset);
      job.done(null,asset);
      return true;
    }
    function decode(job){
      // Another cap may have finished decoding while this one waited.
      if (reuse(job)) return;
      const {image,index}=job;
      if (!registry.loader.getHandler('texture')?.imgParser) throw Error('Include the PlayCanvas texture handler.');
      // Let the GLB parser create its own gamma-aware asset. Gate the
      // default decoder as well as resizes on the same bounded bitmap lane.
      return new Promise(resolve=>{
        const label=image.name, tag='sv-model-'+(++__modelSequence)+'-';
        image.name=tag+(label || 'gltf-texture');
        const added=registry.on('add',asset=>{
          if (asset.type!=='texture' || !asset.name.startsWith(tag) || !asset.file?.contents) return;
          restore();
          asset.name=asset.name.slice(tag.length);
          children.add(asset);
          const bytes=asset.file.contents, type=image.mimeType;
          const meta=__modelImageSize(bytes,type);
          const edge=Math.max(meta.width||0,meta.height||0);
          // No SDK parser registration for an image that fits. Unknown
          // dimensions (including EXIF rotation) must be measured first.
          if (!__nativeImageAvailable(app.graphicsDevice) || edge>limit || !edge) {
            __installTextureParser(app,state);
            __textureOwners.set(asset,{native:false,decode:()=>
              __decodeBitmap(bytes,type,meta,limit,signal,state.imageParser,asset)});
          }
          function clear(){
            __textureOwners.delete(asset);
            asset.file.contents=null;
            asset.off('error',clear);
            asset.off('load',loaded);
            resolve();
          }
          function loaded(){
            clear();
            const bitmap=asset.resource?.getSource?.();
            if (signal.aborted || __assetDisposed || !app.graphicsDevice) {
              bitmap?.close?.();
              release(asset);
              return;
            }
            if (!bitmap || bitmap.width>limit || bitmap.height>limit) {
              bitmap?.close?.();
              job.invalid=true;
              return;
            }
            const actual=Math.max(bitmap.width,bitmap.height);
            const size=Math.max(edge,__textureSizes.get(meta)||0,actual);
            dimensions.edge=Math.max(dimensions.edge,size);
            const source={image:bitmap,refs:0,edge:size,srgb:asset.data.srgb};
            if (size===actual) group.images.set(index,source);
            retain(job,asset,source);
          }
          asset.once('error',clear);
          asset.once('load',loaded);
        });
        function restore(){
          added.off();
          if (label===undefined) delete image.name;
          else image.name=label;
          signal.removeEventListener('abort',cancel);
        }
        function cancel(){restore();resolve();}
        signal.addEventListener('abort',cancel,{once:true});
        job.done(null,null);
      });
    }
    // PlayCanvas requests images before global.preprocess and consumes
    // their promises afterwards. Defer admission until the parsed texture
    // table is available. No second JSON parse or binary rewrite.
    model.options={...original,image:{
      processAsync(image,done){
        (pending ??= []).push({image,done});
      }
    },texture:{...original?.texture,postprocess(texture,asset){
      const job=pending?.[__modelSourceIndex(texture)];
      if (job?.invalid) throw Error('Unsupported model texture dimensions.');
      // A second sampler creates another asset pointing at the same pixels.
      if (job?.source && !children.has(asset)) retain(job,asset,job.source);
      original?.texture?.postprocess?.(texture,asset);
    }},global:{...original?.global,preprocess(gltf){
      original?.global?.preprocess?.(gltf);
      if (!pending) return;
      for (const texture of gltf.textures || []) {
        const job=pending[__modelSourceIndex(texture)];
        if (job) job.used=true;
      }
      let unused;
      for (let i=0;i<pending.length;i++){
        const job=pending[i], image=job.image;
        if (!job.used) {
          // A null result requests the engine's default decode. Resolve
          // unused slots with an unregistered, resource-free asset instead.
          unused ??= new state.pc.Asset('unused','texture');
          job.done(null,unused);
        } else if (!Number.isInteger(image.bufferView) || (image.mimeType!=='image/png' && image.mimeType!=='image/jpeg')) {
          job.done(null,null);
        } else {
          children ??= new Set();
          group.images ??= new Map();
          job.index=i;
          // Opening existing pixels does not consume a decode slot. Take
          // the reference before the donor can unload during a queued job.
          try {
            if (reuse(job)) continue;
          } catch (error) {job.done(error);continue;}
          __queueBitmap({signal,priority:opts.priority},()=>decode(job)).catch(error=>job.done(error));
        }
      }
    }}};
    return function(failed){
      model.options=original;
      if (failed && children) for (const asset of children) release(asset);
    };
  }
`;
