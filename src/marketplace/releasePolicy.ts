/** Keep incomplete marketplace UI and routes inaccessible until the product
 * and existing account/backend release dependencies are complete. */
export function marketplaceUiEnabled():boolean{return false;}

/** Separate format gate: do not enable without matching server validation,
 * negotiated format contract, quota and native release compatibility. */
export function marketplaceBinaryPackageEnabled():boolean{return false;}
