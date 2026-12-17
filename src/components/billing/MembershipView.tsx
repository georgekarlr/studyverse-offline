import {PasskeyCard} from '../auth/PasskeyCard';
import {SiteFooter} from '../ui/SiteFooter';
import {useState,useEffect,useRef,useCallback} from 'react';
import {useAuth} from '../../auth/AuthProvider';
import * as api from '../../services/billingService';
import {encryptedStorage} from '../../security/encryptedStorage';
import {ManualView} from '../views/ManualView';
import {IndexedDbPersistenceBackend,OfflineSqliteDatabase} from '../../persistence/sqliteDatabase';
import {StudyRepository} from '../../persistence/repository';
import {exportLibraryBackupJson,downloadLibraryBackupJson} from '../../services/libraryBackupService';
const money=(n:number,currency:string)=>new Intl.NumberFormat('en-PH',{style:'currency',currency}).format(n/100);
const pendingKey=(owner:string)=>'payment-reference:'+owner;
const match=(p:api.Payment,id:string)=>typeof p.id==='string'&&p.id.toLowerCase()===id.toLowerCase()&&p.purpose==='subscription';
const validIntent=(i:api.Intent,plan:api.Plan)=>typeof i.payment_id==='string'&&Boolean(i.payment_id)&&Number.isSafeInteger(i.amount_centavos)&&i.amount_centavos===plan.price_centavos&&i.currency===plan.currency&&Number.isFinite(i.expires_in_seconds)&&i.expires_in_seconds>0&&['test','live'].includes(i.paymongo_mode)&&typeof i.qr_image_data_url==='string'&&/^data:image\/(?:png|jpeg|webp);base64,/i.test(i.qr_image_data_url);
const samePayment=(p:api.Payment,expected:{amount_centavos:number;currency:string;plan_code?:string|null})=>p.amount_centavos===expected.amount_centavos&&p.currency===expected.currency&&(!expected.plan_code||p.plan_code===expected.plan_code);
export function MembershipView({onBack}:{onBack?:()=>void}){
  const auth=useAuth(), owner=auth.record?.owner;
  const online=auth.mode==='online'&&navigator.onLine;
  const [plan,setPlan]=useState<api.Plan|null>(null),[history,setHistory]=useState<api.Payment[]>([]);
  const [historyReady,setHistoryReady]=useState(false),[periods,setPeriods]=useState<api.SubscriptionPeriod[]>([]);
  const [intent,setIntent]=useState<api.Intent|null>(null),[reference,setReference]=useState(''),[deadline,setDeadline]=useState(0);
  const [status,setStatus]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[manual,setManual]=useState(false),[clock,setClock]=useState(Date.now()),[cooldown,setCooldown]=useState(0);
  const alive=useRef(true),running=useRef(false),paid=useRef('');
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const load=useCallback(async()=>{
    if(!owner||!online)return;
    setHistoryReady(false);
    try{
      const token=await api.liveToken(owner);
      const [p,h,ledger]=await Promise.all([api.plans(),api.payments(token),api.periods(token)]);
      if(!alive.current)return;
      setPlan(p.items.find(x=>Number.isSafeInteger(x.price_centavos)&&x.price_centavos>0)||null);
      setHistory(h.items.filter(x=>x.purpose==='subscription'));setPeriods(ledger.items);
      const raw=await encryptedStorage.getItem(pendingKey(owner));
      let cached:{intent:api.Intent;planCode:string;createdAt:number;deadline:number}|null=null;
      if(raw?.startsWith('{')){try{cached=JSON.parse(raw);}catch{throw new Error('Saved checkout could not be read.');}}
      const saved=cached?.intent?.payment_id||(raw&&!raw.startsWith('{')?raw:'');
      if(!alive.current)return;
      const pending=h.items.filter(x=>x.purpose==='subscription'&&x.status==='pending').sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))[0];
      const restored=saved||pending?.id||'';
      const item=restored?(await api.paymentStatus(token,restored)).payment:null;
      if(item&&!match(item,restored))throw new Error('Payment response did not match the subscription.');
      if(item&&cached&&(!samePayment(item,{...cached.intent,plan_code:cached.planCode})||!validIntent(cached.intent,{plan_code:cached.planCode,name:'',duration_months:12,price_centavos:item.amount_centavos,currency:item.currency})||!Number.isFinite(cached.createdAt)||!Number.isFinite(cached.deadline)||cached.deadline<=cached.createdAt||cached.deadline-cached.createdAt>1800000))throw new Error('Saved checkout did not match StudyVerse.');
      if(!alive.current)return;
      setReference(restored);setStatus(item?.status||'');
      setDeadline(item?Math.min(Date.parse(item.created_at)+1800000,cached?.deadline??Infinity):0);
      setIntent(item?.status==='pending'&&cached&&Date.now()>=cached.createdAt&&Date.now()<cached.deadline?cached.intent:null);
      setHistoryReady(true);
    }catch(e){if(alive.current){setHistoryReady(false);setMessage(e instanceof Error?e.message:'Unable to load membership.');}}
  },[owner,online]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{const t=window.setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(t);},[]);
  const verify=useCallback(async(id:string,manualCheck=false)=>{
    if(!owner||!online||!id||running.current)return;
    running.current=true;
    try{
      const token=await api.liveToken(owner);
      if(manualCheck){
        setCooldown(Date.now()+45000);
        const reply=await api.reconcile(token,id);
        if(reply.payment_id.toLowerCase()!==id.toLowerCase())throw new Error('Payment response did not match.');
      }
      const {payment}=await api.paymentStatus(token,id);
      const expected=history.find(p=>match(p,id));
      if(!match(payment,id)||(expected&&!samePayment(payment,expected))||(intent&&id===intent.payment_id&&!samePayment(payment,intent)))throw new Error('Payment response did not match this subscription.');
      if(!alive.current)return;
      if(id!==reference){
        setMessage('Payment status: '+payment.status+'.');
        if(payment.status==='paid')await auth.refresh();
        return;
      }
      setStatus(payment.status);
      const expires=Date.parse(payment.created_at)+1800000;
      if(Number.isFinite(expires))setDeadline(old=>old?Math.min(old,expires):expires);
      if(payment.status==='paid'&&paid.current!==id){
        paid.current=id;
        await encryptedStorage.removeItem(pendingKey(owner));
        setMessage('Payment confirmed. Checking updated membership…');
        await auth.refresh();
        if(alive.current){setMessage('Payment confirmed by StudyVerse. Membership access follows the latest account verification.');setIntent(null);setReference('');setStatus('');setDeadline(0);void load();}
      }else if(payment.status!=='pending'){
        setIntent(null);
      }
    }catch(e){if(alive.current)setMessage(e instanceof Error?e.message:'Payment could not be verified.');}
    finally{running.current=false;}
  },[owner,online,reference,auth.refresh,load,history,intent]);
  useEffect(()=>{
    if(!online||!reference||status!=='pending'||!deadline||clock>=deadline)return;
    const interval=window.setInterval(()=>void verify(reference),5000);
    return()=>clearInterval(interval);
  },[online,reference,status,deadline,clock>=deadline,verify]);
  useEffect(()=>{if(online&&reference&&(!status||status==='paid')&&paid.current!==reference)void verify(reference);},[online,reference,status,verify]);
  const generate=async()=>{
    if(!owner||!online||!plan||busy||!historyReady)return;
    if(reference&&(!status||(status==='pending'&&(!deadline||clock<deadline))))return;
    if(reference&&status==='pending'&&!window.confirm('The previous QR checkout has expired locally. Verify any payment you already made before replacing it. Continue to a new checkout?'))return;
    setBusy(true);setMessage('');
    try{
      const token=await api.liveToken(owner);
      const next=await api.createIntent(token,plan.plan_code);
      if(!validIntent(next,plan))throw new Error('Checkout details did not match the displayed plan. Refresh pricing and payment history.');
      if(!alive.current)return;
      const createdAt=Date.now(),expiresAt=createdAt+Math.min(1800,next.expires_in_seconds)*1000;
      await encryptedStorage.setItem(pendingKey(owner),JSON.stringify({intent:next,planCode:plan.plan_code,createdAt,deadline:expiresAt}));
      if(!alive.current)return;
      setReference(next.payment_id);setIntent(next);setStatus('pending');setDeadline(expiresAt);
    }catch(e){if(alive.current){setHistoryReady(false);setMessage((e instanceof Error?e.message:'Checkout failed.')+' Refresh payment history before retrying.');}}
    finally{if(alive.current)setBusy(false);}
  };
  const backup=async()=>{
    if(!owner||auth.record?.profile.account_status!=='active')return;
    try{
      const backend=new IndexedDbPersistenceBackend('account:'+owner);
      if(!await backend.loadBytes())throw new Error('No local library exists for this account.');
      const db=await OfflineSqliteDatabase.open({backend});
      try{const raw=await exportLibraryBackupJson(new StudyRepository(db));if(alive.current)downloadLibraryBackupJson(raw,'studyverse-library-backup.json');}finally{db.close();}
    }catch(e){setMessage(e instanceof Error?e.message:'Backup failed.');}
  };
  if(manual)return <div><button onClick={()=>setManual(false)} className="m-4 underline">Back to account</button><ManualView/></div>;
  const m=auth.record?.membership;
  const exp=m?api.expiry(m):null;
  const expired=exp&&Date.parse(exp)<=clock;
  return <div className="holo-canvas min-h-screen p-5"><section className="relative max-w-3xl mx-auto space-y-5">
    <header className="flex flex-wrap justify-between items-center gap-3"><h1 className="font-display text-2xl font-bold">StudyVerse Membership</h1>{onBack&&<button className="underline" onClick={onBack}>Back to workspace</button>}<button className="underline" onClick={()=>void auth.signOut()}>Sign out</button></header>
    <div className="holo-hero rounded-2xl p-6 space-y-3">
      <p>{auth.record?.profile.display_name||'StudyVerse account'}</p>
      <h2 className="text-xl font-bold">{auth.eligible?'Membership active':expired?'Membership expired':auth.mode==='blocked'?'Account verification required':'Membership required'}</h2>
      {exp&&<p>Effective expiration: {new Date(exp).toLocaleString()}</p>}
      {(auth.lastVerifiedAt??auth.record?.verifiedAt)&&<p className="text-xs text-slate-500 dark:text-slate-400">Last verified: {new Date(auth.lastVerifiedAt??auth.record!.verifiedAt).toLocaleString()} · Status: {auth.verificationStatus==='checking'?'Verifying…':auth.verificationStatus==='verified'?'Verified':auth.verificationStatus==='network_unavailable'?'Offline':auth.verificationStatus==='failed'?'Needs verification':'Ready'}</p>}
      <p className="text-sm">{online?'Connected to StudyVerse.':'Offline or unverified. Connect to check your account and make payments.'} Your local study data is preserved.</p>
      <div className="flex flex-wrap gap-3"><button className="holo-btn-primary rounded-lg px-4 py-2" disabled={auth.verificationStatus==='checking'} onClick={()=>void auth.refresh()}>{auth.verificationStatus==='checking'?'Verifying…':'Verify membership'}</button>{owner&&auth.record?.profile.account_status==='active'&&<button className="underline" onClick={()=>void backup()}>Export local backup</button>}<button className="underline" onClick={()=>setManual(true)}>User manual</button></div>
    </div>
    {owner && auth.record?.profile.account_status === 'active' &&
      <PasskeyCard key={owner} owner={owner} verified={online && auth.verificationStatus === 'verified'} />}
    {(auth.message||message)&&<p role="status" className="text-sm text-amber-600 dark:text-amber-300">{message||auth.message}</p>}
    {online&&<div className="holo-hero rounded-2xl p-6 space-y-4">
      <h2 className="text-lg font-semibold">Annual membership</h2>
      {plan?<p>{plan.name} · {money(plan.price_centavos,plan.currency)} / {plan.duration_months} months</p>:<p>Live pricing unavailable. <button className="underline" onClick={()=>void load()}>Retry</button></p>}
      {(!intent||clock>=deadline)&&<button disabled={!plan||busy||!historyReady||Boolean(reference&&(!status||(status==='pending'&&(!deadline||clock<deadline))))} className="holo-btn-primary rounded-xl px-4 py-2 disabled:opacity-50" onClick={()=>void generate()}>{busy?'Creating checkout…':auth.eligible?'Renew membership':'Subscribe with QR Ph'}</button>}
      {intent&&clock<deadline&&status==='pending'&&<div className="space-y-2"><p>Scan with your payment app: {money(intent.amount_centavos,intent.currency)}</p><img className="w-52 max-w-full h-auto aspect-square object-contain bg-white rounded-lg" src={intent.qr_image_data_url} alt="QR Ph payment code"/><p>{Math.ceil((deadline-clock)/1000)} seconds remaining{intent.paymongo_mode==='test'?' · Test mode':''}</p></div>}
      {reference&&<div className="space-y-2"><p className="text-sm break-all">Payment reference: {reference}</p><p>Status: {status||'Not yet verified'}{intent&&clock>=deadline?' · QR expired; verify before starting another payment.':''}</p><div className="flex gap-3 flex-wrap"><button className="underline" onClick={()=>void verify(reference)}>Check payment</button><button disabled={clock<cooldown} className="underline disabled:opacity-50" onClick={()=>void verify(reference,true)}>Reconcile payment</button>{status&&status!=='pending'&&status!=='paid'&&<button className="underline" onClick={()=>{setReference('');setIntent(null);setStatus('');setDeadline(0);void encryptedStorage.removeItem(pendingKey(owner!));}}>Close resolved checkout</button>}</div></div>}
      {!historyReady&&<button className="underline" onClick={()=>void load()}>Refresh payment history</button>}
      <h3 className="font-semibold">Subscription periods</h3>
      {periods.length===0?<p className="text-sm">No confirmed subscription periods returned.</p>:<div className="space-y-2">{periods.map(p=><div key={p.id} className="border-t border-slate-500/20 py-2 flex flex-wrap justify-between gap-2 text-sm"><span>{new Date(p.starts_at).toLocaleDateString()} – {new Date(p.ends_at).toLocaleDateString()}</span><span>{p.status}</span></div>)}</div>}
      <h3 className="font-semibold">Subscription payment history</h3>
      {history.length===0?<p className="text-sm">No subscription transactions returned.</p>:<div className="space-y-2">{history.map(p=><div key={p.id} className="border-t border-slate-500/20 py-2 flex flex-wrap justify-between gap-2 text-sm"><span>{new Date(p.created_at).toLocaleDateString()} · {money(p.amount_centavos,p.currency)}</span><span>{p.status}</span><button className="underline" onClick={()=>void verify(p.id)}>Verify</button></div>)}</div>}
    </div>}
    <SiteFooter compact />
  </section></div>;
}
