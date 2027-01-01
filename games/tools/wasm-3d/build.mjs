// Dependency-free scalar and SIMD WebAssembly build. Use node tools/wasm-3d/build.mjs.
// Only the new WASM packages are build targets. No external runtime or imports.
import {writeFile,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {addPhysics,physicsBase} from './physics.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'../..');
const destinations=[
  'standard-study-games/car-parking-3d-wasm','standard-study-games/cargo-crane-3d-wasm',
  'standard-study-games/maze-3d-wasm','standard-study-games/crystal-arena-3d-wasm',
  'study-session-games/crystal-arena-3d-wasm','study-session-games/boss-arena-3d-wasm'
];

// Encode nested expressions in stack order. All offsets below are byte offsets.
const I=0x7f,D=0x7c,functions=[];
const uint=n=>n<128?[n]:[128|(n&127),...uint(n>>>7)];
const bytes=list=>list.flat(Infinity);
const vec=list=>[uint(list.length),list];
const sized=body=>[uint(bytes(body).length),body];
const name=s=>sized([...Buffer.from(s)]);
const section=(id,body)=>[id,sized(body)];
const num=v=>{const buf=Buffer.alloc(8);buf.writeDoubleLE(v);return [0x44,...buf];};
const int=n=>{if(n<0||n>63)throw Error('Small positive constant required');return [0x41,n];};
const get=i=>[0x20,i],set=(i,v)=>[v,0x21,i];
const load=(offset,ptr=int(0))=>[ptr,0x2b,3,uint(offset)];
const store=(offset,v,ptr=int(0))=>[ptr,v,0x39,3,uint(offset)];
const writeFlags=(ptr,v)=>[ptr,v,0x36,2,uint(32)];
const op=code=>(a,b)=>[a,b,code];
const add=op(0xa0),sub=op(0xa1),mul=op(0xa2),div=op(0xa3),max=op(0xa5);
const lt=op(0x63),gt=op(0x64),le=op(0x65),ge=op(0x66);
const and=op(0x71),or=op(0x72),plus=op(0x6a),minus=op(0x6b);
const abs=a=>[a,0x99],sqrt=a=>[a,0x9f],square=a=>mul(a,a);
const norm=(...a)=>sqrt(a.map(square).reduce(add));
const choose=(condition,yes,no)=>[yes,no,condition,0x1b];
const early=(condition,value)=>[condition,0x04,0x40,value,0x0f,0x0b];
const doubles=n=>Array(n).fill(D);
function define(label,params,result,locals,body){
  const index=functions.length;
  functions.push({label,params,result,locals,body});
  return (...args)=>[args,0x10,index];
}

function defineGraphics(simd){
  // Matrix at 0, six planes at 128, projected scale at 368.
  // Interleave opposing plane coefficients. A 128-bit load then picks up one
  // double from each plane, while the scalar target can use individual offsets.
  // The renderer updates these once per camera rather than once per mesh.
  const m=i=>load(8*i);
  const planes=Array.from({length:6},(_,i)=>Array.from({length:5},(_,j)=>128+80*(i>>1)+16*j+8*(i%2)));
  const dot=([a,b,c,d],x,y,z)=>add(add(add(mul(load(a),x),mul(load(b),y)),mul(load(c),z)),load(d));
  const depth=(x,y,z)=>dot([24,56,88,120],x,y,z);
  define('camera',[],[],[],[
    planes.map((plane,i)=>[
      plane.slice(0,4).map((offset,j)=>store(offset,(i%2?add:sub)(m(4*j+3),m(4*j+(i>>1))))),
      store(plane[4],norm(...plane.slice(0,3).map(n=>load(n))))
    ]),
    store(368,max(norm(m(0),m(4),m(8)),norm(m(1),m(5),m(9))))
  ]);
  function outsidePair(p){
    const vector=opcode=>[0xfd,uint(opcode)];
    const splat=value=>[value,vector(20)];
    const coeff=j=>[int(0),vector(0),4,uint(p[j])];
    const sum=(x,y)=>[x,y,vector(240)],difference=(x,y)=>[x,y,vector(241)];
    const term=j=>[coeff(j),splat(get(j)),vector(242)];
    const d=sum(sum(sum(term(0),term(1)),term(2)),coeff(3));
    const threshold=difference(difference(splat(num(0)),[splat(get(3)),coeff(4),vector(242)]),splat(get(4)));
    return [d,threshold,vector(73),vector(83)]; // f64x2.lt, v128.any_true
  }
  const sphere=define('sphere',doubles(5),[I],[],[
    simd?[0,2,4].map(i=>early(outsidePair(planes[i]),int(0))):planes.map(p=>early(lt(dot(p,get(0),get(1),get(2)),sub(sub(num(0),mul(get(3),load(p[4]))),get(4))),int(0))),
    int(1)
  ]);

  // One call per box combines bound construction, rejection and screen size.
  // The projected radius is negative only for culled objects.
  define('project',doubles(7),[D],doubles(3),[
    set(7,mul(num(.5),norm(get(3),get(4),get(5)))),
    set(8,add(get(2),mul(num(.5),get(5)))),
    early([sphere(get(0),get(1),get(8),get(7),num(0)),0x45],num(-1)),
    set(9,depth(get(0),get(1),get(8))),
    early(le(get(9),num(.001)),num(Infinity)),
    div(mul(mul(get(7),get(6)),load(368)),get(9))
  ]);
  // Maze polygon rejection uses the intersection of vertex outcodes.
  define('outcode',doubles(3),[I],[],planes.map((p,i)=>
    choose(lt(dot(p,get(0),get(1),get(2)),num(0)),int(1<<i),int(0))).reduce(or));

  // Boss Arena tests the positive support vertex of each scenery box.
  define('box',doubles(6),[I],[],[
    planes.map(p=>{
      const support=i=>choose(ge(load(p[i]),num(0)),get(i+3),get(i));
      return early(lt(dot(p,support(0),support(1),support(2)),num(-.001)),int(0));
    }),int(1)
  ]);
  define('actor',doubles(13),[I],[],sphere(get(0),get(1),get(2),
    mul(get(3),norm(...Array.from({length:9},(_,i)=>get(i+4)))),num(.001)));

  // Crystal instances at 512. Each record holds x,y,z,r as doubles and
  // two flags in the last eight bytes. Bit 0 = visible, bit 1 = low detail.
  // Process at most 1,280 records per call, then reuse the same scratch space.
  define('crystals',[I,D,D],[],[I,D,D,D,D,D],[
    early([get(0),0x45],[]),early([get(0),[0x41,0x80,0x0a],0x4b],[]),
    set(3,[0x41,0x80,0x04]),
    0x03,0x40,
      set(4,load(0,get(3))),set(5,load(8,get(3))),set(6,load(16,get(3))),set(7,load(24,get(3))),
      set(8,depth(get(4),get(5),get(6))),
      writeFlags(get(3),or(sphere(get(4),get(5),get(6),get(7),num(0)),
        choose(and(gt(get(8),get(7)),lt(
          div(mul(mul(get(7),abs(m(5))),get(1)),max(num(.1),sub(get(8),get(7)))),get(2))),int(2),int(0)))),
      set(3,plus(get(3),int(40))),set(0,minus(get(0),int(1))),get(0),0x0d,0,
    0x0b
  ]);

}

function encode(){return Uint8Array.from(bytes([
  0,97,115,109,1,0,0,0,
  section(1,vec(functions.map(f=>[0x60,vec(f.params),vec(f.result)]))),
  section(3,vec(functions.map((_,i)=>uint(i)))),
  section(5,vec([[1,1,1]])), // one fixed 64 KiB page
  section(7,vec([[name('memory'),2,0],...functions.map((f,i)=>[name(f.label),0,i])])),
  section(10,vec(functions.map(f=>sized([vec(f.locals.map(type=>[1,type])),f.body,0x0b]))))
]));
}
const emitter={I,D,define,doubles,num,int,get,set,load,store,op,uint,add,sub,mul,div,max,
  lt,gt,le,ge,and,or,plus,minus,abs,sqrt,square,norm,choose,early};
if(512+1280*40>physicsBase||physicsBase+768*16+16>65536)throw Error('Invalid workspace layout');
for(const folder of destinations){
  const output=resolve(root,folder);
  const game=folder.split('/')[1].replace('-3d-wasm','');
  for(const simd of [false,true]){
    functions.length=0;
    defineGraphics(simd);
    const graphicsCount=functions.length;
    addPhysics(game,simd,emitter);
    if(functions.length===graphicsCount)throw Error('Missing physics routines for '+game);
    const binary=encode();
    await WebAssembly.compile(binary);
    await writeFile(resolve(output,simd?'assets/vector.wasm':'assets/visibility.wasm'),binary);
  }
  await copyFile(resolve(here,'visibility.js'),resolve(output,'visibility.js'));
}
await import('./scenery.mjs');
await import('./sync-rendering.mjs');
console.log('Built scalar and SIMD modules for',destinations.length,'WASM games.');
