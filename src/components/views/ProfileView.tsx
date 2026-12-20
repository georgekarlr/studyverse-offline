import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {Eye,ShieldCheck,Store,UserRound} from 'lucide-react';
import {useAuth} from '../../auth/AuthProvider';
import {useOnlineStatus} from '../../hooks/useOnlineStatus';
import {createMarketplaceApi} from '../../marketplace/api';
import {marketplaceUiEnabled} from '../../marketplace/releasePolicy';
import {cleanSellerInput,type SellerProfile} from '../../marketplace/sellerProfile';
import {memberProfile,privateEmail,profileCache,type MemberProfile} from '../../services/memberProfile';
import {ConfirmDialog} from '../ui/ConfirmDialog';
import {Notice} from '../auth/AccountUi';
import {PageHeading,link,muted,primary,secondary} from '../ui/WorkspaceUi';
import {SellerProfileCard,SellerPreview,emptySeller,type GameSummary} from '../billing/SellerProfileCard';
import {card,CopyId,PersonalFields,PersonalPreview} from './ProfileFields';

const tabs=[
  {title:'Personal Profile',Icon:UserRound},
  {title:'Seller Profile',Icon:Store},
  {title:'Preview',Icon:Eye},
] as const;
type Tab=typeof tabs[number]['title'];
type Guard=(proceed:()=>void)=>void;
type Source<T>={load:(signal:AbortSignal)=>Promise<T>;cache:ReturnType<typeof profileCache<T>>};
const message=(error:unknown)=>error instanceof DOMException||!(error instanceof Error)?
  'Could not reach StudyVerse. Please try again.':error.message;

function useSection<T>(source:Source<T>,online:boolean,enabled=true){
  const [saved,setSaved]=useState<T>();
  const [attempt,setAttempt]=useState(0);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [cacheFailed,setCacheFailed]=useState(false);
  function accept(value:T){
    setSaved(value);
    setError('');
    void source.cache.write(value).then(()=>setCacheFailed(false),()=>setCacheFailed(true));
  }
  useEffect(()=>{
    if(!enabled)return;
    const controller=new AbortController();
    setError('');setLoading(true);
    const result=online?source.load(AbortSignal.any([controller.signal,AbortSignal.timeout(25000)])):source.cache.read();
    result.then(value=>{
      if(controller.signal.aborted)return;
      if(online)accept(value);else setSaved(value);
    }).catch(error=>{
      if(!controller.signal.aborted)setError(message(error));
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[source,attempt,online,enabled]);
  return {saved,loading,error,cacheFailed,accept,retry:()=>setAttempt(n=>n+1)};
}

function Section({state,children}:{state:{loading:boolean;error:string;retry:()=>void;cacheFailed:boolean};children:ReactNode}){
  return state.loading?<p className={muted} role="status">Loading profile…</p>:state.error?
    <Notice tone="error">{state.error} <button type="button" className={link} onClick={state.retry}>Retry</button></Notice>:
    <>{state.cacheFailed&&<Notice>Could not save an offline copy on this device.</Notice>}{children}</>;
}

export function ProfileView({owner,openAccount,registerGuard}:{
  owner:string;openAccount:()=>void;registerGuard:(guard:Guard|null)=>void;
}){
  const auth=useAuth();
  const connected=useOnlineStatus();
  const online=connected&&auth.mode==='online';
  const verified=online&&auth.verificationStatus==='verified';
  const marketplace=marketplaceUiEnabled()&&auth.eligible;
  const [tab,setTab]=useState<Tab>('Personal Profile');
  const [email,setEmail]=useState('');
  const [personal,setPersonal]=useState<MemberProfile>();
  const [shop,setShop]=useState<SellerProfile>();
  const [prompt,setPrompt]=useState<{title:string;description:string;label:string;action:()=>void;discard?:boolean}>();
  const [saving,setSaving]=useState(false);
  const [processing,setProcessing]=useState(false);
  const [feedback,setFeedback]=useState<{error:boolean;text:string}>();
  const busy=saving||processing;
  const sources=useMemo(()=>{
    const api=createMarketplaceApi(owner);
    return {
      api,
      member:{load:(signal:AbortSignal)=>memberProfile(owner,signal),cache:profileCache<MemberProfile>(owner,'personal')},
      seller:{load:async(signal:AbortSignal)=>(await api.sellerProfile(signal))??emptySeller,cache:profileCache<SellerProfile>(owner,'seller')},
      games:{cache:profileCache<GameSummary[]>(owner,'games'),load:async(signal:AbortSignal)=>{
        const list:GameSummary[]=[];
        let cursor:string|null=null;
        do {
          const page=await api.publications(cursor,signal);
          for(const game of page.items)if(game.status==='published'&&game.metadata.visibility==='public')
            list.push({id:game.publicationId,title:game.metadata.title});
          cursor=page.nextCursor;
        } while(cursor);
        return list;
      }},
    };
  },[owner]);
  const member=useSection(sources.member,online);
  const seller=useSection(sources.seller,online,marketplace);
  const games=useSection(sources.games,online,marketplace&&tab!=='Personal Profile');
  const person=personal??member.saved;
  const store=shop??seller.saved;
  const isSeller=tab==='Seller Profile';
  const current=isSeller?seller:member;
  const dirty=!!personal||!!shop;
  const changed=isSeller?!!shop:!!personal;

  useEffect(()=>{
    let active=true;
    privateEmail(owner).then(value=>{if(active)setEmail(value);}).catch(()=>{});
    return ()=>{active=false;};
  },[owner,online]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    registerGuard(proceed=>{
      if(!busy)setPrompt({title:'Leave My Profile?',description:'You have unsaved changes. Leaving will discard them.',
        label:'Discard and leave',action:proceed,discard:true});
    });
    const prevent=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true;};
    window.addEventListener('beforeunload',prevent);
    return ()=>{registerGuard(null);window.removeEventListener('beforeunload',prevent);};
  },[dirty,busy,registerGuard]);

  function select(next:Tab){
    if(busy)return;
    setFeedback(undefined);
    setTab(next);
  }
  function reset(){
    if(isSeller)setShop(undefined);else setPersonal(undefined);
    setFeedback(undefined);
  }
  function confirmRename(title:string){
    setPrompt({title,description:'You can change this name again in 30 days. Your ID will stay the same.',
      label:'Save changes',action:()=>void save(true)});
  }
  async function save(confirmed=false){
    if(!verified||busy||!changed||current.loading||current.error)return;
    setSaving(true);setFeedback(undefined);
    try{
      const signal=AbortSignal.timeout(25000);
      if(isSeller&&shop){
        const input=cleanSellerInput(shop);
        if(!confirmed&&seller.saved?.id&&input.name.toLowerCase()!==seller.saved.name.toLowerCase())
          return confirmRename('Change your seller name to “'+input.name+'”?');
        seller.accept(await sources.api.saveSellerProfile(input,signal));
        setShop(undefined);
        setFeedback({error:false,text:input.visible?'Seller profile saved for public games.':'Seller profile saved privately.'});
      }else if(!isSeller&&personal){
        if(!confirmed&&personal.username!==member.saved?.username)
          return confirmRename('Change your username to @'+personal.username+'?');
        member.accept(await memberProfile(owner,signal,personal));
        setPersonal(undefined);
        setFeedback({error:false,text:'Personal profile saved to StudyVerse.'});
        void auth.refresh().catch(()=>{});
      }
    }catch(error){setFeedback({error:true,text:message(error)});}
    finally{setSaving(false);}
  }
  const personalPreview=person&&<PersonalPreview value={person}/>;
  const sellerPreview=store&&<SellerPreview value={store} games={games.saved} gamesError={games.error}/>;
  const editor=isSeller?store&&<SellerProfileCard value={store} busy={setProcessing}
    change={patch=>{setShop({...store,...patch});setFeedback(undefined);}}/>:
    person&&<PersonalFields value={person} busy={setProcessing} email={email}
      change={patch=>{setPersonal({...person,...patch});setFeedback(undefined);}}/>;
  const id=isSeller?store?.id:person?.id;

  return <div className="app-mobile-page mx-auto max-w-6xl space-y-5 px-3 py-4 sm:px-6 sm:py-8 lg:px-8">
    <PageHeading banner="support" icon={UserRound} title="My Profile"
      description="Manage your StudyVerse identity and choose what players see on your games.">
      <div><button type="button" className={secondary} disabled={busy} onClick={openAccount}><ShieldCheck size={16}/>Account &amp; security</button></div>
    </PageHeading>
    <div role="group" aria-label="Profile sections" className="flex rounded-2xl border border-slate-400/25 bg-slate-500/10 p-1">
      {tabs.map(({title,Icon})=>{
        if(!marketplace&&title==='Seller Profile')return null;
        const pending=title==='Personal Profile'?personal:title==='Seller Profile'?shop:undefined;
        return <button key={title} type="button" aria-pressed={tab===title} disabled={busy} onClick={()=>select(title)}
          className={'flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-2 py-2 text-sm font-semibold focus-visible:outline-sky-500 '+
            (tab===title?'bg-indigo-600 text-white shadow-sm':'hover:bg-indigo-500/10')}>
          <Icon size={17} className="hidden shrink-0 sm:block" aria-hidden="true"/>
          <span>{title}{pending&&<span aria-label="Unsaved changes"> •</span>}</span>
        </button>;
      })}
    </div>
    {!online&&<Notice>Offline viewing only. Connect to refresh and save changes.</Notice>}
    {online&&!verified&&<Notice>Verify your account to edit these profiles. <button className={link} onClick={()=>void auth.refresh()}>Refresh account</button></Notice>}
    {tab==='Preview'?<>
      <p className={muted}>{dirty?'Preview includes unsaved changes. Return to each section to save.':'Preview of your saved profiles.'} Your private details stay out of both previews.</p>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Section state={member}>{personalPreview}</Section>
        {marketplace&&<Section state={seller}>{sellerPreview}</Section>}
      </div>
    </>:<Section state={current}>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <form className={card} onSubmit={e=>{e.preventDefault();void save();}}>
          <fieldset disabled={!verified||busy} className="min-w-0 space-y-4">{editor}</fieldset>
          {id&&<CopyId title={isSeller?'Seller ID':'User ID'} id={id}/>}
          {feedback&&<Notice tone={feedback.error?'error':'success'}>{feedback.text}
            {feedback.error&&<> <button type="button" className={link} onClick={()=>{
              setPrompt({title:'Reload this profile?',description:'Your unsaved changes in this section will be lost.',
                label:'Discard and reload',discard:true,action:()=>{reset();current.retry();}});
            }}>Reload saved profile</button></>}
          </Notice>}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-400/25 pt-4">
            {changed&&<button type="button" className={secondary} disabled={busy} onClick={reset}>Discard changes</button>}
            <button className={primary} disabled={!verified||busy||!changed} type="submit">
              {processing?'Preparing photo…':saving?'Saving…':isSeller?'Save seller profile':'Save personal profile'}
            </button>
          </div>
        </form>
        <div className="hidden min-w-0 lg:block">{isSeller?sellerPreview:personalPreview}</div>
      </div>
    </Section>}
    {prompt&&<ConfirmDialog open title={prompt.title} description={prompt.description} confirmLabel={prompt.label}
      destructive={prompt.discard} onCancel={()=>setPrompt(undefined)} onConfirm={()=>{setPrompt(undefined);prompt.action();}}/>}
  </div>;
}
