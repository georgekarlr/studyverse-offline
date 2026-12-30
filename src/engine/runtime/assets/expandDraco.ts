import type { DracoCodec } from 'draco3dgltf/draco_decoder_gltf_nodejs.js';
import { inspectSessionGlb, UNIVERSAL_SESSION_GLB_LIMITS as limits } from '../sessionGlbPreflight.js';
import { DRACO_EXTENSION as extension, usesDraco } from './dracoHeader';

const widths: Record<string,number>={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
const sizes: Record<number,number>={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
const align=(n:number)=>Math.ceil(n/4)*4;
function check(ok:unknown): asserts ok {
  if (!ok) throw Error('Invalid or oversized Draco triangle mesh.');
}

interface Output {
  accessor:number;
  offset:number;
  length:number;
  count:number;
  components:number;
  componentType:number;
  attribute?:number;
}
interface Job { source: Uint8Array; outputs: Output[] }

// Keep the codec isolated in an import worker. Only the declared, bounded
// accessor slices may be written back into the canonical uncompressed GLB.
function decode(job:Job, binary:Uint8Array, codec:DracoCodec) {
  const decoder=new codec.Decoder();
  const mesh=new codec.Mesh();
  const buffer=new codec.DecoderBuffer();
  const types: Record<number,number>={
    5120:codec.DT_INT8,5121:codec.DT_UINT8,5122:codec.DT_INT16,
    5123:codec.DT_UINT16,5125:codec.DT_UINT32,5126:codec.DT_FLOAT32,
  };
  try {
    buffer.Init(job.source,job.source.length);
    check(decoder.GetEncodedGeometryType(buffer)===codec.TRIANGULAR_MESH);
    check(decoder.DecodeBufferToMesh(buffer,mesh).ok());
    for (const {attribute,count,components,componentType,length,offset} of job.outputs) {
      const ptr=codec._malloc(length);
      check(ptr);
      try {
        if (attribute===undefined) {
          check(mesh.num_faces()*3===count && (componentType!==5123 || mesh.num_points()<=65536));
          check(componentType===5123 ? decoder.GetTrianglesUInt16Array(mesh,length,ptr)
            : decoder.GetTrianglesUInt32Array(mesh,length,ptr));
        } else {
          check(mesh.num_points()===count);
          const attr=decoder.GetAttributeByUniqueId(mesh,attribute);
          check(attr?.ptr && attr.num_components()===components);
          check(decoder.GetAttributeDataArrayForAllPoints(mesh,attr,types[componentType],length,ptr));
        }
        binary.set(codec.HEAPU8.subarray(ptr,ptr+length),offset);
      } finally { codec._free(ptr); }
    }
  } finally {
    codec.destroy(buffer);
    codec.destroy(mesh);
    codec.destroy(decoder);
  }
}

export function expandDraco(bytes:Uint8Array, codec:DracoCodec) {
  check(usesDraco(bytes));
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const end=20+v.getUint32(12,true);
  const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(20,end)));
  // Reject unsafe input before re-encoding or allocating output views.
  const pending=[{value:doc,depth:0}];
  let entries=0;
  while (pending.length) {
    const {value,depth}=pending.pop()!;
    check(++entries<=limits.maxJsonEntries && depth<=limits.maxDepth);
    if (!value || typeof value!=='object') continue;
    for (const [key,child] of Object.entries(value)) {
      check(!['uri','__proto__','prototype','constructor'].includes(key));
      pending.push({value:child,depth:depth+1});
    }
  }
  check(v.getUint32(end+4,true)===0x004e4942 && v.getUint32(end,true)===bytes.length-end-8);
  const input=bytes.subarray(end+8);
  check(Array.isArray(doc.buffers) && doc.buffers.length===1);
  const size=doc.buffers[0]?.byteLength;
  check(Number.isSafeInteger(size) && size>0 && input.length===align(size));
  for (const key of ['extensionsUsed','extensionsRequired']) {
    if (doc[key]===undefined) continue;
    check(Array.isArray(doc[key]) && doc[key].length===1 && doc[key][0]===extension);
    delete doc[key];
  }
  const views=doc.bufferViews, accessors=doc.accessors;
  check(Array.isArray(views) && views.length<=limits.maxViews &&
    Array.isArray(accessors) && accessors.length<=limits.maxAccessors &&
    Array.isArray(doc.meshes) && doc.meshes.length<=limits.maxMeshes);
  const jobs:Job[]=[];
  const compressed=new Set<number>();
  const assigned=new Set<number>();
  let elements=0;
  for (const mesh of doc.meshes) {
    check(Array.isArray(mesh.primitives) && mesh.primitives.length<=limits.maxMeshes);
    for (const primitive of mesh.primitives) {
      const ext=primitive.extensions?.[extension];
      if (!ext) continue;
      check(Object.keys(primitive.extensions).length===1 && jobs.length<limits.maxMeshes);
      const index=ext.bufferView;
      check(Number.isInteger(index) && !compressed.has(index));
      const view=views[index];
      const at=view?.byteOffset??0, length=view?.byteLength;
      check(view?.buffer===0 && Number.isInteger(at) && at>=0 && Number.isInteger(length) &&
        length>0 && at+length<=size);
      compressed.add(index);
      const outputs:Output[]=[];
      function reserve(id:number,attribute?:number) {
        check(Number.isInteger(id) && !assigned.has(id));
        assigned.add(id);
        const a=accessors[id];
        check(a && a.bufferView===undefined && !a.byteOffset && Number.isSafeInteger(a.count) && a.count>0);
        check(Object.hasOwn(widths,a.type) && Object.hasOwn(sizes,a.componentType));
        const components=widths[a.type], count=a.count, componentType=a.componentType;
        elements+=count*components;
        check(elements<=limits.maxElements);
        if (attribute===undefined) check(components===1 && (componentType===5123 || componentType===5125));
        outputs.push({accessor:id,count,components,componentType,attribute,offset:0,length:count*components*sizes[componentType]});
      }
      reserve(primitive.indices);
      check(Object.hasOwn(ext.attributes,'POSITION'));
      for (const [name,id] of Object.entries(ext.attributes)) {
        check(typeof id==='number' && Number.isSafeInteger(id) && id>=0 && id<=65535);
        reserve(primitive.attributes[name],id);
      }
      jobs.push({source:input.subarray(at,at+length),outputs});
      delete primitive.extensions;
    }
  }
  check(jobs.length);
  // Repack only non-Draco views, preserving accessor and embedded-image references.
  const original=new Map<number,number>();
  const copies:{offset:number;source:Uint8Array}[]=[];
  let length=0;
  doc.bufferViews=[];
  for (const [i,view] of views.entries()) {
    if (compressed.has(i)) continue;
    const at=view.byteOffset??0, n=view.byteLength;
    check(Number.isInteger(at) && at>=0 && Number.isInteger(n) && n>0 && at+n<=size);
    original.set(i,doc.bufferViews.length);
    copies.push({offset:length,source:input.subarray(at,at+n)});
    doc.bufferViews.push({...view,byteOffset:length});
    length+=align(n);
    check(length<=limits.maxBytes);
  }
  check(doc.images===undefined || (Array.isArray(doc.images) && doc.images.length<=limits.maxImages));
  for (const item of [...accessors,...(doc.images??[])]) {
    if (item.bufferView===undefined) continue;
    check(original.has(item.bufferView));
    item.bufferView=original.get(item.bufferView);
  }
  for (const job of jobs) for (const output of job.outputs) {
    const a=accessors[output.accessor];
    a.bufferView=doc.bufferViews.length;
    output.offset=length;
    doc.bufferViews.push({buffer:0,byteOffset:length,byteLength:output.length});
    length+=align(output.length);
  }
  doc.buffers[0].byteLength=length;
  const json=new TextEncoder().encode(JSON.stringify(doc));
  const start=20+align(json.length);
  check(start+8+length<=limits.maxBytes);
  const result=new Uint8Array(start+8+length);
  const header=new DataView(result.buffer);
  result.set(bytes.subarray(0,20));
  header.setUint32(8,result.length,true);
  header.setUint32(12,start-20,true);
  result.set(json,20);
  result.fill(32,20+json.length,start);
  header.setUint32(start,length,true);
  header.setUint32(start+4,0x004e4942,true);
  const binary=result.subarray(start+8);
  for (const copy of copies) binary.set(copy.source,copy.offset);
  // Validate structure, extension restrictions, element, image and memory
  // limits before entering WASM. The import pipeline then validates the
  // actual decoded values, raster payloads and digest before storage.
  inspectSessionGlb(result,{},'universal');
  for (const job of jobs) decode(job,binary,codec);
  return result;
}
