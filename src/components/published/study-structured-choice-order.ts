/** Stable learner-only option ordering.
 * Creator order may be the answer to Matching/Ordering, so never render it
 * unchanged on a new attempt. The shuffle uses only learner-public IDs and
 * a published item ID (no private answer key, random render or network).
 * Saved response order always overrides this seed when resuming practice.
 */
export function shuffledStudyChoiceIds(
 ids:readonly string[],itemId:string,purpose:'matching'|'ordering'
):string[]{
 const result=[...ids];
 if(result.length<2)return result;
 const seed=JSON.stringify([itemId,purpose,ids]);
 let state=2166136261;
 for(let i=0;i<seed.length;i++)
  state=Math.imul(state^seed.charCodeAt(i),16777619)>>>0;
 state||=1;
 for(let i=result.length-1;i>0;i--){
  state^=state<<13;state^=state>>>17;state^=state<<5;
  const j=(state>>>0)%(i+1);
  [result[i],result[j]]=[result[j],result[i]];
 }
 if(result.every((id,i)=>id===ids[i]))
  result.push(result.shift()!);
 return result;
}
