// Test-only shared renderer and bounded synthetic asset data for the
// development lifecycle and the built PWA restart fixture.
export async function createMixedSessionAssetFixture(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
  const context=canvas.getContext('2d');if(!context)throw Error('Mixed PNG canvas unavailable');
  context.fillStyle='#149460';context.fillRect(0,0,1,1);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('Mixed PNG encode failed')),'image/png'));
  const texture=new Uint8Array(await blob.arrayBuffer());
  // One joint, non-identity inverse bind matrix, LINEAR translation track,
  // and actual UVs for a separately scoped PNG. No embedded glTF textures.
  const doc={asset:{version:'2.0'},buffers:[{byteLength:216}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:12},{buffer:0,byteOffset:48,byteLength:48},{buffer:0,byteOffset:96,byteLength:24},{buffer:0,byteOffset:120,byteLength:64},{buffer:0,byteOffset:184,byteLength:8},{buffer:0,byteOffset:192,byteLength:24}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5121,count:3,type:'VEC4'},{bufferView:2,componentType:5126,count:3,type:'VEC4'},{bufferView:3,componentType:5126,count:3,type:'VEC2'},{bufferView:4,componentType:5126,count:1,type:'MAT4'},{bufferView:5,componentType:5126,count:2,type:'SCALAR'},{bufferView:6,componentType:5126,count:2,type:'VEC3'}],
    meshes:[{primitives:[{attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2,TEXCOORD_0:3}}]}],
    nodes:[{mesh:0,skin:0},{translation:[.125,0,0]}],skins:[{joints:[1],inverseBindMatrices:4}],
    animations:[{samplers:[{input:5,output:6,interpolation:'LINEAR'}],channels:[{sampler:0,target:{node:1,path:'translation'}}]}],
    scenes:[{nodes:[0,1]}],scene:0};
  const json=new TextEncoder().encode(JSON.stringify(doc)),j=Math.ceil(json.length/4)*4;
  const model=new Uint8Array(28+j+216),v=new DataView(model.buffer),offset=28+j;
  [0x46546c67,2,model.length,j,0x4e4f534a].forEach((n,i)=>v.setUint32(i*4,n,true));model.fill(32,20,20+j);model.set(json,20);v.setUint32(20+j,216,true);v.setUint32(24+j,0x004e4942,true);
  const floats=(at:number,values:number[])=>values.forEach((n,i)=>v.setFloat32(offset+at+i*4,n,true));
  floats(0,[-.8,-.8,0,.8,-.8,0,0,.8,0]);
  floats(48,[1,0,0,0,1,0,0,0,1,0,0,0]);
  floats(96,[0,0,1,0,.5,1]);
  floats(120,[1,0,0,0,0,1,0,0,0,0,1,0,-.125,0,0,1]);
  floats(184,[0,1]);floats(192,[.125,0,0,1.925,0,0]);
  const source=`export function renderSession(ctx){
    let disposed=false,latest=null,identity=Math.random();
    const api=window.StudyVerseAssets,paths=api.list();
    const emit=(type,fields={})=>parent.postMessage({type,identity,...fields},'*');
    if(paths.length!==2||!api.has('assets/color.png')||!api.has('assets/mesh.glb')||api.has('../mesh.glb'))throw Error('Unexpected asset scope');
    let denied=false;try{api.getGlbBytes('assets/color.png');}catch{denied=true;}if(!denied)throw Error('Media gate missing');
    const bytes=api.getGlbBytes('assets/mesh.glb');bytes[0]=0;if(api.getGlbBytes('assets/mesh.glb')[0]!==103)throw Error('Mutable asset store');
    const decoded=api.getModelData('assets/mesh.glb'),attrs=decoded.meshes[0].primitives[0].attributes;
    const positions=attrs.POSITION,joints=attrs.JOINTS_0,weights=attrs.WEIGHTS_0,uv=attrs.TEXCOORD_0;
    const skin=decoded.skins[decoded.nodes[0].skin],bind=skin.inverseBindMatrices,animation=decoded.animations[0],channel=animation.channels[0];
    if(positions.length!==9||Math.abs(positions[0]+.8)>.001||!(joints instanceof Uint16Array)||joints.length!==12||weights.length!==12||uv.length!==6||skin.joints.length!==1||skin.joints[0]!==channel.node||bind.length!==16||bind[12]!==-.125||decoded.nodes[channel.node].translation[0]!==.125||animation.durationSeconds!==1||channel.path!=='translation'||channel.interpolation!=='LINEAR'||channel.input.length!==2||channel.output.length!==6)throw Error('Decoded skin or animation mismatch');
    // The test guest implements only this single-joint translation track.
    // Consume decoded joint indices, normalized weights, inverse bind and
    // keyframes to compute deformed positions; the app supplies no renderer.
    const pose=time=>{
      const t=(time-channel.input[0])/(channel.input[1]-channel.input[0]),out=new Float32Array(positions.length);
      for(let vertex=0;vertex<positions.length/3;vertex++){
        const p=positions.subarray(vertex*3,vertex*3+3);
        for(let influence=0;influence<4;influence++){
          const index=vertex*4+influence,w=weights[index];if(!w)continue;
          const joint=skin.joints[joints[index]];if(joint!==channel.node)throw Error('Unexpected probe joint');
          for(let axis=0;axis<3;axis++){
            const bound=bind[axis]*p[0]+bind[4+axis]*p[1]+bind[8+axis]*p[2]+bind[12+axis];
            const translation=channel.output[axis]+t*(channel.output[3+axis]-channel.output[axis]);
            out[vertex*3+axis]+=w*(bound+translation);
          }
        }
      }
      return out;
    };
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;ctx.container.append(canvas);
    const g=canvas.getContext('webgl2',{preserveDrawingBuffer:true});if(!g)throw Error('WebGL2 missing');
    const compile=(kind,code)=>{const s=g.createShader(kind);g.shaderSource(s,code);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error('Probe shader');return s;};
    const vs=compile(g.VERTEX_SHADER,'#version 300 es\\nin vec3 a;in vec2 uv;out vec2 texCoord;void main(){gl_Position=vec4(a,1.);texCoord=uv;}');
    const fs=compile(g.FRAGMENT_SHADER,'#version 300 es\\nprecision mediump float;in vec2 texCoord;out vec4 color;uniform sampler2D png;void main(){color=texture(png,texCoord);}');
    const program=g.createProgram();g.attachShader(program,vs);g.attachShader(program,fs);g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error('Probe link');
    const buffer=g.createBuffer(),uvBuffer=g.createBuffer(),texture=g.createTexture();
    g.useProgram(program);g.bindBuffer(g.ARRAY_BUFFER,buffer);g.bufferData(g.ARRAY_BUFFER,positions,g.DYNAMIC_DRAW);const loc=g.getAttribLocation(program,'a');g.enableVertexAttribArray(loc);g.vertexAttribPointer(loc,3,g.FLOAT,false,0,0);
    g.bindBuffer(g.ARRAY_BUFFER,uvBuffer);g.bufferData(g.ARRAY_BUFFER,uv,g.STATIC_DRAW);const uvLoc=g.getAttribLocation(program,'uv');g.enableVertexAttribArray(uvLoc);g.vertexAttribPointer(uvLoc,2,g.FLOAT,false,0,0);
    const image=new Image();image.onload=()=>{
      if(disposed)return;
      g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,texture);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,image);g.uniform1i(g.getUniformLocation(program,'png'),0);
      g.viewport(0,0,32,32);g.clearColor(0,0,0,1);
      const pixel=x=>{const p=new Uint8Array(4);g.readPixels(x,16,1,1,g.RGBA,g.UNSIGNED_BYTE,p);return p[1];};
      const draw=time=>{g.bindBuffer(g.ARRAY_BUFFER,buffer);g.bufferSubData(g.ARRAY_BUFFER,0,pose(time));g.clear(g.COLOR_BUFFER_BIT);g.drawArrays(g.TRIANGLES,0,3);return [pixel(16),pixel(27)];};
      const start=draw(0),mid=draw(.5),end=draw(1),reset=draw(0);
      const animated=start[0]===148&&mid[0]===0&&mid[1]===148&&end[0]===0&&end[1]===0&&reset[0]===148&&g.getError()===g.NO_ERROR;
      if(!animated)throw Error('Skin/animation/texture pixel mismatch: '+JSON.stringify({start,mid,end,reset}));
      canvas.dataset.mixedAnimated='true';
      emit('P06_MIXED_ASSET_RENDER',{green:reset[0],width:image.naturalWidth,paths,animated,ok:g.getError()===g.NO_ERROR});
    };image.onerror=()=>{throw Error('Local PNG decode failed');};image.src=api.getImageUrl('assets/color.png');
    const unsub=ctx.subscribe(state=>{latest=state;emit('P06_MIXED_ASSET_STATE',{state});});
    const receive=e=>{if(e.source!==parent||!latest)return;if(e.data?.type==='P06_MIXED_ASSET_ANSWER')ctx.submit({kind:'flashcard',reviewed:true},latest.revision);if(e.data?.type==='P06_MIXED_ASSET_FINISH')ctx.requestFinish(latest.revision);};
    window.addEventListener('message',receive);
    return ()=>{disposed=true;unsub();window.removeEventListener('message',receive);image.onload=null;image.onerror=null;g.useProgram(null);g.deleteBuffer(buffer);g.deleteBuffer(uvBuffer);g.deleteTexture(texture);g.deleteProgram(program);g.deleteShader(vs);g.deleteShader(fs);canvas.remove();emit('P06_MIXED_ASSET_CLEANUP');};
  }`;
  return {source,texture,model,inputs:[{path:'assets/color.png',bytes:texture},{path:'assets/mesh.glb',bytes:model}]};
}
