import {useEffect, useId, useMemo, useRef, useState, type FormEvent} from 'react';
import {Check, Copy, ExternalLink, Pencil, Store, X} from 'lucide-react';
import {createMarketplaceApi, MarketplaceApiError, type MarketplaceApi} from '../../marketplace/api';
import {cleanSellerInput, platformKeys, platforms, type SellerProfile, type SellerInput} from '../../marketplace/sellerProfile';
import {Notice, PanelTitle, muted, primary, secondary, link} from '../auth/AccountUi';
import {TopLayerDialog} from '../ui/TopLayerDialog';

function SellerIdentity({profile}:{profile:SellerProfile}) {
  const [status,setStatus]=useState<'idle'|'copied'|'manual'>('idle');
  const id=useRef<HTMLElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(profile.id);
      setStatus('copied');
    } catch {
      if(id.current)window.getSelection()?.selectAllChildren(id.current);
      setStatus('manual');
    }
  }
  return <div className="space-y-3 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="text-lg font-bold">{profile.name}</h3>
      <span className="rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-800 dark:text-indigo-200">
        {profile.visible?'Shown on public games':'Private'}
      </span>
    </div>
    {profile.bio && <p className={muted}>{profile.bio}</p>}
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {platformKeys.map(key=>{
        const handle=profile.socials[key];
        const [label,base]=platforms[key];
        return handle && <a key={key} className={link+' inline-flex min-h-11 items-center gap-1'} href={base+handle}
          target="_blank" rel="noopener noreferrer">{label} @{handle}<ExternalLink size={14} aria-hidden="true"/></a>;
      })}
    </div>
    <div className="flex flex-wrap items-center gap-2 border-t border-slate-400/25 pt-3">
      <div className="min-w-0 text-sm font-medium">Seller ID
        <code ref={id} className="mt-1 block select-all break-all font-mono text-xs">{profile.id}</code>
      </div>
      <button type="button" className={secondary} onClick={()=>void copy()}>
        {status==='copied'?<Check size={16}/>:<Copy size={16}/>}
        <span aria-live="polite">{status==='copied'?'Copied':'Copy ID'}</span>
      </button>
      {status==='manual' && <p role="status" className={muted}>Copy the selected seller ID using your device’s copy command.</p>}
    </div>
  </div>;
}

export function SellerProfileCard({owner,verified,member}:{owner:string;verified:boolean;member:boolean}) {
  const api=useMemo(()=>createMarketplaceApi(owner),[owner]);
  const [profile,setProfile]=useState<SellerProfile|null>();
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [editing,setEditing]=useState<SellerProfile|null>();
  const [saved,setSaved]=useState(false);
  const available=verified && member;

  useEffect(()=>{
    if(editing!==undefined)return;
    if(!available)setProfile(undefined);
    setFailed(false);
    if (!available) return;
    const controller=new AbortController();
    api.sellerProfile(AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]))
      .then(value=>{if(!controller.signal.aborted)setProfile(value);})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[api,available,attempt,editing]);

  function reload(){
    setEditing(undefined);
    setSaved(false);
    setProfile(undefined);
    setAttempt(n=>n+1);
  }
  return <section aria-label="Seller details" className="holo-card min-w-0 space-y-4 rounded-2xl p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <PanelTitle icon={Store}>Seller details</PanelTitle>
      {available && profile!==undefined && <button type="button" className={profile?secondary:primary}
        onClick={()=>{setSaved(false);setEditing(profile);}}>
        <Pencil size={16} aria-hidden="true"/>{profile?'Edit seller details':'Create seller profile'}
      </button>}
    </div>
    {!available ? <p className={muted}>{!verified?'Connect and verify your account to manage your seller profile.':'An active membership is required to manage marketplace seller details.'}</p>
      : failed ? <Notice tone="error">Couldn’t load your seller details. <button type="button" className={link} onClick={reload}>Retry</button></Notice>
      : profile===undefined ? <p role="status" className={muted}>Loading seller details…</p>
      : profile ? <SellerIdentity profile={profile}/>
      : <p className={muted}>Choose a unique seller name for your games. Add a short bio and social links, then decide when to show them in the marketplace.</p>}
    {saved && available && profile && <Notice tone="success">{profile.visible?'Seller details saved for your public games.':'Saved privately. Your seller details are hidden from the marketplace.'}</Notice>}
    {editing!==undefined && <SellerEditor api={api} profile={editing} available={available} onCancel={()=>setEditing(undefined)}
      onReload={reload} onSave={next=>{setProfile(next);setEditing(undefined);setSaved(true);}}/>}
  </section>;
}

const field='holo-input mt-1 block min-h-11 w-full rounded-xl px-3 py-2 text-sm font-normal';
function SellerEditor({api,profile,available,onCancel,onReload,onSave}:{
  available:boolean;
  api:MarketplaceApi; profile:SellerProfile|null; onCancel:()=>void; onReload:()=>void; onSave:(value:SellerProfile)=>void;
}) {
  const titleId=useId();
  const [draft,setDraft]=useState<SellerInput>(()=>profile??{name:'',bio:'',visible:false,socials:{},version:0});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [stale,setStale]=useState(false);
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  async function submit(e:FormEvent) {
    e.preventDefault();
    if(pending.current||stale||!available)return;
    let value:SellerInput;
    try { value=cleanSellerInput(draft); }
    catch(reason){setError((reason as Error).message);return;}
    setBusy(true);
    setError('');
    const controller=new AbortController();
    pending.current=controller;
    try {
      const result=await api.saveSellerProfile(value,AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]));
      if(!controller.signal.aborted)onSave(result);
    } catch(reason) {
      if(controller.signal.aborted)return;
      setStale(!(reason instanceof MarketplaceApiError)||['seller_changed','seller_unconfirmed'].includes(reason.code));
      setError(reason instanceof MarketplaceApiError?reason.message:'Save unconfirmed. Reload to see the latest saved details.');
      setBusy(false);
    } finally { pending.current=null; }
  }
  return <TopLayerDialog titleId={titleId} onCancel={onCancel} busy={busy}>
    <form className="app-top-layer-panel rounded-2xl" onSubmit={submit}>
      <header className="app-top-layer-heading flex items-center justify-between gap-2 px-5 py-3">
        <h2 id={titleId} className="text-lg font-semibold">{profile?'Edit seller details':'Create seller profile'}</h2>
        <button className={secondary} disabled={busy} type="button" aria-label="Close" onClick={onCancel}><X size={18}/></button>
      </header>
      <div className="app-top-layer-body space-y-4 p-5 sm:p-6">
        <fieldset disabled={busy||stale} className="min-w-0 space-y-4 text-sm font-semibold">
          <label className="block">Seller name
            <input className={field} value={draft.name} required minLength={3} maxLength={36} autoComplete="off"
              placeholder="Example Studio" onChange={e=>setDraft({...draft,name:e.target.value})}/>
            <span className={muted+' mt-1 block font-normal'}>Use 3–36 letters A–Z, numbers, spaces, dots, underscores or hyphens. Names are unique regardless of capitalization.</span>
          </label>
          <label className="block">Bio <span className="font-normal">({draft.bio.length}/240)</span>
            <textarea className={field} rows={2} maxLength={240} placeholder="What kinds of games do you make?" value={draft.bio}
              onChange={e=>setDraft({...draft,bio:e.target.value})}/>
          </label>
          <div>
            <h3>Social profiles <span className="font-normal">(optional)</span></h3>
            <p className={muted+' font-normal'}>Enter usernames. Leave a field blank to remove its link.</p>
            <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
              {platformKeys.map(key=><label key={key} className="min-w-0">{platforms[key][0]}
                <input autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={51} placeholder="@username" className={field}
                  value={draft.socials[key]??''} onChange={e=>setDraft({...draft,socials:{...draft.socials,[key]:e.target.value}})}/>
              </label>)}
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-indigo-400/40 bg-indigo-500/5 p-4">
            <input type="checkbox" checked={draft.visible} className="mt-0.5 size-5 shrink-0 accent-indigo-600"
              onChange={e=>setDraft({...draft,visible:e.target.checked})}/>
            <span>Show on public games
              <span className={muted+' mt-1 block font-normal'}>Marketplace visitors can see your seller name, ID, bio and social links on existing and future public games. Leave this off to keep your details private.</span>
            </span>
          </label>
          <p className={muted+' font-normal'}>{profile?'Changing your name keeps your ID and makes the old name available.':'Your permanent seller ID is created when you save.'}</p>
        </fieldset>
      </div>
      <footer className="app-top-layer-actions space-y-2 border-t border-slate-400/25 p-4">
        {!available && <Notice>Reconnect and verify your membership to save these details.</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={secondary} disabled={busy} onClick={onCancel}>Cancel</button>
          {stale?<button type="button" className={primary} onClick={onReload}>Reload saved details</button>:
            <button type="submit" className={primary} disabled={busy||!available}>{busy?'Saving…':draft.visible?'Save and show profile':'Save privately'}</button>}
        </div>
      </footer>
    </form>
  </TopLayerDialog>;
}
