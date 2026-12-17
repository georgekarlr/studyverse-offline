/** Expose the account library and local preparation. The Worker independently
 * controls authenticated marketplace requests and transfer admission. */
export function marketplaceUiEnabled():boolean{return true;}

/** The Worker validates binary-v1 independently. Keep the switch separate
 * so admission can pause while stored receipts remain readable. */
export function marketplaceBinaryPackageEnabled():boolean{return true;}
