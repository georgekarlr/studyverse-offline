import {useEffect,useState,type ReactNode} from 'react';
import {useAuth} from './AuthProvider';
import {allowed} from './offlineAccess';
import {LoginView} from '../components/auth/LoginView';
import {MembershipView} from '../components/billing/MembershipView';
export function AccessGate({workspace}:{workspace:(owner:string,openAccount:()=>void)=>ReactNode}){
  const auth=useAuth();
  const [account,setAccount]=useState(false);
  const owner=auth.record?.owner;
  useEffect(()=>setAccount(false),[owner]);
  const checking=auth.mode==='checking';
  const keepWorkspace=owner&&(auth.eligible||(checking&&allowed(auth.record)));
  return <>
    {keepWorkspace&&<div key={owner} hidden={checking||account}>{workspace(owner,()=>setAccount(true))}</div>}
    {checking?<div role="status" className="min-h-screen grid place-items-center">{auth.message}</div>:
      auth.mode==='signed-out'||(auth.mode==='offline'&&!auth.record)?<LoginView/>:
      !auth.eligible||!owner||account?<MembershipView key={owner||'blocked'} onBack={auth.eligible?()=>setAccount(false):undefined}/>:null}
  </>;
}
