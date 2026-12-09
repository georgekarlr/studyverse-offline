// Test-only shared renderer and bounded synthetic asset data for the
// development lifecycle and the built PWA restart fixture.
export async function createMixedSessionAssetFixture(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
  const context=canvas.getContext('2d');if(!context)throw Error('Mixed PNG canvas unavailable');
  context.fillStyle='#149460';context.fillRect(0,0,1,1);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('Mixed PNG encode failed')),'image/png'));
  const texture=new Uint8Array(await blob.arrayBuffer());
  const doc={asset:{version:'2.0'},buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0};
  const json=new TextEncoder().encode(JSON.stringify(doc)),j=Math.ceil(json.length/4)*4;
  const model=new Uint8Array(28+j+36),v=new DataView(model.buffer);
  [0x46546c67,2,model.length,j,0x4e4f534a].forEach((n,i)=>v.setUint32(i*4,n,true));model.fill(32,20,20+j);model.set(json,20);v.setUint32(20+j,36,true);v.setUint32(24+j,0x004e4942,true);
  [-.8,-.8,0,.8,-.8,0,0,.8,0].forEach((n,i)=>v.setFloat32(28+j+i*4,n,true));
  const source=`export function renderSession(ctx){
    let disposed=false,latest=null,identity=Math.random();
    const api=window.StudyVerseAssets,paths=api.list();
    const emit=(type,fields={})=>parent.postMessage({type,identity,...fields},'*');
    if(paths.length!==2||!api.has('assets/color.png')||!api.has('assets/mesh.glb')||api.has('../mesh.glb'))throw Error('Unexpected asset scope');
    let denied=false;try{api.getGlbBytes('assets/color.png');}catch{denied=true;}if(!denied)throw Error('Media gate missing');
    const bytes=api.getGlbBytes('assets/mesh.glb');bytes[0]=0;if(api.getGlbBytes('assets/mesh.glb')[0]!==103)throw Error('Mutable asset store');
    const positions=api.getModelData('assets/mesh.glb').meshes[0].primitives[0].attributes.POSITION;
    if(positions.length!==9||Math.abs(positions[0]+.8)>.001)throw Error('Decoded model mismatch');
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;ctx.container.append(canvas);
    const g=canvas.getContext('webgl2',{preserveDrawingBuffer:true});if(!g)throw Error('WebGL2 missing');
    const compile=(kind,code)=>{const s=g.createShader(kind);g.shaderSource(s,code);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error('Probe shader');return s;};
    const vs=compile(g.VERTEX_SHADER,'#version 300 es\\nin vec3 a;void main(){gl_Position=vec4(a,1.);}');
    const fs=compile(g.FRAGMENT_SHADER,'#version 300 es\\nprecision mediump float;out vec4 color;uniform vec4 tint;void main(){color=tint;}');
    const program=g.createProgram();g.attachShader(program,vs);g.attachShader(program,fs);g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error('Probe link');
    const buffer=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,buffer);g.bufferData(g.ARRAY_BUFFER,positions,g.STATIC_DRAW);
    g.useProgram(program);const loc=g.getAttribLocation(program,'a');g.enableVertexAttribArray(loc);g.vertexAttribPointer(loc,3,g.FLOAT,false,0,0);
    const image=new Image();image.onload=()=>{if(disposed)return;const tex=document.createElement('canvas');tex.width=tex.height=1;const c=tex.getContext('2d');c.drawImage(image,0,0);const rgba=c.getImageData(0,0,1,1).data;g.viewport(0,0,32,32);g.clearColor(0,0,0,1);g.clear(g.COLOR_BUFFER_BIT);g.uniform4fv(g.getUniformLocation(program,'tint'),Array.from(rgba,x=>x/255));g.drawArrays(g.TRIANGLES,0,3);const pixel=new Uint8Array(4);g.readPixels(16,16,1,1,g.RGBA,g.UNSIGNED_BYTE,pixel);emit('P06_MIXED_ASSET_RENDER',{green:pixel[1],width:image.naturalWidth,paths,ok:g.getError()===g.NO_ERROR});};image.onerror=()=>{throw Error('Local PNG decode failed');};image.src=api.getImageUrl('assets/color.png');
    const unsub=ctx.subscribe(state=>{latest=state;emit('P06_MIXED_ASSET_STATE',{state});});
    const receive=e=>{if(e.source!==parent||!latest)return;if(e.data?.type==='P06_MIXED_ASSET_ANSWER')ctx.submit({kind:'flashcard',reviewed:true},latest.revision);if(e.data?.type==='P06_MIXED_ASSET_FINISH')ctx.requestFinish(latest.revision);};
    window.addEventListener('message',receive);
    return ()=>{disposed=true;unsub();window.removeEventListener('message',receive);image.onload=null;image.onerror=null;g.deleteBuffer(buffer);g.deleteProgram(program);g.deleteShader(vs);g.deleteShader(fs);canvas.remove();emit('P06_MIXED_ASSET_CLEANUP');};
  }`;
  return {source,texture,model,inputs:[{path:'assets/color.png',bytes:texture},{path:'assets/mesh.glb',bytes:model}]};
}
