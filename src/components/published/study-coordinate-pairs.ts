/** Pure, presentation-only X/Y pairing. Canonical item content remains
 * points[{id,x,y}] and practice remains completion-only.
 */
export type CoordinatePoint={id:string;x:number;y:number};
export type CoordinateMatch={y:string;x:string};

function hash(input:string):number{
 let value=2166136261;
 for(let i=0;i<input.length;i++)value=Math.imul(value^input.charCodeAt(i),16777619);
 return value>>>0;
}
function shuffle(ids:readonly string[],seed:string):string[]{
 const order=[...ids];
 let state=hash(seed)||1;
 for(let i=order.length-1;i>0;i--){
  state^=state<<13;state^=state>>>17;state^=state<<5;
  const j=(state>>>0)%(i+1);
  [order[i],order[j]]=[order[j],order[i]];
 }
 return order;
}
const same=(a:readonly string[],b:readonly string[])=>a.length===b.length&&
 a.every((id,i)=>id===b[i]);
const rotate=(ids:readonly string[]):string[]=>[...ids.slice(1),ids[0]];

/** Stable on refresh and account-safe: no secret answer key or random render-time change.
 * For two points, different left/right orders take precedence over both
 * columns being non-original (mathematically impossible at n=2).
 */
export function coordinateColumnOrder(points:readonly CoordinatePoint[],itemId:string):{y:string[];x:string[]}{
 const ids=points.map(point=>point.id);
 const seed=JSON.stringify([itemId,points]);
 let y=shuffle(ids,seed+':y');
 let x=shuffle(ids,seed+':x');
 if(ids.length>=3){
  if(same(y,ids))y=rotate(y);
  if(same(x,ids))x=rotate(x);
 }
 if(ids.length>1&&same(y,x)){
  x=rotate(x);
  if(ids.length>=3&&same(x,ids))x=rotate(x);
 }
 return {y,x};
}
export function readCoordinateMatches(input:unknown,points:readonly CoordinatePoint[]):Map<string,string>{
 if(!input||typeof input!=='object'||Array.isArray(input))return new Map();
 const pairs=(input as {pairs?:unknown}).pairs;
 if(!Array.isArray(pairs)||pairs.length>points.length)return new Map();
 const ids=new Set(points.map(p=>p.id));
 const result=new Map<string,string>(),usedX=new Set<string>();
 for(const pair of pairs){
  if(!pair||typeof pair!=='object'||Array.isArray(pair))return new Map();
  const {y,x}=pair as {y?:unknown;x?:unknown};
  if(typeof y!=='string'||typeof x!=='string'||!ids.has(y)||!ids.has(x)||
    result.has(y)||usedX.has(x))return new Map();
  result.set(y,x);usedX.add(x);
 }
 return result;
}
export function connectCoordinateMatch(current:ReadonlyMap<string,string>,yId:string,xId:string):Map<string,string>{
 const next=new Map([...current].filter(([y,x])=>y!==yId&&x!==xId));
 next.set(yId,xId);
 return next;
}
export function coordinatePairDraft(matches:ReadonlyMap<string,string>,points:readonly CoordinatePoint[]):{pairs:CoordinateMatch[]}{
 return {pairs:points.filter(p=>matches.has(p.id)).map(p=>({y:p.id,x:matches.get(p.id)!}))};
}
