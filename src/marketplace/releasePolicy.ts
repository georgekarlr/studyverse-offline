/** Expose the account library and local preparation. The Worker independently
 * controls authenticated marketplace requests and transfer admission. */
export function marketplaceUiEnabled():boolean{return true;}

/** Separate format gate: do not enable without matching server validation,
 * negotiated format contract, quota and native release compatibility. */
export function marketplaceBinaryPackageEnabled():boolean{return false;}
