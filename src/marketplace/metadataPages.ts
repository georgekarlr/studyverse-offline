import type {MarketplacePage} from './api';

export const ownedGamesChanged='sv-owned-games-changed';

// A partial page list cannot establish that a game has no newer revision.
export async function collectMarketplaceItems<T extends {publicationId:string}>(
  load:(cursor:string|null)=>Promise<MarketplacePage<T>>, assertCurrent:()=>void,
):Promise<T[]>{
  const items:T[]=[];const seen=new Set<string>();const cursors=new Set<string>();
  let cursor:string|null=null;
  do{
   assertCurrent();
   const page=await load(cursor);
   for(const item of page.items){
    if(seen.has(item.publicationId)||items.length>=10000)throw new Error('Marketplace metadata changed or exceeds the local page budget.');
    seen.add(item.publicationId);items.push(item);
   }
   cursor=page.nextCursor;
   if(cursor!==null){if(cursors.has(cursor)||cursors.size>=100)throw new Error('Marketplace pagination is inconsistent.');cursors.add(cursor);}
  }while(cursor!==null);
  assertCurrent();
  return items;
}
