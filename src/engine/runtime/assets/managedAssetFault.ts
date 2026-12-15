/** Host-created managed asset faults. No guest text or internal asset path
 * is forwarded as a trusted failure category. */
export const MANAGED_ASSET_FAULT_MESSAGES=Object.freeze({
 managed_resource_pressure:'Managed asset delivery budget exceeded.',
 managed_access_changed:'Managed game access or installation changed.',
 managed_asset_read_failed:'Managed game resource could not be read.',
});
export type ManagedAssetFaultCode=keyof typeof MANAGED_ASSET_FAULT_MESSAGES;
export class ManagedAssetFault extends Error{
 constructor(readonly code:ManagedAssetFaultCode){
  super(MANAGED_ASSET_FAULT_MESSAGES[code]);this.name='ManagedAssetFault';
 }
}
