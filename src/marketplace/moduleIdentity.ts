/** Reserved identity namespace shared by managed lifecycle and ordinary import boundaries. */
export function isReservedMarketplaceModuleId(id:string):boolean{return id.startsWith('marketplace_');}
