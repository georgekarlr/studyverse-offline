import {useRef,useState} from 'react';
import {Check,Copy,ImagePlus,LockKeyhole,UserRound} from 'lucide-react';
import {muted,secondary} from '../ui/WorkspaceUi';
import type {MemberProfile} from '../../services/memberProfile';

export const card='holo-card min-w-0 space-y-4 rounded-2xl p-4 sm:p-6 [overflow-wrap:anywhere]';
export const field='holo-input mt-1.5 block min-h-11 w-full rounded-xl px-3 py-2 text-base font-normal disabled:opacity-70';
export const label='block min-w-0 text-sm font-semibold';

export function CopyId({title,id}:{title:string;id:string}) {
  const [status,setStatus]=useState('');
  const ref=useRef<HTMLElement>(null);
  async function copy(){
    try{await navigator.clipboard.writeText(id);setStatus('Copied');}
    catch{if(ref.current)window.getSelection()?.selectAllChildren(ref.current);setStatus('Copy the selected ID manually.');}
  }
  return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/25 pt-4">
    <div className={label}>{title}<code ref={ref} className="mt-1 block select-all break-all font-mono text-xs font-normal">{id}</code></div>
    <button type="button" className={secondary} onClick={()=>void copy()}>
      {status==='Copied'?<Check size={16}/>:<Copy size={16}/>}Copy ID
    </button>
    <span aria-live="polite" className={muted}>{status}</span>
  </div>;
}

export function renameDate(value?:string|null){
  return value&&Date.parse(value)>Date.now()?new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'';
}

// Re-encode the center crop so the original file and camera metadata stay local.
async function crop(file:File,cover:boolean){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10*1024*1024)
    throw new Error('Choose a JPEG, PNG or WebP photo up to 10 MiB.');
  const image=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas');
    for(const factor of [1,0.75,0.5]){
      const width=canvas.width=Math.round((cover?800:256)*factor);
      const height=canvas.height=Math.round((cover?250:256)*factor);
      const ctx=canvas.getContext('2d');
      if(!ctx)break;
      const scale=Math.max(width/image.width,height/image.height);
      ctx.fillStyle='#fff';
      ctx.fillRect(0,0,width,height);
      ctx.drawImage(image,(width-image.width*scale)/2,(height-image.height*scale)/2,image.width*scale,image.height*scale);
      for(const quality of [.87,.73,.55,.4]){
        const data=canvas.toDataURL('image/jpeg',quality);
        if(data.startsWith('data:image/jpeg;base64,')&&data.length<=(cover?46000:30000))return data;
      }
    }
    throw new Error('Choose a smaller photo.');
  } finally {image.close();}
}

export function PhotoPicker({value,cover=false,change,busy}:{value:string;cover?:boolean;change:(value:string)=>void;busy:(loading:boolean)=>void}){
  const input=useRef<HTMLInputElement>(null);
  const [error,setError]=useState('');
  async function select(file:File){
    setError('');busy(true);
    try{change(await crop(file,cover));}
    catch(e){setError(e instanceof DOMException?'Could not open this photo. Choose another.':(e as Error).message);}
    finally{busy(false);}
  }
  return <div className="space-y-3">
    <div className={cover?'aspect-[16/5] w-full overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-700 to-sky-500':'grid size-24 place-items-center overflow-hidden rounded-full bg-indigo-500/15'}>
      {value?<img src={value} alt={cover?'Seller cover':'Personal profile'} className="h-full w-full object-cover"/>:!cover&&<UserRound size={38} aria-hidden="true"/>}
    </div>
    <input hidden type="file" accept="image/png,image/jpeg,image/webp" ref={input} onChange={event=>{
      const file=event.target.files?.[0];event.target.value='';if(file)void select(file);
    }}/>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={secondary} onClick={()=>input.current?.click()}><ImagePlus size={16}/>
        {value?'Change':'Add'} {cover?'cover photo':'photo'}</button>
      {value&&<button className={secondary} type="button" onClick={()=>{setError('');change('');}}>Remove</button>}
    </div>
    <p className={muted}>JPEG, PNG or WebP up to 10 MiB. Cropped to {cover?'a wide banner':'a square'}.</p>
    {error&&<p role="alert" className={muted}>{error}</p>}
  </div>;
}

export function PersonalFields({value,change,email,busy}:{value:MemberProfile;change:(patch:Partial<MemberProfile>)=>void;email:string;busy:(loading:boolean)=>void}){
  const next=renameDate(value.renameAt);
  return <>
    <h2 className="text-xl font-bold">StudyVerse identity</h2>
    <p className={muted}>{value.privateProfile?'Your StudyVerse profile is private.':'Your display name, username and bio appear on your StudyVerse profile.'}</p>
    <PhotoPicker value={value.photo} change={photo=>change({photo,photoPublic:false})} busy={busy}/>
    {value.photo&&!value.privateProfile&&<label className="flex min-h-11 items-center gap-3 text-sm">
      <input className="size-5 accent-indigo-600" type="checkbox" checked={value.photoPublic} onChange={e=>change({photoPublic:e.target.checked})}/>
      Show photo on my public profile
    </label>}
    <div className="grid gap-4 sm:grid-cols-2">
      <label className={label}>Display name<input className={field} required maxLength={100} value={value.displayName}
        onChange={e=>change({displayName:e.target.value})}/></label>
      <label className={label}>Username<input className={field} autoCapitalize="none" spellCheck={false} autoComplete="off"
        readOnly={!!next} required minLength={3} maxLength={30} pattern="[a-z0-9_]{3,30}" value={value.username}
        onChange={e=>change({username:e.target.value.replace(/^@/,'').toLowerCase()})}/></label>
    </div>
    <p className={muted}>{next?'You can change your username again on '+next+'.':'Use 3–30 lowercase letters, numbers or underscores. After a change, wait 30 days to rename again.'}</p>
    <label className={label}>Bio<textarea className={field} rows={4} maxLength={2000} value={value.bio}
      placeholder="What are you studying?" onChange={e=>change({bio:e.target.value})}/></label>
    <div className="space-y-4 rounded-2xl bg-slate-500/10 p-4">
      <h3 className="flex items-center gap-2 font-semibold"><LockKeyhole size={16}/>Only you</h3>
      <label className={label}>Real name <span className="font-normal">(optional)</span>
        <input className={field} maxLength={100} autoComplete="off" value={value.realName} onChange={e=>change({realName:e.target.value})}/>
      </label>
      {email&&<div className={label}>Sign-in email<p className={muted}>{email}</p></div>}
    </div>
  </>;
}

export function PersonalPreview({value}:{value:Pick<MemberProfile,'privateProfile'|'photoPublic'|'photo'|'displayName'|'username'|'bio'>}){
  return <section className={card}>
    <h2 className="text-sm font-semibold">Personal profile preview</h2>
    {value.privateProfile?<p className={muted}>Your personal profile is private.</p>:<>
      <div className="flex flex-wrap items-center gap-4">
        {value.photoPublic&&value.photo?<img className="size-20 rounded-full object-cover" src={value.photo} alt=""/>:
          <div className="grid size-16 place-items-center rounded-full bg-indigo-500/15 text-2xl font-bold">{Array.from(value.displayName.trim())[0]?.toUpperCase()}</div>}
        <div className="min-w-0"><h3 className="text-xl font-bold">{value.displayName.trim()||'Display name'}</h3>
          <p className={muted}>@{value.username}</p></div>
      </div>
      <p className={muted+' whitespace-pre-wrap'}>{value.bio.trim()}</p>
    </>}
  </section>;
}
