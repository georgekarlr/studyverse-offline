// Cross-profile identity: retain queue order, type and all canonical item data.
// Database-generated record IDs and timestamps belong to the full persistence digest.
export function projectWorkloadItems(items){
  if(!Array.isArray(items)||items.length===0)throw Error('Missing workload items');
  return items.map(({position,item_type,data},index)=>{
    if(position!==index||typeof item_type!=='string'||data?.item_type!==item_type)throw Error('Invalid workload item order or type');
    return {position,item_type,data};
  });
}
