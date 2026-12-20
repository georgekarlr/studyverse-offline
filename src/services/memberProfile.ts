import {liveToken} from './billingService';
import {supabase} from './supabase';
import {encryptedStorage} from '../security/encryptedStorage';

const endpoint=(import.meta.env.VITE_STUDYVERSE_API_URL||'https://studyapi.ceintelly.com').replace(/\/$/,'')+'/v1/me/profile';

export interface MemberProfile {
  id:string; username:string; displayName:string; realName:string; bio:string;
  photo:string; photoPublic:boolean; privateProfile:boolean; renameAt:string|null; version:string;
}

export async function memberProfile(owner:string,signal:AbortSignal,draft?:MemberProfile):Promise<MemberProfile> {
  const token=await liveToken(owner);
  const headers=new Headers({Authorization:'Bearer '+token});
  let body:string|undefined;
  if(draft){
    const {displayName,realName,bio,photo,photoPublic,version}=draft;
    const username=draft.username.trim().replace(/^@/,'').toLowerCase();
    body=JSON.stringify({username,displayName,realName,bio,photo,photoPublic,version});
    headers.set('Content-Type','application/json');
  }
  const res=await fetch(endpoint,{method:draft?'POST':'GET',headers,body,signal,cache:'no-store',redirect:'error'});
  const value=await res.json().catch(()=>null);
  await liveToken(owner);
  signal.throwIfAborted();
  if(!res.ok)throw new Error(value?.error?.message||'Could not reach your profile. Try again.');
  const p=value?.profile;
  if(p?.id!==owner||typeof p.version!=='string'||typeof p.privateProfile!=='boolean'||
    typeof p.photoPublic!=='boolean'||![p.username,p.displayName,p.realName,p.bio,p.photo].every(x=>typeof x==='string')||
    (p.photo&&!p.photo.startsWith('data:image/jpeg;base64,/9j/')))throw new Error('Please reload your profile.');
  return p;
}

export async function privateEmail(owner:string) {
  const session=(await supabase?.auth.getSession())?.data.session;
  return session?.user.id===owner?session.user.email||'':'';
}

export function profileCache<T>(owner:string,section:string){
  const key='profile-v1:'+owner+':'+section;
  return {
    async read():Promise<T>{
      const result=await encryptedStorage.getItem(key);
      if(!result)throw new Error('Connect to load this profile on this device.');
      return JSON.parse(result);
    },
    async write(value:T){
      await encryptedStorage.setItem(key,JSON.stringify(value));
    },
  };
}
