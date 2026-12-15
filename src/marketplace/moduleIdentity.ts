/** Reserved identity namespace shared by managed lifecycle and ordinary import boundaries. */
export function isReservedMarketplaceModuleId(id:string):boolean{return id.startsWith('marketplace_');}

/** Ordinary source and standalone export builders must not unwrap managed games. */
export function assertOrdinaryProjectIdentity(id:string):void{
 if(isReservedMarketplaceModuleId(id))throw new Error('Managed marketplace games cannot be exported as local projects or standalone games.');
}
