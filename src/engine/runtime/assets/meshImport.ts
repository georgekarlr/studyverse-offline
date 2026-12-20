import { UNIVERSAL_SESSION_GLB_LIMITS } from '../sessionGlbPreflight.js';

// Authoring only. Emit indexed buffers for the existing GLB builder and validators.
type Limits={maxVertices:number;maxTriangles:number;maxInputBytes:number;maxTextBytes:number};
type Header={vertices:number;faces:number;fields:string[];read:()=>number;readCount:()=>number;readIndex:()=>number;finish:()=>void};
const types:Record<string,[number,'getUint8'|'getInt8'|'getUint16'|'getInt16'|'getUint32'|'getInt32'|'getFloat32'|'getFloat64']>={
  uchar:[1,'getUint8'],uint8:[1,'getUint8'],char:[1,'getInt8'],int8:[1,'getInt8'],
  ushort:[2,'getUint16'],uint16:[2,'getUint16'],short:[2,'getInt16'],int16:[2,'getInt16'],
  uint:[4,'getUint32'],uint32:[4,'getUint32'],int:[4,'getInt32'],int32:[4,'getInt32'],
  float:[4,'getFloat32'],float32:[4,'getFloat32'],double:[8,'getFloat64'],float64:[8,'getFloat64'],
};
function invalid():never{
  throw Error('Choose a static PLY or OFF mesh with XYZ vertices and indexed triangle or convex quad faces.');
}
function numberToken(raw:string){
  if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(raw))invalid();
  const n=Number(raw);
  return Number.isFinite(n)?n:invalid();
}

// Read tokens incrementally. Splitting a large mesh into millions of strings can exhaust a tab.
function ascii(bytes:Uint8Array,start:number,comments:boolean,limits:Limits){
  if(bytes.length>limits.maxTextBytes)throw Error('Use binary PLY for meshes over 32 MiB.');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(start));
  let at=0;
  function skip(){
    while(at<text.length){
      if(/\s/.test(text[at]))at++;
      else if(comments&&text[at]==='#'){
        const end=text.indexOf('\n',at);
        at=end<0?text.length:end+1;
      }else break;
    }
  }
  function token(){
    skip();
    const begin=at;
    while(at<text.length&&!/\s/.test(text[at])){
      if(at-begin>=64)invalid();
      at++;
    }
    if(at===begin)invalid();
    return text.slice(begin,at);
  }
  const read=()=>numberToken(token());
  return {token,read,readCount:read,readIndex:read,finish(){skip();if(at!==text.length)invalid();}};
}

function ply(bytes:Uint8Array,limits:Limits):Header{
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let offset=0;
  function line(){
    const start=offset;
    while(offset<bytes.length&&offset<65536&&bytes[offset]!==10)offset++;
    if(offset>=bytes.length||offset>=65536||offset-start>4096)invalid();
    return decoder.decode(bytes.subarray(start,offset++)).trim();
  }
  if(line()!=='ply')invalid();
  const match=/^format (ascii|binary_little_endian|binary_big_endian) 1\.0$/.exec(line());
  if(!match)invalid();
  let vertices=0,faces=0,countType='',indexType='';
  const fields:string[]=[],scalars:string[]=[];
  for(;;){
    const text=line();
    if(text==='end_header')break;
    if(!text||/^(?:comment|obj_info)(?:\s|$)/.test(text))continue;
    const row=text.split(/\s+/);
    if(row[0]==='element'&&row.length===3&&/^[1-9]\d*$/.test(row[2])){
      if(row[1]==='vertex'&&!vertices)vertices=Number(row[2]);
      else if(row[1]==='face'&&vertices&&!faces)faces=Number(row[2]);
      else invalid();
    }else if(row[0]==='property'&&vertices&&!faces&&row.length===3&&Object.hasOwn(types,row[1])){
      if(fields.length>=24||fields.includes(row[2]))invalid();
      scalars.push(row[1]);fields.push(row[2]);
    }else if(faces&&!countType&&row.length===5&&row[0]==='property'&&row[1]==='list'&&
        (row[4]==='vertex_indices'||row[4]==='vertex_index')){
      for(const type of row.slice(2,4)){
        if(!Object.hasOwn(types,type)||types[type][1].startsWith('getFloat'))invalid();
      }
      countType=row[2];indexType=row[3];
    }else invalid();
  }
  if(!countType||!fields.includes('x')||!fields.includes('y')||!fields.includes('z'))invalid();
  const common={vertices,faces,fields};
  if(match[1]==='ascii')return {...common,...ascii(bytes,offset,false,limits)};
  const little=match[1]==='binary_little_endian';
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const stride=scalars.reduce((n,t)=>n+types[t][0],0);
  if(vertices*stride+faces*(types[countType][0]+3*types[indexType][0])>bytes.length-offset)invalid();
  function scalar(type:string){
    const [size,method]=types[type];
    if(offset+size>bytes.length)invalid();
    const n=view[method](offset,little);
    offset+=size;
    return Number.isFinite(n)?n:invalid();
  }
  let column=0;
  return {...common,read:()=>scalar(scalars[column++%scalars.length]),readCount:()=>scalar(countType),
    readIndex:()=>scalar(indexType),finish(){if(offset!==bytes.length)invalid();}};
}
function off(bytes:Uint8Array,limits:Limits):Header{
  const data=ascii(bytes,0,true,limits);
  if(data.token()!=='OFF')invalid();
  const vertices=data.read(),faces=data.read(),edges=data.read();
  if(!Number.isSafeInteger(edges)||edges<0)invalid();
  return {...data,vertices,faces,fields:['x','y','z']};
}

export async function parseIndexedMesh(format:'ply'|'off',bytes:Uint8Array,limits:Limits){
  if(!bytes.length||bytes.length>limits.maxInputBytes)invalid();
  const input=format==='ply'?ply(bytes,limits):off(bytes,limits);
  const {vertices,faces,fields}=input;
  if(!Number.isSafeInteger(vertices)||vertices<3||vertices>limits.maxVertices||
    !Number.isSafeInteger(faces)||faces<1||faces>limits.maxTriangles||
    vertices*fields.length+faces*4>bytes.length)invalid();
  const xyz=['x','y','z'].map(key=>fields.indexOf(key));
  const normal=['nx','ny','nz'].map(key=>fields.indexOf(key));
  const uv=[['u','v'],['s','t'],['texture_u','texture_v']].find(pair=>pair.every(key=>fields.includes(key)));
  // Canonical output always has positions and normals, even when normals are generated.
  const indexBudget=UNIVERSAL_SESSION_GLB_LIMITS.maxElements-vertices*(uv?8:6);
  if(faces*3>indexBudget)throw Error('Mesh exceeds the GLB geometry budget. Split it into smaller models.');
  const positions=new Float32Array(vertices*3);
  const normals=normal.every(i=>i>=0)?new Float32Array(vertices*3):undefined;
  const texCoords=uv?new Float32Array(vertices*2):undefined;
  const u=uv?fields.indexOf(uv[0]):-1,v=uv?fields.indexOf(uv[1]):-1;
  const values=new Float32Array(fields.length);
  for(let i=0;i<vertices;i++){
    if(i&&i%16384===0)await new Promise<void>(resolve=>setTimeout(resolve,0));
    for(let j=0;j<fields.length;j++){
      values[j]=input.read();
      if(!Number.isFinite(values[j]))invalid();
    }
    for(let j=0;j<3;j++){
      positions[3*i+j]=values[xyz[j]];
      if(normals)normals[3*i+j]=values[normal[j]];
    }
    if(texCoords){texCoords[2*i]=values[u];texCoords[2*i+1]=values[v];}
  }
  const output=new Uint32Array(Math.min(indexBudget,3*limits.maxTriangles,faces*6));
  let written=0;
  function index(){
    const i=input.readIndex();
    return Number.isSafeInteger(i)&&i>=0&&i<vertices?i:invalid();
  }
  function triangle(a:number,b:number,c:number){
    if(written+3>output.length)throw Error('Mesh exceeds the GLB geometry budget. Split it into smaller models.');
    if(a===b||b===c||a===c)invalid();
    output[written++]=a;output[written++]=b;output[written++]=c;
  }
  for(let i=0;i<faces;i++){
    if(i&&i%32768===0)await new Promise<void>(resolve=>setTimeout(resolve,0));
    const count=input.readCount();
    if(count!==3&&count!==4)invalid();
    const a=index(),b=index(),c=index();
    triangle(a,b,c);
    if(count===4){
      const d=index();
      if(d===b)invalid();
      triangle(a,c,d);
    }
  }
  input.finish();
  const warnings=fields.some(k=>['red','green','blue','alpha'].includes(k))
    ?['Vertex colors are omitted. Apply a material in your game.']:[];
  return {primitive:{positions,normals,texCoords,indices:output.subarray(0,written)},triangles:written/3,warnings};
}
