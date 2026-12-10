import React,{useId,useState} from 'react';
import { Box, Image, Trash2, Upload } from 'lucide-react';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';
import { decodeSessionGlb } from '../../engine/runtime/sessionGlbDecode.js';

function summarizeGlbAsset(bytes: Uint8Array, byteLength: number): string {
  const kib = Math.ceil(byteLength / 1024);
  try {
    const info = decodeSessionGlb(bytes);
    const animPart = info.animations > 0 ? ` · ${info.animations} anim` : '';
    return `GLB · ${info.meshes} ${info.meshes === 1 ? 'mesh' : 'meshes'} · ${info.sceneTriangles} tris${animPart} · ${kib} KiB`;
  } catch {
    return `GLB · ${kib} KiB`;
  }
}

export function DraftTexturePanel({assets,busy,mode='standard',universal=false,onImport,onRemove}:{
  assets:readonly PreparedCandidateAsset[];
  busy:boolean;
  mode?:'standard'|'session';
  universal?:boolean;
  onImport:(path:string,file:File)=>void;
  onRemove:(path:string)=>void;
}) {
  const session=mode==='session';
  const [path,setPath]=useState('assets/texture.png');
  const pathId=useId();
  return <section aria-label={session?'Local PNG and GLB assets':'Local PNG textures'} className="border-t border-slate-200/70 dark:border-slate-800/80 p-3 space-y-2">
    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
      {session?<Box size={14} aria-hidden="true"/>:<Image size={14} aria-hidden="true"/>}
      {session?`Local PNG & GLB assets (${assets.length}${universal?'':'/4'})`:`Local PNG textures (${assets.length}/4)`}
    </h3>
    <p className="text-[11px] text-slate-600 dark:text-slate-400">
      {session
        ?universal?'Save Module commits source and assets together to quota-backed storage. Static PNG and self-contained uncompressed GLB: up to 16 MiB each, 128 MiB editor working set. Use async asset APIs. Export Source includes supported quota-backed assets; Settings supports bounded version 4 library backup. Standalone export and GitHub binary transfer remain unavailable. Keep original files.':'Save Module preserves assets with source. Preview in Live Test, then install the saved project from the module library. Download App includes local PNG/GLB assets; use full library backup for editable projects. Up to 1 MiB each, 1.5 MiB total; PNG ≤ 1024 px (2 MP total); GLB 2.0 self-contained ≤ 500k scalars / 200k tris.'
        :'Save Module preserves textures with source. Preview in Live Test, then install the saved project from the module library. Download App includes local PNG textures; use full library backup for editable projects. Up to 256 KiB each, 512 KiB total, 1024 px per side, 2 megapixels total.'}
    </p>
    <label htmlFor={pathId} className="block text-[11px] font-medium">{session?'Project asset path':'Project texture path'}</label>
    <input id={pathId} value={path} onChange={e=>setPath(e.target.value)} disabled={busy} className="holo-input w-full min-w-0 rounded-lg px-2 py-1.5 text-xs font-mono"/>
    <label className="holo-btn-secondary inline-flex w-full items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs cursor-pointer">
      <Upload size={14} aria-hidden="true"/>{busy?'Working…':session?'Add / replace PNG or GLB':'Add / replace PNG'}
      <input aria-label={session?'Choose PNG or GLB asset':'Choose PNG texture'} type="file" accept={session?'image/png,.png,model/gltf-binary,.glb':'image/png,.png'} disabled={busy} className="sr-only" onChange={e=>{
        const file=e.target.files?.[0];e.target.value='';
        if(file)onImport(path,file);
      }}/>
    </label>
    <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
      {session
        ?universal?<>Use <code>await StudyVerseAssets.getObjectUrl(path)</code> for images or <code>await StudyVerseAssets.readArrayBuffer(path)</code> for GLB loaders. Choose the same path to replace.</>:<>Use <code>window.StudyVerseAssets.getImageUrl(path)</code>, <code>getGlbBytes(path)</code>, or <code>getModelData(path)</code> in Vanilla JS. Choose the same path to replace an asset.</>
        :<>Use <code>window.StudyVerseAssets.getImageUrl(path)</code> in your JavaScript. Choose the same project path to replace a texture.</>}
    </p>
    {assets.map(({descriptor,bytes})=>{
      const isGlb=descriptor.mediaType==='model/gltf-binary';
      const summary=isGlb
        ?universal?`GLB · ${Math.ceil(descriptor.byteLength/1024)} KiB`:summarizeGlbAsset(bytes,descriptor.byteLength)
        :(()=>{const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);return `PNG · ${view.getUint32(16)}×${view.getUint32(20)} · ${Math.ceil(descriptor.byteLength/1024)} KiB`;})();
      return <div key={descriptor.path} className="flex items-start gap-1 rounded-lg holo-card-subtle p-2">
        <div className="flex-1 min-w-0">
          <button type="button" className="text-left break-all text-xs font-mono" onClick={()=>setPath(descriptor.path)} disabled={busy}>{descriptor.path}</button>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{summary}</p>
        </div>
        <button type="button" className="holo-btn-secondary shrink-0 rounded-md p-1.5" aria-label={(isGlb?'Remove model ':'Remove texture ')+descriptor.path} disabled={busy} onClick={()=>onRemove(descriptor.path)}><Trash2 size={14} aria-hidden="true"/></button>
      </div>;
    })}
  </section>;
}

