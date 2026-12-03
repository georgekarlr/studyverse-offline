import React,{useId,useState} from 'react';
import { Image, Trash2, Upload } from 'lucide-react';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';

export function DraftTexturePanel({assets,busy,onImport,onRemove}:{
  assets:readonly PreparedCandidateAsset[];
  busy:boolean;
  onImport:(path:string,file:File)=>void;
  onRemove:(path:string)=>void;
}) {
  const [path,setPath]=useState('assets/texture.png');
  const pathId=useId();
  return <section aria-label="Local PNG textures" className="border-t border-slate-200/70 dark:border-slate-800/80 p-3 space-y-2">
    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"><Image size={14} aria-hidden="true"/>Local PNG textures ({assets.length}/4)</h3>
    <p className="text-[11px] text-slate-600 dark:text-slate-400">Save Module preserves textures with source. Preview in Live Test, then install the saved project from the module library. Download App includes local PNG textures; use full library backup for editable projects. Up to 256 KiB each, 512 KiB total, 1024 px per side, 2 megapixels total.</p>
    <label htmlFor={pathId} className="block text-[11px] font-medium">Project texture path</label>
    <input id={pathId} value={path} onChange={e=>setPath(e.target.value)} disabled={busy} className="holo-input w-full min-w-0 rounded-lg px-2 py-1.5 text-xs font-mono"/>
    <label className="holo-btn-secondary inline-flex w-full items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs cursor-pointer">
      <Upload size={14} aria-hidden="true"/>{busy?'Working…':'Add / replace PNG'}
      <input aria-label="Choose PNG texture" type="file" accept="image/png,.png" disabled={busy} className="sr-only" onChange={e=>{
        const file=e.target.files?.[0];e.target.value='';
        if(file)onImport(path,file);
      }}/>
    </label>
    <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">Use <code>window.StudyVerseAssets.getImageUrl(path)</code> in your JavaScript. Choose the same project path to replace a texture.</p>
    {assets.map(({descriptor,bytes})=>{
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      return <div key={descriptor.path} className="flex items-start gap-1 rounded-lg holo-card-subtle p-2">
        <div className="flex-1 min-w-0">
          <button type="button" className="text-left break-all text-xs font-mono" onClick={()=>setPath(descriptor.path)} disabled={busy}>{descriptor.path}</button>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">PNG · {view.getUint32(16)}×{view.getUint32(20)} · {Math.ceil(descriptor.byteLength/1024)} KiB</p>
        </div>
        <button type="button" className="holo-btn-secondary shrink-0 rounded-md p-1.5" aria-label={'Remove texture '+descriptor.path} disabled={busy} onClick={()=>onRemove(descriptor.path)}><Trash2 size={14} aria-hidden="true"/></button>
      </div>;
    })}
  </section>;
}
