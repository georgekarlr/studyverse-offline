function check(ok){if(!ok)throw Error('Invalid arena model library.');}
export function decodeMeshLibrary(buffer,names,maxBytes=512*1024){
 check(buffer instanceof ArrayBuffer&&buffer.byteLength>=28&&buffer.byteLength<=maxBytes);
 const v=new DataView(buffer),total=buffer.byteLength,jsonSize=v.getUint32(12,true),bh=20+jsonSize;
 check(v.getUint32(0,true)===0x46546c67&&v.getUint32(4,true)===2&&v.getUint32(8,true)===total&&jsonSize>0&&jsonSize%4===0&&bh+8<=total&&v.getUint32(16,true)===0x4e4f534a);
 const binSize=v.getUint32(bh,true),start=bh+8;check(v.getUint32(bh+4,true)===0x004e4942&&binSize%4===0&&start+binSize===total);
 const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,20,jsonSize)));
 check(doc.asset?.version==='2.0'&&doc.buffers?.length===1&&doc.buffers[0].uri===undefined&&doc.buffers[0].byteLength===binSize&&doc.meshes?.length===names.length&&doc.accessors?.length===names.length*3&&doc.bufferViews?.length===names.length*2&&!doc.extensionsUsed&&!doc.extensionsRequired&&!doc.images&&!doc.textures&&!doc.skins&&!doc.animations);
 const seenViews=new Set(),seenAccessors=new Set(),out=Object.create(null);
 for(const m of doc.meshes){
  check(names.includes(m.name)&&!Object.hasOwn(out,m.name)&&m.primitives?.length===1);
  const q=m.primitives[0];check(q.mode===4&&!q.targets&&!q.extensions&&Object.keys(q.attributes??{}).length===2);
  const ids=[q.attributes.POSITION,q.attributes.NORMAL,q.indices];check(ids.every(i=>Number.isInteger(i)&&i>=0&&i<doc.accessors.length&&!seenAccessors.has(i))&&new Set(ids).size===3);ids.forEach(i=>seenAccessors.add(i));
  const [a,b,c]=ids.map(i=>doc.accessors[i]),pv=doc.bufferViews[a.bufferView],iv=doc.bufferViews[c.bufferView];
  check(a.bufferView===b.bufferView&&a.bufferView!==c.bufferView&&pv&&iv&&!seenViews.has(a.bufferView)&&!seenViews.has(c.bufferView));seenViews.add(a.bufferView);seenViews.add(c.bufferView);
  check(a.componentType===5126&&b.componentType===5126&&c.componentType===5123&&a.type==='VEC3'&&b.type==='VEC3'&&c.type==='SCALAR'&&[a,b,c].every(x=>!x.sparse&&!x.normalized)&&a.byteOffset===0&&b.byteOffset===12&&(c.byteOffset??0)===0);
  check(Number.isSafeInteger(a.count)&&a.count>=3&&a.count<=4096&&a.count===b.count&&Number.isSafeInteger(c.count)&&c.count>=3&&c.count<=24576&&c.count%3===0);
  check(pv.buffer===0&&iv.buffer===0&&pv.target===34962&&iv.target===34963&&pv.byteStride===24&&iv.byteStride===undefined&&pv.byteLength===a.count*24&&iv.byteLength===c.count*2);
  for(const x of [pv,iv])check(Number.isSafeInteger(x.byteOffset)&&x.byteOffset>=0&&x.byteOffset%4===0&&x.byteOffset+x.byteLength<=binSize);
  const vertices=new Float32Array(buffer,start+pv.byteOffset,a.count*6),indices=new Uint16Array(buffer,start+iv.byteOffset,c.count);
  for(let i=0;i<vertices.length;i+=6){for(let k=0;k<3;k++)check(Number.isFinite(vertices[i+k])&&Math.abs(vertices[i+k])<=2);const len=Math.hypot(vertices[i+3],vertices[i+4],vertices[i+5]);check(Number.isFinite(len)&&Math.abs(len-1)<.002);}
  for(const i of indices)check(i<a.count);out[m.name]={vertices,indices};
 }
 const ranges=doc.bufferViews.map(x=>[x.byteOffset,x.byteOffset+x.byteLength]).sort((a,b)=>a[0]-b[0]);for(let i=1;i<ranges.length;i++)check(ranges[i][0]>=ranges[i-1][1]);return out;
}
