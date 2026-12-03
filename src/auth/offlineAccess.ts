import {encryptedStorage,accessGeneration,setAccessRecord,invalidateAccessRecord} from '../security/encryptedStorage';
import {expiry,type Profile,type Membership} from '../services/billingService';
const ACCESS='verified-access-v1';
export type AccessRecord={version:1;owner:string;profile:Profile;membership:Membership;verifiedAt:number;lastSeen:number};
export async function readAccess():Promise<AccessRecord|null>{
  const value=await encryptedStorage.getItem(ACCESS);
  if(!value)return null;
  const r=JSON.parse(value) as AccessRecord;
  if(r.version!==1||typeof r.owner!=='string'||r.profile?.id!==r.owner||typeof r.membership?.active!=='boolean'||!Number.isFinite(r.verifiedAt)||!Number.isFinite(r.lastSeen)||r.lastSeen<r.verifiedAt)throw new Error('Invalid saved access record.');
  return r;
}
export const writeAccess=(r:AccessRecord,generation:string)=>setAccessRecord(ACCESS,JSON.stringify(r),generation);
export const clearAccess=(generation?:string)=>invalidateAccessRecord(ACCESS,generation);
export {accessGeneration};
export function allowed(r:AccessRecord|null,now=Date.now()){
  if(!r||r.profile.account_status!=='active'||r.membership.active!==true||now<r.lastSeen||now<r.verifiedAt)return false;
  const date=expiry(r.membership);
  return date!==null&&Number.isFinite(Date.parse(date))&&now<Date.parse(date);
}
