// The build supplies the pinned Basis wrapper and its WASM, not a network URL.
let ready;
function initialize() {
  return new Promise((resolve, reject) => {
    const module = {
      wasmBinary: Uint8Array.from(atob(__WASM__), c => c.charCodeAt(0)),
      onAbort: reject,
      onRuntimeInitialized() { resolve({ module }); },
    };
    const loading = BASIS(module);
    if (loading?.catch) loading.catch(reject);
  }).then(({ module }) => {
    module.initializeBasis();
    return { module };
  });
}

// Limit this decoder to 2D LDR Basis textures. No arrays, cubemaps, video,
// arbitrary Vulkan formats or unbounded decompressed mip chains.
function inspect(buffer) {
  if (buffer.byteLength < 104) throw Error('Truncated KTX2 header.');
  const v = new DataView(buffer);
  const u32 = i => v.getUint32(i, true);
  const u64 = i => Number(v.getBigUint64(i, true));
  const width = u32(20), height = u32(24), levels = u32(40);
  if (v.getUint32(0) !== 0xab4b5458 || v.getUint32(4) !== 0x203230bb || v.getUint32(8) !== 0x0d0a1a0a ||
      u32(12) !== 0 || u32(16) !== 1 || !width || !height || width > 4096 || height > 4096 ||
      u32(28) || u32(32) || u32(36) !== 1 || !levels || levels > 1 + Math.floor(Math.log2(Math.max(width,height))) ||
      u32(44) > 2 || 80 + levels * 24 > buffer.byteLength) throw Error('Use a 2D ETC1S or UASTC KTX2 texture up to 4096px.');
  const ranges = [];
  function range(start, length) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(length) || length < 1 || start < 80 + levels * 24 ||
        length > buffer.byteLength - start || ranges.some(([a,b]) => start < b && start + length > a)) throw Error('Invalid KTX2 byte range.');
    ranges.push([start,start + length]);
  }
  range(u32(48),u32(52));
  if (u32(52) < 28 || ![163,166].includes(v.getUint8(u32(48)+12))) throw Error('Unsupported KTX2 color model.');
  if (u32(60)) range(u32(56),u32(60));
  if (u64(72)) range(u64(64),u64(72));
  for (let i=0; i<levels; ++i) {
    const p = 80 + i*24;
    range(u64(p),u64(p+8));
    const blocks = Math.ceil(Math.max(1,width>>i)/4) * Math.ceil(Math.max(1,height>>i)/4);
    if (u64(p+16) > blocks*16) throw Error('Oversized KTX2 level.');
  }
  return {width,height,levels,srgb:v.getUint8(u32(48)+14) === 2};
}

async function decode(buffer, options) {
  const info = inspect(buffer);
  const {module} = await (ready ??= initialize());
  const file = new module.KTX2File(new Uint8Array(buffer));
  try {
    if (!file.isValid() || (!file.isETC1S() && !file.isUASTC()) || file.getWidth() !== info.width ||
        file.getHeight() !== info.height || file.getLevels() !== info.levels || file.getFaces() !== 1 ||
        file.getLayers() > 1 || !file.startTranscoding()) throw Error('Unsupported Basis texture.');
    const alpha = file.getHasAlpha();
    // Basis transcoder enum values match the pinned Three r183 KTX2Loader.
    const choices = {astc:10,bc7:7,etc2:alpha?1:0,s3tc:alpha?3:2,rgba8:13};
    // Opaque ETC and DXT1 use half the bytes per block. Keep alpha intact.
    const compact=!alpha && (options.targetSize<=1024 || options.maxBytes<96*1024*1024);
    const priority = compact ? ['etc2','s3tc','astc','bc7'] :
      file.isUASTC() ? ['astc','bc7','etc2','s3tc'] : ['etc2','bc7','s3tc','astc'];
    const format = priority.find(key => options.formats?.includes(key)) || 'rgba8';
    const target = choices[format];
    // Size the entire chain before allocating a single output level. Keep
    // consecutive authored levels down to the smallest one that was supplied.
    const selected=[],mipmaps=[];
    let total=0,rgbaBytes=0;
    for (let mip=info.levels-1; mip>=0; mip--) {
      const width=Math.max(1,info.width>>mip), height=Math.max(1,info.height>>mip);
      rgbaBytes+=width*height*4;
      const longest=Math.max(width,height);
      if (longest>options.maxSize || (longest>options.targetSize && mip+1<info.levels)) continue;
      const size=file.getImageTranscodedSizeInBytes(mip,0,0,target);
      const blockSize = [0,2].includes(target) ? 8 : 16;
      const expected = format==='rgba8' ? width*height*4 : Math.ceil(width/4)*Math.ceil(height/4)*blockSize;
      if (size!==expected) throw Error('Invalid transcoded texture size.');
      if (total+size>options.maxBytes) continue;
      total+=size;
      selected.push({mip,width,height,size});
    }
    for (const {mip,width,height,size} of selected.reverse()) {
      const data=new Uint8Array(size);
      if (!file.transcodeImage(data,mip,0,0,target,0,-1,-1)) throw Error('Basis transcode failed.');
      mipmaps.push({width,height,data});
    }
    if (!mipmaps.length) throw Error('No mip fits the texture size and memory budget.');
    return {format,alpha:!!alpha,srgb:info.srgb,premultiplied:!!(file.getDFDFlags()&1),mipmaps,bytes:total,avoidedBytes:Math.max(0,rgbaBytes-total)};
  } finally { file.close(); file.delete(); }
}
self.onmessage = async ({data}) => {
  try {
    const result = await decode(data.buffer,data.options);
    self.postMessage({result},result.mipmaps.map(m => m.data.buffer));
  } catch (error) { self.postMessage({error:error?.message || 'Basis decoder unavailable.'}); }
};
