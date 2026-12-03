import {createContext,useContext,useState,useRef,useEffect,useCallback,type ReactNode} from 'react';
import {supabase,SESSION_KEY} from '../services/supabase';
import {ApiError,NetworkError,profile,billing,expiry} from '../services/billingService';
import {encryptedStorage} from '../security/encryptedStorage';
import {allowed,readAccess,writeAccess,clearAccess,accessGeneration,type AccessRecord} from './offlineAccess';
type Mode='checking'|'signed-out'|'online'|'offline'|'blocked';
type State={mode:Mode;record:AccessRecord|null;message:string};
const initial:State={mode:'checking',record:null,message:'Verifying your StudyVerse account…'};
type Context=State&{eligible:boolean;refresh:()=>Promise<void>;signIn:(email:string,password:string)=>Promise<void>;signOut:()=>Promise<void>};
const AuthContext=createContext<Context|null>(null);
const failure=(e:unknown)=>e instanceof Error?e.message:'Unable to verify your account.';
const denied=(e:unknown)=>e instanceof ApiError&&[401,403,404].includes(e.status);
const transport=(e:unknown)=>e instanceof NetworkError||(e instanceof Error&&['AuthRetryableFetchError'].includes(e.name));
export function AuthProvider({children}:{children:ReactNode}){
  const [state,setState]=useState<State>(initial);
  const [now,setNow]=useState(Date.now());
  const current=useRef(state);
  const epoch=useRef(0);
  const busy=useRef<Promise<void>|null>(null);
  const channel=useRef<BroadcastChannel|null>(null);
  const mutating=useRef(false),pausedUntil=useRef(0);
  const publish=useCallback((next:State)=>{current.current=next;setState(next);setNow(Date.now());},[]);
  const refresh=useCallback(async()=>{
    if(mutating.current||Date.now()<pausedUntil.current)return;
    if(busy.current)return busy.current;
    const generation=epoch.current;
    const valid=()=>generation===epoch.current&&!mutating.current;
    const task=(async()=>{
      let fence:string|undefined,owner:string|undefined;
      const changed=()=>{if(valid())publish({mode:'blocked',record:null,message:'Account verification changed in another tab. Verify again.'});};
      const revoke=async(next:State)=>{
        const removed=await clearAccess(fence);
        if(removed)channel.current?.postMessage('access-invalidated');
        if(valid()){if(removed)publish(next);else changed();}
      };
      const fallback=async()=>{
        if(!fence||!valid())return;
        const record=await readAccess();
        if(!valid())return;
        if(await accessGeneration()!==fence){changed();return;}
        if(!record||owner&&owner!==record.owner){
          publish({mode:'offline',record:null,message:'Connect and sign in to prepare offline access.'});return;
        }
        // Do not lower the persisted clock watermark when time moves backward.
        if(Date.now()<record.lastSeen){
          publish({mode:'offline',record,message:'Device time changed. Reconnect to verify membership.'});return;
        }
        const next={...record,lastSeen:Date.now()};
        const saved=await writeAccess(next,fence);
        if(valid()){if(saved)publish({mode:'offline',record:next,message:''});else changed();}
      };
      try{
        if(!supabase){if(valid())publish({mode:'blocked',record:null,message:'StudyVerse authentication is not configured.'});return;}
        fence=await accessGeneration();
        if(!valid())return;
        if(!navigator.onLine){await fallback();return;}
        const {data,error}=await supabase.auth.getSession();
        if(!valid())return;
        if(error&&transport(error)){await fallback();return;}
        if(error||!data.session){
          // A normal first visit with no cached access need not invalidate other tabs.
          if(await readAccess())await revoke({mode:'signed-out',record:null,message:'Your session needs to be verified again.'});
          else if(valid())publish({mode:'signed-out',record:null,message:'Sign in to StudyVerse.'});
          return;
        }
        const session=data.session;owner=session.user.id;
        // Wait for both outcomes: a real server denial wins over a failed
        // network request from the other endpoint.
        const [p,m]=await Promise.allSettled([profile(session.access_token),billing(session.access_token)]);
        if(!valid())return;
        const failures=[p,m].filter((x):x is PromiseRejectedResult=>x.status==='rejected').map(x=>x.reason);
        if(p.status==='fulfilled'&&p.value.profile?.id===owner&&typeof p.value.profile.account_status==='string'&&p.value.profile.account_status!=='active'){
          await revoke({mode:'blocked',record:null,message:'Your account is restricted.'});
          return;
        }
        if(failures.some(denied))throw failures.find(denied);
        // A confirmed inactive billing status must not be replaced by an
        // earlier active cache even if profile verification failed.
        if(m.status==='fulfilled'&&m.value.active===false&&p.status==='rejected'){
          await revoke({mode:'blocked',record:null,message:'Membership is inactive. Reconnect to verify the account.'});
          return;
        }
        // A malformed successful response is not a network failure or offline grant.
        if(p.status==='fulfilled'&&(p.value.profile?.id!==owner||typeof p.value.profile.account_status!=='string'))throw new Error('Account verification response is invalid.');
        if(m.status==='fulfilled'&&typeof m.value.active!=='boolean')throw new Error('Membership verification response is invalid.');
        if(p.status==='rejected'||m.status==='rejected')throw failures.find(e=>!transport(e))||failures[0];
        if(p.value.profile?.id!==owner||typeof p.value.profile.account_status!=='string'||typeof m.value.active!=='boolean')throw new Error('Account verification response is invalid.');
        const checkedAt=Date.now();
        const record:AccessRecord={version:1,owner,profile:p.value.profile,membership:m.value,verifiedAt:checkedAt,lastSeen:checkedAt};
        const saved=await writeAccess(record,fence);
        if(valid()){if(saved)publish({mode:'online',record,message:''});else changed();}
      }catch(e){
        if(!valid())return;
        if(denied(e)){
          try{await revoke({mode:'signed-out',record:null,message:failure(e)});}
          catch{if(valid())publish({mode:'blocked',record:null,message:'Unable to clear the old account record. Sign out or clear site data.'});}
        }else if(transport(e)&&fence){
          try{await fallback();}catch{if(valid())publish({mode:'blocked',record:null,message:'Secure storage is unavailable. Reconnect and sign in.'});}
        }else if(valid()){
          // Do not revive a previous entitlement after an invalid online verification.
          try{await revoke({mode:'blocked',record:null,message:failure(e)});}catch{if(valid())publish({mode:'blocked',record:null,message:failure(e)});}
        }
      }
    })();
    busy.current=task;
    try{await task;}finally{if(busy.current===task)busy.current=null;}
  },[publish]);
  const restart=useCallback(async()=>{
    const prior=busy.current;epoch.current++;
    if(prior)await prior.catch(()=>undefined);
    await refresh();
  },[refresh]);
  const signIn=useCallback(async(email:string,password:string)=>{
    if(!supabase||!navigator.onLine)throw new Error('Connect to the internet to sign in.');
    if(mutating.current)throw new Error('Account change already in progress.');
    mutating.current=true;epoch.current++;
    channel.current?.postMessage('changing');
    const prior=busy.current;if(prior)await prior.catch(()=>undefined);
    publish({mode:'checking',record:null,message:'Signing in…'});
    try{
      await clearAccess();
      const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
      if(error||!data.session)throw new Error(error?.message||'No session returned.');
      mutating.current=false;
      await refresh();
      channel.current?.postMessage('identity-changed');
    }catch(e){
      await encryptedStorage.removeItem(SESSION_KEY).catch(()=>undefined);
      channel.current?.postMessage('signed-out');
      publish({mode:'signed-out',record:null,message:failure(e)});throw e;
    }finally{mutating.current=false;}
  },[publish,refresh]);
  const signOut=useCallback(async()=>{
    if(mutating.current)return;
    mutating.current=true;epoch.current++;
    const owner=current.current.record?.owner;
    channel.current?.postMessage('changing');
    publish({mode:'signed-out',record:null,message:'Signing out…'});
    const prior=busy.current;if(prior)await prior.catch(()=>undefined);
    try{
      await clearAccess();
      if(owner)await encryptedStorage.removeItem('payment-reference:'+owner);
      if(navigator.onLine&&supabase)await supabase.auth.signOut({scope:'local'}).catch(()=>undefined);
      await encryptedStorage.removeItem(SESSION_KEY);
      await encryptedStorage.removeItem(SESSION_KEY+'-code-verifier');
      channel.current?.postMessage('signed-out');
      window.location.reload();
    }catch{publish({mode:'blocked',record:null,message:'Could not clear secure storage. Clear site data or retry sign-out.'});}
    finally{mutating.current=false;}
  },[publish]);
  useEffect(()=>{
    let lastCheck=0;
    const run=()=>{lastCheck=Date.now();void refresh();};
    const connection=()=>{
      if(mutating.current)return;
      const record=current.current.record;
      publish({mode:navigator.onLine?'checking':'offline',record,message:navigator.onLine?'Checking account access…':''});
      void restart();
    };
    const focus=()=>{setNow(Date.now());if(!navigator.onLine||Date.now()-lastCheck>=300000)run();};
    if(typeof BroadcastChannel!=='undefined'){
      channel.current=new BroadcastChannel('studyverse-offline-auth');
      channel.current.onmessage=(event)=>{
        if(event.data==='changing'){
          pausedUntil.current=Date.now()+60000;epoch.current++;
          publish({mode:'checking',record:null,message:'Account is changing in another tab…'});
        }else if(event.data==='access-invalidated'){
          epoch.current++;publish({mode:'blocked',record:null,message:'Your account access changed. Connect to verify again.'});
        }else if(event.data==='signed-out'||event.data==='identity-changed'){
          epoch.current++;window.location.reload();
        }
      };
    }
    run();
    window.addEventListener('online',connection);window.addEventListener('offline',connection);
    window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    const timer=window.setInterval(()=>{
      setNow(Date.now());
      if(!navigator.onLine||Date.now()-lastCheck>=300000||(pausedUntil.current&&Date.now()>=pausedUntil.current)){
        pausedUntil.current=0;run();
      }
    },30000);
    return()=>{epoch.current++;clearInterval(timer);window.removeEventListener('online',connection);window.removeEventListener('offline',connection);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);channel.current?.close();channel.current=null;};
  },[refresh,restart,publish]);
  useEffect(()=>{
    const date=state.record?expiry(state.record.membership):null;
    const remaining=date?Date.parse(date)-Date.now():NaN;
    if(!Number.isFinite(remaining)||remaining<=0||remaining>2147483647)return;
    const timer=window.setTimeout(()=>setNow(Date.now()),remaining+1);
    return()=>clearTimeout(timer);
  },[state.record]);
  const refreshNow=useCallback(async()=>{
    const prior=busy.current;if(prior)await prior.catch(()=>undefined);
    await refresh();
  },[refresh]);
  const eligible=(state.mode==='online'||state.mode==='offline')&&allowed(state.record,now);
  return <AuthContext.Provider value={{...state,eligible,refresh:refreshNow,signIn,signOut}}>{children}</AuthContext.Provider>;
}
export function useAuth(){const auth=useContext(AuthContext);if(!auth)throw new Error('Authentication provider missing.');return auth;}
