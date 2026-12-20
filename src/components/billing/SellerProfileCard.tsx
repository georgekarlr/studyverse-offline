import {ExternalLink,Gamepad2} from 'lucide-react';
import {platformKeys,platforms,handlePattern,safeWebsite,type SellerProfile} from '../../marketplace/sellerProfile';
import {muted,link} from '../ui/WorkspaceUi';
import {card,CopyId,field,label,PhotoPicker,renameDate} from '../views/ProfileFields';

export const emptySeller:SellerProfile={id:'',name:'',bio:'',socials:{},cover:'',website:'',visible:false,version:0};

export function SellerProfileCard({value,change,busy}:{value:SellerProfile;change:(patch:Partial<SellerProfile>)=>void;busy:(loading:boolean)=>void}){
  const next=renameDate(value.renameAt);
  return <>
    <h2 className="text-xl font-bold">Marketplace identity</h2>
    <p className={muted}>Choose how your studio or creator name appears on public games. Personal details stay separate.</p>
    <PhotoPicker cover value={value.cover||''} change={cover=>change({cover})} busy={busy}/>
    <label className={label}>Seller name<input className={field} required minLength={3} maxLength={36} readOnly={!!next}
      autoComplete="off" value={value.name} onChange={e=>change({name:e.target.value})}/></label>
    <p className={muted}>{next?'You can change this name again on '+next+'.':'Choose a unique name with 3–36 characters. Start and end with a letter or number. Renames have a 30-day waiting period.'}</p>
    <label className={label}>Description<textarea className={field} rows={3} maxLength={240}
      placeholder="What kinds of games do you make?" value={value.bio} onChange={e=>change({bio:e.target.value})}/></label>
    <label className={label}>Website<input className={field} type="url" maxLength={300} placeholder="https://example.com"
      autoCapitalize="none" value={value.website||''} onChange={e=>change({website:e.target.value})}/></label>
    <h3 className="font-semibold">Social links</h3>
    <p className={muted}>Enter just the username. Clear any field and save to remove its link.</p>
    <div className="grid gap-4 sm:grid-cols-2">
      {platformKeys.map(key=><label className={label} key={key}>{platforms[key][0]}
        <input className={field} autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={51}
          placeholder="@username" value={value.socials[key]||''} onChange={e=>change({socials:{...value.socials,[key]:e.target.value}})}/>
      </label>)}
    </div>
    <label className="flex min-h-11 items-start gap-3 rounded-2xl bg-indigo-500/10 p-4 text-sm">
      <input type="checkbox" checked={value.visible} className="size-5 shrink-0 accent-indigo-600" onChange={e=>change({visible:e.target.checked})}/>
      <span><strong>Show on public games</strong><span className="mt-1 block">Show your seller details, links and seller ID on existing and future public listings.</span></span>
    </label>
  </>;
}

export interface GameSummary {id:string;title:string}
export function SellerPreview({value,games,gamesError}:{value:SellerProfile;games?:GameSummary[];gamesError?:string}){
  const site=safeWebsite(value.website?.trim()||'');
  return <section className={card}>
    <h2 className="text-sm font-semibold">Seller profile preview</h2>
    {!value.visible&&<p className={muted}>Hidden from the marketplace. This is how your details would look if you shared them.</p>}
    {value.cover&&<img alt="Seller cover" className="aspect-[16/5] w-full rounded-xl object-cover" src={value.cover}/>}
    <h3 className="text-xl font-bold">{value.name.trim()||'Your seller name'}</h3>
    {value.bio.trim()&&<p className={muted}>{value.bio.trim()}</p>}
    {site&&<a href={site} className={link+' block py-2'} rel="noopener noreferrer nofollow ugc" target="_blank">{site} <ExternalLink size={14} className="inline"/></a>}
    <div className="flex flex-wrap gap-x-4">
      {platformKeys.map(key=>{
        const [title,base]=platforms[key];
        const handle=value.socials[key]?.trim().replace(/^@/,'');
        return handle&&handlePattern.test(handle)?<a key={key} href={base+handle} className={link+' inline-flex min-h-11 items-center gap-1'}
          rel="noopener noreferrer nofollow ugc" target="_blank">{title} @{handle}<ExternalLink size={14}/></a>:null;
      })}
    </div>
    {value.id?<CopyId title="Seller ID" id={value.id}/>:<p className={muted}>Your seller ID appears after the first save.</p>}
    <h3 className="flex items-center gap-2 border-t border-slate-400/25 pt-4 font-semibold"><Gamepad2 size={18}/>Public games</h3>
    {games?.length?<ul className="space-y-2">{games.map(game=><li key={game.id} className="rounded-xl bg-slate-500/10 p-3 text-sm">{game.title}</li>)}</ul>:
      <p className={muted}>{gamesError||(games?'No public games yet.':'Loading games…')}</p>}
  </section>;
}
