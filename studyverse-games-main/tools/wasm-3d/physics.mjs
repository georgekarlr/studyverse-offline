// Each game gets just its own simulation routines. Both targets have the same
// ABI and arithmetic order. Coordinates use f64, as in the JS simulation.
// Memory: 0..51711 camera and rendering scratch, 52224..65535 physics.
// Physics pointers are relative to the start of the physics scratch area.
export const physicsBase=52224;
export function addPhysics(game,simd,ops){
  const {I,D,define,doubles,num,int,get,set,load,store,op,uint,add,sub,mul,div,max,
    lt,gt,le,ge,and,or,plus,minus,abs,sqrt,square,norm,choose,early}=ops;
  const min=op(0xa4),clamp=(v,lo,hi)=>max(lo,min(hi,v));
  const read=(i,ptr)=>load(physicsBase+8*i,ptr);
  const write=(i,value,ptr)=>store(physicsBase+8*i,value,ptr);
  const when=(test,body)=>[test,0x04,0x40,body,0x0b];
  const vec=code=>[0xfd,uint(code)];
  const pair=(x,y)=>[x,vec(20),y,vec(34),1];
  const vectorLoad=(index,ptr)=>[ptr,vec(0),3,uint(physicsBase+8*index)];
  const vectorStore=(index,ptr,v)=>[ptr,v,vec(11),3,uint(physicsBase+8*index)];
  const scale=(v,s)=>[v,s,vec(20),vec(242)];
  // p += velocity * dt. In the SIMD build each lane is one world axis.
  function integrate(ptr,dt){
    if(simd)return vectorStore(0,ptr,[vectorLoad(0,ptr),scale(vectorLoad(2,ptr),dt),vec(240)]);
    return [0,1].map(i=>write(i,add(read(i,ptr),mul(read(i+2,ptr),dt)),ptr));
  }
  function batch(count,ptr,stride,limit,body){
    // Reject negative / excessive counts as unsigned, before touching memory.
    return [early([get(count),0x45],[]),early([get(count),int(limit),0x4b],[]),
      set(ptr,int(0)),0x03,0x40,body,
      set(ptr,plus(get(ptr),int(stride))),set(count,minus(get(count),int(1))),get(count),0x0d,0,0x0b];
  }
  if(game==='car-parking'){
    // Five traffic cars. Rows: x, y, horizontal speed, vertical speed, direction, hit.
    // Args: count, seconds, right boundary, player x/y and padded half extents.
    const ptr=get(7),x=read(0,ptr),y=read(1,ptr),right=get(2);
    define('traffic',[I,...doubles(6)],[],[I],batch(0,7,48,5,[
      integrate(ptr,get(1)),
      when(lt(x,num(67)),[write(0,add(num(67),sub(num(67),x)),ptr),write(4,num(1),ptr)]),
      when(gt(x,right),[write(0,sub(right,sub(x,right)),ptr),write(4,num(-1),ptr)]),
      write(5,choose(and(lt(abs(sub(get(3),x)),get(5)),lt(abs(sub(get(4),y)),get(6))),num(1),num(0)),ptr)
    ]));
  }
  if(game==='cargo-crane'){
    // x, y, vx, vy, dx, dy, dt, speed, maxX, maxY, lane.
    // Apply acceleration and axis-separated collision checks so sliding along
    // the two yard barriers keeps the same X-before-Y resolution order.
    const speed=get(7),dt=get(6),maxX=get(8),maxY=get(9),lane=get(10);
    const blocked=(x,y)=>or(
      and(lt(abs(x),num(.78)),lt(abs(sub(y,sub(lane,num(1)))),num(.78))),
      and(lt(abs(sub(x,maxX)),num(.78)),lt(abs(sub(y,add(lane,num(1)))),num(.78))));
    define('crane',doubles(11),[D],doubles(3),[
      set(11,norm(get(4),get(5))),set(11,choose(gt(get(11),num(0)),get(11),num(1))),
      set(12,min(num(1),mul(dt,num(10)))),
      [0,1].map(i=>[
        write(i,get(i)),
        set(13,add(get(2+i),mul(sub(mul(div(get(4+i),get(11)),speed),get(2+i)),get(12)))),
        write(i+2,choose(lt(abs(get(13)),num(.012)),num(0),get(13)))
      ]),
      integrate(int(0),dt),
      write(0,clamp(read(0),num(0),maxX)),write(1,clamp(read(1),num(0),maxY)),
      when(blocked(read(0),get(1)),[write(0,get(0)),write(2,num(0))]),
      when(blocked(read(0),read(1)),[write(1,get(1)),write(3,num(0))]),
      norm(sub(read(0),get(0)),sub(read(1),get(1)))
    ]);
  }
  if(game==='maze'){
    // Arrow origin, endpoint, elapsed fraction. Rendering still uses JS pixels.
    define('flight',doubles(5),[],[],[
      write(0,get(0)),write(1,get(1)),write(2,sub(get(2),get(0))),write(3,sub(get(3),get(1))),
      integrate(int(0),get(4))
    ]);
    // Closest point on a swept segment, including zero-length stationary hits.
    define('overlap',doubles(6),[I],doubles(4),[
      set(6,sub(get(2),get(0))),set(7,sub(get(3),get(1))),
      set(8,add(square(get(6)),square(get(7)))),
      set(9,choose(gt(get(8),num(0)),clamp(div(add(mul(sub(get(4),get(0)),get(6)),
        mul(sub(get(5),get(1)),get(7))),get(8)),num(0),num(1)),num(0))),
      and(...[0,1].map(i=>lt(abs(sub(get(i+4),add(get(i),mul(get(6+i),get(9))))),num(.42))))
    ]);
  }
  if(game==='boss-arena'){
    // Hero acceleration, input normalization and circular arena boundary.
    // Arguments are position, velocity, input, timestep and movement multiplier.
    define('hero',doubles(8),[D],doubles(6),[
      set(8,norm(get(4),get(5))),
      set(9,max(num(1),get(8))),
      [0,1].map(i=>set(10+i,sub(div(get(4+i),get(9)),get(2+i)))),
      set(12,norm(get(10),get(11))),
      set(13,choose(gt(get(12),num(0)),min(num(1),
        div(mul(div(choose(gt(get(8),num(.06)),num(29),num(38)),num(5)),get(6)),get(12))),num(0))),
      [0,1].map(i=>[write(i,get(i)),write(i+2,add(get(2+i),mul(get(10+i),get(13))))]),
      when(lt(norm(read(2),read(3)),num(.012)),[write(2,num(0)),write(3,num(0))]),
      integrate(int(0),mul(mul(get(6),num(5)),get(7))),
      set(9,norm(read(0),read(1))),
      when(gt(get(9),num(10.3)),[0,1].map(i=>write(i,mul(read(i),div(num(10.3),get(9)))))),
      norm(sub(get(0),read(0)),sub(get(1),read(1)))
    ]);
    // Projectile rows: x, z, vx, vz, age, outcome. Keep damage callbacks in JS.
    const ptr=get(4),x=read(0,ptr),z=read(1,ptr);
    define('orbs',[I,D,D,D],[],[I],batch(0,4,48,7,[
      integrate(ptr,get(1)),write(4,add(read(4,ptr),get(1)),ptr),
      write(5,choose(or(gt(read(4,ptr),num(8)),gt(norm(x,z),num(12))),num(1),
        choose(lt(norm(sub(x,get(2)),sub(z,get(3))),num(.7)),num(2),num(0))),ptr)
    ]));
  }
  if(game==='crystal-arena'){
    // One call per moving golem scans all neighbours. Earlier golems have
    // already moved in this simulation step. The self-distance is zero.
    // First two doubles hold the result, then tightly packed x/z pairs.
    const ptr=get(3),dx=get(4),dz=get(5),s=get(6),k=get(7);
    const position=simd?[
      set(8,[pair(get(1),get(2)),vectorLoad(2,ptr),vec(241)]),
      set(4,[get(8),vec(33),0]),set(5,[get(8),vec(33),1])
    ]:[set(4,sub(get(1),read(2,ptr))),set(5,sub(get(2),read(3,ptr)))];
    define('separate',[I,D,D],[],[I,...doubles(4),...(simd?[0x7b]:[])],[
      write(0,num(0)),write(1,num(0)),
      early([get(0),0x45],[]),early([get(0),[0x41,0x80,0x06],0x4b],[]),
      set(3,int(0)),0x03,0x40,
        position,set(6,add(square(dx),square(dz))),
        when(and(gt(s,num(1e-6)),lt(s,num(1.15*1.15))),[
          set(6,sqrt(s)),set(7,div(sub(num(1.15),s),s)),
          simd?vectorStore(0,int(0),[vectorLoad(0,int(0)),scale(get(8),k),vec(240)]):
            [write(0,add(read(0),mul(dx,k))),write(1,add(read(1),mul(dz,k)))]
        ]),
        set(3,plus(ptr,int(16))),set(0,minus(get(0),int(1))),get(0),0x0d,0,
      0x0b
    ]);
  }
}
