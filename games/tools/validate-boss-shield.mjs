// Strict decoder for the authored shield format; borrow validated source bytes.
const check=ok=>{if(!ok)throw Error('Invalid transparent shield asset.');};
export function decodeShieldAsset(buffer,maskBuffer){
 check(maskBuffer instanceof ArrayBuffer&&maskBuffer.byteLength===256*256);
 check(buffer instanceof ArrayBuffer&&buffer.byteLength>=28&&buffer.byteLength<=16*1024);
 const h=new DataView(buffer),length=buffer.byteLength,j=h.getUint32(12,true),b=20+j,start=b+8;
 check(h.getUint32(0,true)===0x46546c67&&h.getUint32(4,true)===2&&h.getUint32(8,true)===length&&j>0&&j%4===0&&start<=length&&h.getUint32(16,true)===0x4e4f534a);
 const n=h.getUint32(b,true);check(h.getUint32(b+4,true)===0x004e4942&&n%4===0&&start+n===length);
 const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,20,j)));
 check(doc.asset?.version==='2.0'&&doc.buffers?.length===1&&doc.buffers[0].uri===undefined&&doc.buffers[0].byteLength===n&&!doc.extensionsUsed&&!doc.extensionsRequired&&!doc.animations&&!doc.skins&&doc.meshes?.length===1&&doc.meshes[0].primitives?.length===1&&doc.accessors?.length===4&&doc.bufferViews?.length===2);
 const p=doc.meshes[0].primitives[0],a=doc.accessors,v=doc.bufferViews;
 check(p.mode===4&&p.material===0&&p.indices===3&&p.attributes?.POSITION===0&&p.attributes.NORMAL===1&&p.attributes.TEXCOORD_0===2&&Object.keys(p.attributes).length===3&&!p.targets&&!p.extensions);
 check(doc.images===undefined&&doc.textures===undefined&&doc.samplers===undefined&&doc.materials?.length===1&&doc.materials[0].alphaMode==='BLEND'&&doc.materials[0].doubleSided===false);
 const material=doc.materials[0],pbr=material.pbrMetallicRoughness;check(pbr&&pbr.baseColorTexture===undefined&&pbr.metallicRoughnessTexture===undefined&&material.normalTexture===undefined&&material.occlusionTexture===undefined&&material.emissiveTexture===undefined);
 for(const x of v)check(x.buffer===0&&Number.isSafeInteger(x.byteOffset)&&x.byteOffset>=0&&x.byteOffset%4===0&&Number.isSafeInteger(x.byteLength)&&x.byteLength>0&&x.byteOffset+x.byteLength<=n);
 for(let i=1;i<v.length;i++)check(v[i].byteOffset>=v[i-1].byteOffset+v[i-1].byteLength);
 const count=a[0].count,ic=a[3].count;check(Number.isSafeInteger(count)&&count>=3&&count<=512&&Number.isSafeInteger(ic)&&ic>=3&&ic<=1152&&ic%3===0);
 for(let i=0;i<4;i++)check(a[i].bufferView===(i===3?1:0)&&a[i].byteOffset===[0,12,24,0][i]&&a[i].componentType===(i===3?5123:5126)&&a[i].type===['VEC3','VEC3','VEC2','SCALAR'][i]&&a[i].count===(i===3?ic:count)&&!a[i].sparse&&!a[i].normalized);
 check(v[0].byteStride===32&&v[0].target===34962&&v[0].byteLength===count*32&&v[1].target===34963&&v[1].byteLength===ic*2&&v[0].byteOffset===0&&v[1].byteOffset===v[0].byteLength&&n===v[0].byteLength+v[1].byteLength);
 const vertices=new Float32Array(buffer,start+v[0].byteOffset,count*8),indices=new Uint16Array(buffer,start+v[1].byteOffset,ic),mask=new Uint8Array(maskBuffer);
 for(let i=0;i<vertices.length;i+=8){const [x,y,z,nx,ny,nz,u,w]=vertices.subarray(i,i+8);check([x,y,z,nx,ny,nz,u,w].every(Number.isFinite)&&Math.abs(Math.hypot(x,y,z)-1)<.002&&y>=0&&Math.abs(Math.hypot(nx,ny,nz)-1)<.002&&u>=0&&u<=1&&w>=0&&w<=1);}
 for(let i=0;i<indices.length;i+=3){const ia=indices[i],ib=indices[i+1],ic=indices[i+2];check(ia<count&&ib<count&&ic<count);const a=ia*8,b=ib*8,c=ic*8,ux=vertices[b]-vertices[a],uy=vertices[b+1]-vertices[a+1],uz=vertices[b+2]-vertices[a+2],vx=vertices[c]-vertices[a],vy=vertices[c+1]-vertices[a+1],vz=vertices[c+2]-vertices[a+2];check((uy*vz-uz*vy)*vertices[a]+(uz*vx-ux*vz)*vertices[a+1]+(ux*vy-uy*vx)*vertices[a+2]>1e-7);}
 for(const a of mask)check(a<=112&&a%16===0);return {vertices,indices,mask,size:256};
}
