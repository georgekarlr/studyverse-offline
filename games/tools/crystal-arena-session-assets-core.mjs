// Offline authoring only. Runtime consumes the complete baked indexed object and pose palettes.
export function buildSessionAssets(){
 const assets=[];
 function build(name,slots,geometry,clips,poses,radius){
  const v=[],idx=[];
  function tri(a,b,c,slot){
   const u=b.map((x,i)=>x-a[i]),w=c.map((x,i)=>x-a[i]),n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n);
   if(l<1e-9)throw Error('Degenerate face');for(const p of [a,b,c]){idx.push(v.length/10);v.push(...p,...n.map(x=>x/l),...p,slot);}
  }
  function ring(r,y,n,offset=0){return Array.from({length:n},(_,i)=>[Math.cos((i+offset)*Math.PI*2/n)*r,y,Math.sin((i+offset)*Math.PI*2/n)*r]);}
  function sides(a,b,s){for(let i=0;i<a.length;i++){const j=(i+1)%a.length;tri(a[i],b[i],b[j],s);tri(a[i],b[j],a[j],s);}}
  function cap(a,y,s,top){for(let i=0;i<a.length;i++){const j=(i+1)%a.length;if(top)tri([0,y,0],a[j],a[i],s);else tri([0,y,0],a[i],a[j],s);}}
  geometry({tri,ring,sides,cap});
  const frames=Object.values(clips).reduce((n,c)=>n+c.count,0),palette=[];
  for(const [key,clip] of Object.entries(clips))for(let f=0;f<clip.count;f++)for(let s=0;s<slots;s++){
   const {color,glow,metal,layer,y=0,value=0}=poses(key,clip.count===1?0:f/(clip.count-1),s);
   palette.push(1,0,0,0,0,1,0,y,0,0,1,0,1,0,0,0,0,1,0,0,0,0,1,0,...color,glow,metal,layer,value,0);
  }
  const buffer=new ArrayBuffer(32+v.length*4+idx.length*4+palette.length*4);
  new Uint32Array(buffer,0,8).set([0x31414343,1,v.length/10,idx.length,slots,frames,Number(frames>1),0]);
  new Float32Array(buffer,32,v.length).set(v);new Uint32Array(buffer,32+v.length*4,idx.length).set(idx);new Float32Array(buffer,32+(v.length+idx.length)*4).set(palette);
  const path='assets/object-'+name.toLowerCase()+'.bin';assets.push({name,path,buffer,desc:{path,bytes:buffer.byteLength,slots,frames,radius,shadow:true,clips,offset:0,package:name}});
 }
 build('sessionHolder',2,({ring,sides,cap})=>{
  const a=ring(.63,.025,8,.5),b=ring(.63,.16,8,.5),c=ring(.42,.32,8,.5),d=ring(.49,.52,8,.5),e=ring(.34,.60,8,.5),f=ring(.22,.60,8,.5),g=ring(.17,.46,8,.5);
  sides(a,b,0);sides(b,c,0);sides(c,d,0);sides(d,e,1);sides(e,f,1);sides(f,g,1);cap(g,.46,0,true);cap(a,.025,0,false);
 },{base:{start:0,count:1},filled:{start:1,count:1}},(k,t,s)=>({color:s===0?[.27,.34,.43]:k==='filled'?[.32,.75,.88]:[.77,.59,.29],glow:s===1?(k==='filled'?.45:.06):0,metal:s?.7:.25,layer:s?2:1}),.95);
 build('sessionEnergy',2,({tri,ring,sides,cap})=>{
  const p=ring(1.08,.03,10,.5),q=ring(1.08,.20,10,.5),r=ring(.80,.42,10,.5),s=ring(.66,.68,10,.5),u=ring(.92,.81,10,.5),v=ring(.72,.98,10,.5);sides(p,q,0);sides(q,r,0);sides(r,s,0);sides(s,u,0);sides(u,v,0);cap(v,.98,0,true);cap(p,.03,0,false);
  const a=ring(.55,1.43,6,.5),b=ring(.42,2.05,6,.5),top=[0,2.65,0],bottom=[0,.98,0];
  for(let i=0;i<6;i++){const j=(i+1)%6;tri(a[i],b[i],b[j],1);tri(a[i],b[j],a[j],1);tri(b[i],top,b[j],1);tri(a[i],a[j],bottom,1);}
 },{base:{start:0,count:1},ready:{start:1,count:33},gold:{start:34,count:33},retire:{start:67,count:33},emerge:{start:100,count:33}},(k,t,s)=>({color:s===0?[.46,.38,.27]:k==='gold'?[1,.72,.23]:k==='ready'?[.3,.82,1]:[.35,.42,.55],glow:s===0?.06:k==='base'?.06:.65+.23*Math.sin(t*Math.PI*2),metal:s===0?.75:.6,layer:2,y:s===0||k==='base'?0:.09*Math.sin(t*Math.PI*2),value:k==='retire'?Math.max(.001,1-t*t):k==='emerge'?Math.max(.001,t*t*(3-2*t)):1}),2.85);
 build('sessionCollectible',1,({tri,ring})=>{const a=ring(.78,-.16,6,.5),b=ring(.54,.6,6,.5),top=[0,1.16,0],bottom=[0,-1,0];for(let i=0;i<6;i++){const j=(i+1)%6;tri(a[i],b[i],b[j],0);tri(a[i],b[j],a[j],0);tri(b[i],top,b[j],0);tri(a[i],a[j],bottom,0);}}, {base:{start:0,count:1},float:{start:1,count:33}},(k,t)=>({color:[.42,.88,1],glow:.38,metal:.54,layer:2,y:k==='float'?.23*Math.sin(t*Math.PI*2):0}),1.3);
 return assets;
}
