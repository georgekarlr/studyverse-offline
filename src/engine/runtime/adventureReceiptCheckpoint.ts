/** World-state convention for receipt delivery. This is evidence that the
 * guest stored the receipt ID, not proof of its private game economy. */
export function hasAppliedAdventureReceipt(state:unknown,activityId:string):boolean{
  if(!state||typeof state!=='object'||Array.isArray(state)||!Object.hasOwn(state,'appliedReceiptIds'))return false;
  const ids=(state as {appliedReceiptIds:unknown}).appliedReceiptIds;
  return Array.isArray(ids)&&ids.some(id=>id===activityId);
}
