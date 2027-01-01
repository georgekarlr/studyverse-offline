// One complete indexed object and its required offline actor-local palettes.
// The host module compiler exposes one named variable per export declaration.
export const VERTEX_FLOATS=10;
export const PART_FLOATS=32;
export function decodeObject(buffer,desc){
 const check=ok=>{if(!ok)throw Error('Invalid complete object asset.');};
 const offset=desc.offset;
 check(buffer instanceof ArrayBuffer&&Number.isSafeInteger(offset)&&offset>=0&&offset%4===0&&Number.isSafeInteger(desc.bytes)&&desc.bytes>=32&&offset+desc.bytes<=buffer.byteLength);
 const [magic,version,vc,ic,slots,frames,animated,reserved]=new Uint32Array(buffer,offset,8);
 check(magic===0x31414343&&version===1&&vc>0&&ic>0&&ic%3===0&&slots===desc.slots&&slots>0&&slots<=128&&frames===desc.frames&&frames>0&&animated<=1&&reserved===0&&animated===Number(frames>1));
 const vertexBytes=vc*VERTEX_FLOATS*4,indexBytes=ic*4,paletteBytes=frames*slots*PART_FLOATS*4;
 check(Number.isSafeInteger(vertexBytes+indexBytes+paletteBytes)&&32+vertexBytes+indexBytes+paletteBytes===desc.bytes&&Number.isFinite(desc.radius)&&desc.radius>0);
 const vertices=new Float32Array(buffer,offset+32,vc*VERTEX_FLOATS),indices=new Uint32Array(buffer,offset+32+vertexBytes,ic),palette=new Float32Array(buffer,offset+32+vertexBytes+indexBytes,frames*slots*PART_FLOATS);
 check(vertices.every(Number.isFinite)&&palette.every(Number.isFinite)&&indices.every(v=>v<vc));
 for(let i=0;i<vertices.length;i+=VERTEX_FLOATS){const slot=vertices[i+9];check(Number.isInteger(slot)&&slot>=0&&slot<slots&&Math.abs(Math.hypot(vertices[i+3],vertices[i+4],vertices[i+5])-1)<.003);}
 let end=0;for(const clip of Object.values(desc.clips)){check(Number.isInteger(clip.start)&&clip.start===end&&Number.isInteger(clip.count)&&clip.count>0);end+=clip.count;}check(end===frames&&desc.clips.base?.start===0);
 return {...desc,vertices,indices,palette,animated:!!animated};
}
