// One complete indexed object and its required offline actor-local palettes.
// The host module compiler exposes one named variable per export declaration.
export const VERTEX_FLOATS=10;
export const PART_FLOATS=32;
export function decodeObject(buffer,desc,motion){
 const check=ok=>{if(!ok)throw Error('Invalid complete object asset.');};
 check(buffer instanceof ArrayBuffer&&Number.isSafeInteger(desc.bytes)&&desc.bytes>=32&&desc.bytes===buffer.byteLength);
 const [magic,version,vc,ic,slots,frames,animated,id]=new Uint32Array(buffer,0,8);
 check(magic===0x31414343&&version===2&&vc>0&&ic>0&&ic%3===0&&slots===desc.slots&&slots>0&&slots<=128&&frames===desc.frames&&frames>0&&animated<=1&&id===desc.id&&animated===Number(frames>1));
 const vertexBytes=vc*VERTEX_FLOATS*4,indexBytes=ic*4,paletteBytes=frames*slots*PART_FLOATS*4;
 check(Number.isSafeInteger(vertexBytes+indexBytes+paletteBytes)&&32+vertexBytes+indexBytes+(animated?0:paletteBytes)===desc.bytes&&Number.isFinite(desc.radius)&&desc.radius>0);
 const vertices=new Float32Array(buffer,32,vc*VERTEX_FLOATS),indices=new Uint32Array(buffer,32+vertexBytes,ic);
 let palette;
 if(animated){
  check(motion instanceof ArrayBuffer&&motion.byteLength===16+paletteBytes&&motion.byteLength===desc.motion?.bytes);
  const [signature,model,parts,count]=new Uint32Array(motion,0,4);
  check(signature===0x31414d43&&model===id&&parts===slots&&count===frames);
  palette=new Float32Array(motion,16);
 }else{
  check(!motion&&!desc.motion);
  palette=new Float32Array(buffer,32+vertexBytes+indexBytes);
 }
 check(vertices.every(Number.isFinite)&&palette.every(Number.isFinite)&&indices.every(v=>v<vc));
 for(let i=0;i<vertices.length;i+=VERTEX_FLOATS){const slot=vertices[i+9];check(Number.isInteger(slot)&&slot>=0&&slot<slots&&Math.abs(Math.hypot(vertices[i+3],vertices[i+4],vertices[i+5])-1)<.003);}
 let end=0;for(const clip of Object.values(desc.clips)){check(Number.isInteger(clip.start)&&clip.start===end&&Number.isInteger(clip.count)&&clip.count>0);end+=clip.count;}check(end===frames&&desc.clips.base?.start===0);
 return {...desc,vertices,indices,palette,animated:!!animated};
}
