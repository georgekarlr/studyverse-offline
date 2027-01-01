// Shared WebGL renderer for the three independently packaged study games.
import {createGpuTimer,PRESETS} from './graphics-quality.js';
function failAt(code,stage,message){
 const error=new Error(message);error.startup={code,stage,message};return error;
}
const VS=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;layout(location=1) in vec3 normal;
layout(location=2) in vec3 origin;layout(location=3) in vec3 size;
layout(location=4) in vec2 turn;layout(location=5) in vec3 topColor;
layout(location=6) in vec3 northColor;layout(location=7) in vec3 eastColor;
layout(location=8) in vec3 southColor;layout(location=9) in vec3 westColor;
layout(location=10) in vec4 params;
uniform mat4 vp;
out vec3 n,local,world;out vec2 uv;flat out vec4 surface;flat out vec3 paint,border;
void main(){
 vec3 q=pos*size;vec3 nn=normal/max(size,vec3(.0001));
 if(abs(params.z)>.0001){float s=sin(params.z),c=cos(params.z);mat2 spin=mat2(c,s,-s,c);q.yz=spin*(q.yz-vec2(0.,size.z*.5))+vec2(0.,size.z*.5);nn.yz=spin*nn.yz;}
 mat2 rot=mat2(turn.x,turn.y,-turn.y,turn.x);q.xy=rot*q.xy;nn.xy=rot*nn.xy;
 n=nn;local=pos;world=origin+q;
 vec3 a=abs(normal);paint=a.z>=max(a.x,a.y)?topColor:a.x>a.y?(normal.x>0.?eastColor:westColor):(normal.y>0.?southColor:northColor);
 uv=(a.z>max(a.x,a.y)?pos.xy:a.x>a.y?pos.yz:pos.xz)*clamp(max(size.x,size.y)*.06,1.,64.);
 border=northColor;surface=params;gl_Position=vp*vec4(world,1.);
}`;
const FS=`#version 300 es
precision highp float;
in vec3 n,local,world;in vec2 uv;flat in vec4 surface;flat in vec3 paint,border;
uniform highp sampler2DArray detailMap;uniform float strength;uniform vec3 eye;
out vec4 frag;
void main(){
 // Surface tags are constant for the whole instance. Unlit road paint
 // and study indicators bypass the material and view-dependent stages.
 if(surface.y<1.){
  vec2 p=local.xy*2.;
  float r2=dot(p,p);
  float opacity=1.-smoothstep(.05,1.,r2);
  if(surface.w< -1.5)opacity=mix(opacity,1.-smoothstep(.02,.48,r2),.22);
  if(surface.w< -2.5){
   vec2 offset=p-vec2(.11,.15);
   opacity=max(opacity,.7*(1.-smoothstep(.01,.58,dot(offset,offset))));
  }
  frag=vec4(paint,surface.y*opacity);return;
 }
 if(surface.w>3.5){
  // A maze tile is one quad. Filter its border at the current zoom.
  vec2 px=max(fwidth(local.xy),vec2(.0001));
  vec2 d=vec2(.5)-abs(local.xy);
  vec2 edge=clamp((vec2(.009)-d)/px+.5,0.,1.);
  frag=vec4(mix(paint,border,max(edge.x,edge.y)),1.);return;
 }
 if(surface.w>1.5){
  // Asphalt and concrete are matte. Grain is anchored in world space,
  // including across changes in lot size and camera direction.
  bool yard=surface.w>2.5;
  vec2 groundUV=world.xy*(yard ? .25 : .005);
  float grain=strength>0.?(texture(detailMap,vec3(groundUV,3.)).r-.5)*strength*.44:0.;
  float joint=0.;
  if(yard){
   float u=(world.x+.5)*.25;
   float span=max(fwidth(u),.0001);
   float distanceToJoint=abs(fract(u+.5)-.5);
   joint=clamp((.0035-distanceToJoint)/span+.5,0.,1.)*min(1.,.007/span);
  }
  frag=vec4(paint*(.93+grain-.15*joint),1.);return;
 }
 if(surface.w>.5){frag=vec4(paint,1.);return;}
 vec3 N=normalize(n),L=normalize(vec3(-.38,-.54,.78));
 float diffuse=max(dot(N,L),0.);
 vec3 ambient=mix(vec3(.48,.42,.39),vec3(.57,.61,.67),N.z*.5+.5);
 vec3 lit=paint*(ambient+vec3(.44,.41,.37)*diffuse);
 if(strength>0.){
  vec3 V=normalize(eye-world);
  float spec=pow(max(dot(N,normalize(L+V)),0.),surface.x==0.?42.:15.);
  float grain=(texture(detailMap,vec3(uv,surface.x)).r-.5)*strength;
  lit=lit*(1.+grain)+vec3(.92,.91,.85)*spec*(surface.x==0.?.19:surface.x==2.?.10:.025);
 }
 frag=vec4(lit,1.);
}`;
const STRIDE=27,MAX=16384,colors=new Map(),defaults=Object.freeze({});
function rgb(v){let c=colors.get(v);if(c)return c;c=typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v)?[parseInt(v.slice(1,3),16)/255,parseInt(v.slice(3,5),16)/255,parseInt(v.slice(5,7),16)/255]:[1,1,1];if(colors.size<256)colors.set(v,c);return c;}
export function check(gl,stage){const e=gl.getError();if(e===gl.NO_ERROR)return;throw failAt([1280,1281,1282,1285,1286,37442].includes(e)?e:'unknown_error',stage,'Graphics operation unavailable. Retry launch.');}
function program(gl){let v,f,p;function compile(type,s){const x=gl.createShader(type);if(!x)throw failAt('unknown_error','compile','Graphics shader allocation failed.');gl.shaderSource(x,s);gl.compileShader(x);return x}try{v=compile(gl.VERTEX_SHADER,VS);f=compile(gl.FRAGMENT_SHADER,FS);p=gl.createProgram();if(!p)throw failAt('unknown_error','compile','Graphics program could not be linked or allocated.');gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw failAt('unknown_error','compile','Graphics program could not be linked or allocated.');return p;}catch(e){if(p)gl.deleteProgram(p);throw e;}finally{if(v)gl.deleteShader(v);if(f)gl.deleteShader(f);}}
export function backend(gl,assets){
 const clip=assets.visibility;
 const shadowLevels={off:0,low:1,medium:2,high:3};
 let shadows=2;
 const owned=new Map(),groups=new Map(),blocked=new Set(),timer=createGpuTimer(gl);let closed=false,frame=0,highUploads=0,quality=PRESETS.Auto,stats,meshBytes=0,instanceBytes=0,textureBytes=4,p,neutral,texture,textureOn=false;
 function own(h,fn){if(!h)throw Error('Graphics resource unavailable.');owned.set(h,fn);return h}
 function release(h){const fn=owned.get(h);if(fn){owned.delete(h);try{fn(h)}catch{}}}
 function dispose(lost=false){if(closed)return;closed=true;timer.dispose(lost);if(!lost)for(const h of [...owned.keys()].reverse())release(h);owned.clear();groups.clear();geometry.clear();}
 const buffer=()=>own(gl.createBuffer(),h=>gl.deleteBuffer(h)),vao=()=>own(gl.createVertexArray(),h=>gl.deleteVertexArray(h));
 function attrib(loc,size,stride,offset,divisor=0){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,stride,offset);if(divisor)gl.vertexAttribDivisor(loc,divisor)}
 function makeTexture(size,pixels){const t=own(gl.createTexture(),h=>gl.deleteTexture(h));const alignment=gl.getParameter(gl.UNPACK_ALIGNMENT);try{gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.R8,size,size,4,0,gl.RED,gl.UNSIGNED_BYTE,pixels);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,size>1?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.REPEAT);if(size>1)gl.generateMipmap(gl.TEXTURE_2D_ARRAY);check(gl,'upload');return t;}catch(e){release(t);throw e;}finally{gl.pixelStorei(gl.UNPACK_ALIGNMENT,alignment);}}
 // Separate opaque/transparent instance groups borrow the same resident geometry.
 const geometry=new Map();
 function mesh(name,model){let g=geometry.get(name);if(g)return g;let v,i;try{v=buffer();i=buffer();gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,model.vertices,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,i);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.indices,gl.STATIC_DRAW);check(gl,'upload');g={v,i,count:model.indices.length,bytes:model.vertices.byteLength+model.indices.byteLength,refs:0};geometry.set(name,g);meshBytes+=g.bytes;return g;}catch(e){release(v);release(i);throw e;}finally{gl.bindBuffer(gl.ARRAY_BUFFER,null);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null)}}
 function allocate(name,modelKey,model){let a,b,g;try{g=mesh(modelKey,model);a=vao();b=buffer();gl.bindVertexArray(a);gl.bindBuffer(gl.ARRAY_BUFFER,g.v);attrib(0,3,24,0);attrib(1,3,24,12);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.i);gl.bindBuffer(gl.ARRAY_BUFFER,b);attrib(2,3,STRIDE*4,0,1);attrib(3,3,STRIDE*4,12,1);attrib(4,2,STRIDE*4,24,1);for(let k=0;k<5;k++)attrib(5+k,3,STRIDE*4,32+k*12,1);attrib(10,4,STRIDE*4,92,1);check(gl,'upload');const batch={name,modelKey,a,b,count:g.count,capacity:0,previous:null,valid:0,data:new Float32Array(STRIDE*16),used:0,last:frame,alpha:name.startsWith('alpha:')};g.refs++;groups.set(name,batch);return batch;}catch(e){release(a);release(b);if(g&&!g.refs){geometry.delete(modelKey);meshBytes-=g.bytes;release(g.i);release(g.v)}throw e;}finally{gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null)}}
 function evict(name,g){release(g.a);release(g.b);groups.delete(name);instanceBytes-=g.capacity;const m=geometry.get(g.modelKey);if(m&&!--m.refs){geometry.delete(g.modelKey);meshBytes-=m.bytes;release(m.i);release(m.v)}}
 function acquire(name,projected,alpha){const key=(alpha?'alpha:':'')+name,detailed=!alpha&&quality.mode!=='Low'&&projected>=quality.lod&&assets.high[name]&&!blocked.has(name);let g;if(detailed){const hi='high:'+name;g=groups.get(hi);if(!g&&highUploads<2){highUploads++;try{g=allocate(hi,hi,assets.high[name]);}catch(e){if(gl.isContextLost())throw e;blocked.add(name);}}if(g)return g;}if(assets.high[name])stats.lod++;g=groups.get(key);if(!g){if(!assets.base[name])throw Error('Required model unavailable.');g=allocate(key,name,assets.base[name]);}return g;}
 try{
 p=own(program(gl),h=>gl.deleteProgram(h));neutral=makeTexture(1,new Uint8Array([128,128,128,128]));texture=neutral;const u=Object.fromEntries(['vp','eye','detailMap','strength'].map(n=>[n,gl.getUniformLocation(p,n)]));gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);check(gl,'init');
 // Base geometry is small and always available, including on the first frame.
 // High detail streams in at two meshes per frame and stays until Low is selected.
 for(const [name,model] of Object.entries(assets.base))mesh(name,model);
 function begin(vp,background,settings,eye,shadow){
  shadows=shadowLevels[shadow]??(settings.mode==='Low'||!settings.texture?1:2);
  frame++;highUploads=0;quality=settings;clip.update(vp);stats={started:performance.now(),uploadBytes:0,skips:0,draws:0,triangles:0,culled:0,lod:0,newGpuMs:timer.poll()};
  for(const [n,g] of groups){if((quality.mode==='Low'||frame-g.last>240)&&n.startsWith('high:'))evict(n,g);else g.used=0;}
  if(Boolean(settings.texture)!==textureOn){textureOn=Boolean(settings.texture);if(texture!==neutral)release(texture);texture=neutral;textureBytes=4;if(textureOn)try{texture=makeTexture(assets.size,assets.pixels);textureBytes+=Math.ceil(assets.pixels.byteLength*4/3)}catch(e){if(gl.isContextLost())throw e;}}
  timer.start();const c=rgb(background);gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);gl.clearColor(...c,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(p);gl.uniformMatrix4fv(u.vp,false,vp);gl.uniform3fv(u.eye,eye);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);gl.uniform1i(u.detailMap,0);gl.uniform1f(u.strength,texture===neutral?0:.36);
 }
 function model(x,y,z,w,d,h,palette,angle=0,name='block',material=0,options=defaults){
  if(!Number.isFinite(x+y+z+w+d+h+angle)||w<=0||d<=0||h<=0)return;
  if(options.contact&&!shadows)return;
  const projected=clip.project(x,y,z,w,d,h,gl.drawingBufferHeight);if(projected<0){stats.culled++;return}
  const opacity=options.contact?(shadows===1 ? .23 : shadows===2 ? .38 : .45):(options.opacity??1);
  const g=acquire(name,projected,opacity<1);g.last=frame;
  if(g.used>=STRIDE*MAX)throw Error('Scene instance budget exceeded.');
  if(g.used+STRIDE>g.data.length){const data=new Float32Array(Math.min(STRIDE*MAX,g.data.length*2));data.set(g.data);g.data=data;}
  const at=g.used,data=g.data,top=palette[0],side=palette[1]||top,other=palette[2]||side;
  data[at]=x;data[at+1]=y;data[at+2]=z;data[at+3]=w;data[at+4]=d;data[at+5]=h;
  data[at+6]=Math.cos(angle);data[at+7]=Math.sin(angle);
  for(let j=0;j<5;j++)data.set(rgb(palette.length>=5?palette[j]:j===0?top:j%2?side:other),at+8+j*3);
  data[at+23]=Math.max(0,Math.min(3,material));data[at+24]=opacity;
  data[at+25]=options.spin||0;data[at+26]=options.contact?-shadows:options.surface||(options.unlit?1:0);g.used+=STRIDE;
 }
 // Track the valid prefix of this particular GPU allocation. A resize
 // invalidates it. Retain the last submitted CPU array as a comparison source.
 function draw(g){
  if(!g.used)return;
  gl.bindVertexArray(g.a);
  const bytes=g.used*4;
  if(bytes>g.capacity){
   let size=Math.max(4096,g.capacity);
   while(size<bytes)size*=2;
   gl.bindBuffer(gl.ARRAY_BUFFER,g.b);
   gl.bufferData(gl.ARRAY_BUFFER,size,gl.DYNAMIC_DRAW);check(gl,'upload');
   instanceBytes+=size-g.capacity;g.capacity=size;g.valid=0;
  }
  const current=g.data,old=g.previous,n=Math.min(g.used,g.valid);
  let first=0,last=g.used;
  while(first<n&&old[first]===current[first])first++;
  if(first===last)stats.skips++;
  else{
   if(g.used<=g.valid)while(last>first&&old[last-1]===current[last-1])last--;
   gl.bindBuffer(gl.ARRAY_BUFFER,g.b);
   gl.bufferSubData(gl.ARRAY_BUFFER,first*4,current,first,last-first);
   stats.uploadBytes+=(last-first)*4;
   g.data=old&&old.length>=current.length?old:new Float32Array(current.length);
   g.previous=current;g.valid=g.used;
  }
  gl.drawElementsInstanced(gl.TRIANGLES,g.count,gl.UNSIGNED_SHORT,0,g.used/STRIDE);
  stats.draws++;stats.triangles+=g.count/3*g.used/STRIDE;
 }
 return {begin,model,end(){for(const g of groups.values())if(!g.alpha)draw(g);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);try{for(const g of groups.values())if(g.alpha)draw(g)}finally{gl.depthMask(true);gl.disable(gl.BLEND);gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);timer.end();}return {...stats,cpuMs:performance.now()-stats.started,gpuMs:timer.value(),resident:geometry.size,assetBytes:meshBytes+textureBytes+instanceBytes}},dispose};
 }catch(e){dispose(gl.isContextLost());throw e;}
}
