// Standalone Draco triangles with standard semantic attributes. Never parse
// GLB containers here: their existing host validation remains authoritative.
let ready;
function initialize() {
  return new Promise((resolve,reject) => {
    const loading = DracoDecoderModule({
      wasmBinary: Uint8Array.from(atob(__WASM__),c => c.charCodeAt(0)),
      onModuleLoaded: module => resolve({module}), onAbort: reject,
    });
    if (loading?.catch) loading.catch(reject);
  });
}
async function decode(buffer) {
  const bytes = new Int8Array(buffer);
  if (bytes.length<11 || String.fromCharCode(...bytes.subarray(0,5))!=='DRACO') throw Error('Expected Draco geometry.');
  const {module:d} = await (ready ??= initialize());
  const decoder = new d.Decoder();
  const mesh = new d.Mesh();
  try {
    if (decoder.GetEncodedGeometryType(bytes)!==d.TRIANGULAR_MESH) throw Error('Use a Draco triangle mesh.');
    const status = decoder.DecodeArrayToMesh(bytes,bytes.byteLength,mesh);
    if (!status.ok() || !mesh.ptr) throw Error('Invalid Draco geometry.');
    const count=mesh.num_points(), faces=mesh.num_faces();
    if (count<3 || count>333333 || faces<1 || faces>200000) throw Error('Draco geometry exceeds the mesh budget.');
    let elements=faces*3;
    const attributes={};
    for (const [name,semantic] of [['position',d.POSITION],['normal',d.NORMAL],['uv',d.TEX_COORD],['color',d.COLOR]]) {
      const id=decoder.GetAttributeId(mesh,semantic);
      if (id===-1) continue;
      const attr=decoder.GetAttribute(mesh,id), size=attr.num_components();
      if ((name==='uv' ? size!==2 : name==='color' ? ![3,4].includes(size) : size!==3) ||
          (elements+=size*count)>2000000) throw Error('Unsupported Draco attribute or mesh size.');
      const n=count*size, ptr=d._malloc(n*4);
      if (!ptr) throw Error('Draco allocation failed.');
      try {
        if (!decoder.GetAttributeDataArrayForAllPoints(mesh,attr,d.DT_FLOAT32,n*4,ptr)) throw Error('Invalid Draco attribute.');
        const array=new Float32Array(d.HEAPF32.buffer,ptr,n).slice();
        if (!array.every(Number.isFinite)) throw Error('Non-finite Draco attribute.');
        attributes[name]={array,size};
      } finally { d._free(ptr); }
    }
    if (!attributes.position) throw Error('Missing Draco positions.');
    const ptr=d._malloc(faces*12);
    if (!ptr) throw Error('Draco allocation failed.');
    try {
      if (!decoder.GetTrianglesUInt32Array(mesh,faces*12,ptr)) throw Error('Invalid Draco indices.');
      const indices=new Uint32Array(d.HEAPF32.buffer,ptr,faces*3).slice();
      if (!indices.every(i=>i<count)) throw Error('Draco index out of range.');
      return {attributes,indices,bytes:elements*4};
    } finally { d._free(ptr); }
  } finally { d.destroy(mesh); d.destroy(decoder); }
}
self.onmessage = async ({data}) => {
  try {
    const result=await decode(data.buffer);
    self.postMessage({result},[result.indices.buffer,...Object.values(result.attributes).map(attr=>attr.array.buffer)]);
  } catch (error) { self.postMessage({error:error?.message || 'Draco decoder unavailable.'}); }
};
