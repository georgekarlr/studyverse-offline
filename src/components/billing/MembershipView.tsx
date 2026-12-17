import {SellerProfileCard} from './SellerProfileCard';
import {marketplaceUiEnabled} from '../../marketplace/releasePolicy';
import { ArrowLeft, WifiOff } from 'lucide-react';
import { AccountHeader, AccountOverview, AccountTools } from './AccountOverview';
import { BillingPanel } from './BillingPanel';
import { Notice, PanelTitle, muted, secondary } from '../auth/AccountUi';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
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
const pendingKey=(owner:string)=>'payment-reference:'+owner;
const match=(p:api.Payment,id:string)=>typeof p.id==='string'&&p.id.toLowerCase()===id.toLowerCase()&&p.purpose==='subscription';
const validIntent=(i:api.Intent,plan:api.Plan)=>typeof i.payment_id==='string'&&Boolean(i.payment_id)&&Number.isSafeInteger(i.amount_centavos)&&i.amount_centavos===plan.price_centavos&&i.currency===plan.currency&&Number.isFinite(i.expires_in_seconds)&&i.expires_in_seconds>0&&['test','live'].includes(i.paymongo_mode)&&typeof i.qr_image_data_url==='string'&&/^data:image\/(?:png|jpeg|webp);base64,/i.test(i.qr_image_data_url);
const samePayment=(p:api.Payment,expected:{amount_centavos:number;currency:string;plan_code?:string|null})=>p.amount_centavos===expected.amount_centavos&&p.currency===expected.currency&&(!expected.plan_code||p.plan_code===expected.plan_code);
export function MembershipView({onBack}:{onBack?:()=>void}){
  const auth=useAuth(), owner=auth.record?.owner;
  const connected=useOnlineStatus();
  const online=auth.mode==='online'&&connected;
  const [loading,setLoading]=useState(online),[checking,setChecking]=useState('');
  const [loadError,setLoadError]=useState('');
  const loadVersion=useRef(0);
  const [plan,setPlan]=useState<api.Plan|null>(null),[history,setHistory]=useState<api.Payment[]>([]);
  const [historyReady,setHistoryReady]=useState(false),[periods,setPeriods]=useState<api.SubscriptionPeriod[]>([]);
  const [intent,setIntent]=useState<api.Intent|null>(null),[reference,setReference]=useState(''),[deadline,setDeadline]=useState(0);
  const [status,setStatus]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[manual,setManual]=useState(false),[clock,setClock]=useState(Date.now()),[cooldown,setCooldown]=useState(0);
  const alive=useRef(true),running=useRef(false),paid=useRef('');
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const load=useCallback(async()=>{
    const version=++loadVersion.current;
    const current=()=>alive.current&&version===loadVersion.current;
    if(!owner||!online){setHistoryReady(false);setLoading(false);return;}
    setLoading(true);
    setLoadError('');
    setHistoryReady(false);
    try{
      const token=await api.liveToken(owner);
      const [p,h,ledger]=await Promise.all([api.plans(),api.payments(token),api.periods(token)]);
      if(!current())return;
      setPlan(p.items.find(x=>Number.isSafeInteger(x.price_centavos)&&x.price_centavos>0)||null);
      setHistory(h.items.filter(x=>x.purpose==='subscription'));setPeriods(ledger.items);
      const raw=await encryptedStorage.getItem(pendingKey(owner));
      let cached:{intent:api.Intent;planCode:string;createdAt:number;deadline:number}|null=null;
      if(raw?.startsWith('{')){try{cached=JSON.parse(raw);}catch{throw new Error('Saved checkout could not be read.');}}
      const saved=cached?.intent?.payment_id||(raw&&!raw.startsWith('{')?raw:'');
      if(!current())return;
      const pending=h.items.filter(x=>x.purpose==='subscription'&&x.status==='pending').sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))[0];
      const restored=saved||pending?.id||'';
      const item=restored?(await api.paymentStatus(token,restored)).payment:null;
      if(item&&!match(item,restored))throw new Error('Payment response did not match the subscription.');
      if(item&&cached&&(!samePayment(item,{...cached.intent,plan_code:cached.planCode})||!validIntent(cached.intent,{plan_code:cached.planCode,name:'',duration_months:12,price_centavos:item.amount_centavos,currency:item.currency})||!Number.isFinite(cached.createdAt)||!Number.isFinite(cached.deadline)||cached.deadline<=cached.createdAt||cached.deadline-cached.createdAt>1800000))throw new Error('Saved checkout did not match StudyVerse.');
      if(!current())return;
      setClock(Date.now());setReference(restored);setStatus(item?.status||'');
      setDeadline(item?Math.min(Date.parse(item.created_at)+1800000,cached?.deadline??Infinity):0);
      setIntent(item?.status==='pending'&&cached&&Date.now()>=cached.createdAt&&Date.now()<cached.deadline?cached.intent:null);
      setHistoryReady(true);
    }catch(e){if(current()){setHistoryReady(false);setLoadError(e instanceof Error?e.message:'Unable to load membership.');}}
    finally{if(current())setLoading(false);}
  },[owner,online]);
  useEffect(()=>{void load();},[load]);
  const countdown=online&&((status==='pending'&&deadline>clock)||cooldown>clock);
  useEffect(()=>{
    if(!countdown)return;
    setClock(Date.now());
    const timer=window.setInterval(()=>setClock(Date.now()),1000);
    return()=>clearInterval(timer);
  },[countdown]);
  const verify=useCallback(async(id:string,manualCheck=false,requested=false)=>{
    if(!owner||!online||!id||running.current)return;
    running.current=true;
    try{
      const token=await api.liveToken(owner);
      if(manualCheck){
        setClock(Date.now());setCooldown(Date.now()+45000);
        const reply=await api.reconcile(token,id);
        if(reply.payment_id.toLowerCase()!==id.toLowerCase())throw new Error('Payment response did not match.');
      }
      const {payment}=await api.paymentStatus(token,id);
      const expected=history.find(p=>match(p,id));
      if(!match(payment,id)||(expected&&!samePayment(payment,expected))||(intent&&id===intent.payment_id&&!samePayment(payment,intent)))throw new Error('Payment response did not match this subscription.');
      if(!alive.current)return;
      if(id!==reference){
        setMessage('Payment status · '+payment.status+'.');
        if(payment.status==='paid')await auth.refresh();
        return;
      }
      setStatus(payment.status);
      if(requested && payment.status==='pending')setMessage('Payment is still pending. Wait for confirmation before paying again.');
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
    if(!owner||!online||!plan||busy||!historyReady||running.current)return;
    if(reference&&(!status||(status==='pending'&&(!deadline||clock<deadline))))return;
    if(reference&&status==='pending'&&!window.confirm('The previous QR code expired. If you paid, check that payment before continuing. Create a new QR code?'))return;
    setBusy(true);setMessage('');
    try{
      const token=await api.liveToken(owner);
      const next=await api.createIntent(token,plan.plan_code);
      if(!validIntent(next,plan))throw new Error('Checkout details did not match the displayed plan. Refresh pricing and payment history.');
      if(!alive.current)return;
      const createdAt=Date.now(),expiresAt=createdAt+Math.min(1800,next.expires_in_seconds)*1000;
      await encryptedStorage.setItem(pendingKey(owner),JSON.stringify({intent:next,planCode:plan.plan_code,createdAt,deadline:expiresAt}));
      if(!alive.current)return;
      setClock(Date.now());setReference(next.payment_id);setIntent(next);setStatus('pending');setDeadline(expiresAt);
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
  const checkPayment=async(id:string,reconcile=false)=>{
    if(running.current)return;
    setChecking(id);
    setMessage('');
    try{await verify(id,reconcile,true);}
    finally{if(alive.current)setChecking('');}
  };
  function closeCheckout(){
    if(!owner||!status||status==='pending'||status==='paid')return;
    setReference('');setIntent(null);setStatus('');setDeadline(0);
    void encryptedStorage.removeItem(pendingKey(owner));
  }
  if(manual)return <div className="holo-canvas min-h-dvh pb-10">
    <div className="mx-auto max-w-4xl px-4 pt-5">
      <button type="button" onClick={()=>setManual(false)} className={secondary}>
        <ArrowLeft size={16} aria-hidden="true"/>Back to account
      </button>
    </div>
    <ManualView/>
  </div>;
  const accountActive=owner && auth.record?.profile.account_status==='active';
  return (
    <main className="holo-hub-root holo-canvas min-h-dvh px-4 pb-20 pt-5 sm:px-7 sm:pt-8">
      <div className="holo-aura-layer" aria-hidden="true"/>
      <div className="relative mx-auto max-w-[1000px] space-y-5 sm:space-y-6">
        <AccountHeader onBack={onBack}/>
        <AccountOverview/>
        {marketplaceUiEnabled() && owner && accountActive && (
          <SellerProfileCard key={owner} owner={owner} verified={online && auth.verificationStatus==='verified'} member={auth.eligible}/>
        )}
        {auth.message && <Notice tone={auth.verificationStatus==='failed'?'error':'info'}>{auth.message}</Notice>}
        {message && <Notice>{message}</Notice>}
        <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            {online && owner ? <>
              {loadError && <Notice tone="error">{loadError}</Notice>}
              <BillingPanel eligible={auth.eligible} plan={plan} history={history} periods={periods} ready={historyReady}
                intent={intent} reference={reference} status={status} clock={clock} deadline={deadline} cooldown={cooldown}
                loading={loading} checking={checking} busy={busy}
                generate={()=>void generate()} load={()=>void load()} verify={(id,manual)=>void checkPayment(id,manual)}
                closeCheckout={closeCheckout}/>
            </> : <section className="holo-card space-y-3 rounded-2xl p-5 sm:p-6">
              <PanelTitle icon={WifiOff}>Membership and billing</PanelTitle>
              <p className={muted}>Pricing and payment history are available after online verification. Your saved library stays on this device.</p>
            </section>}
          </div>
          <div className="min-w-0 space-y-4">
            {owner && accountActive && <PasskeyCard key={owner} owner={owner} verified={online&&auth.verificationStatus==='verified'}/>}
            <AccountTools backup={accountActive?backup:undefined} openManual={()=>setManual(true)}/>
          </div>
        </div>
        <SiteFooter compact/>
      </div>
    </main>
  );
}
