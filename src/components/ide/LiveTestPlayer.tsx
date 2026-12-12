import React,{useEffect,useMemo,useRef,useState} from 'react';
import { GeneralModulePlayer } from '../games/GeneralModuleGames';
import { DRAFT_TEXTURE_LIMITS,EMPTY_DRAFT_TEXTURES } from '../../engine/runtime/draftTextureAssets';
import { prepareNativeWebGlPreviewAssets,type NativeWebGlPreviewAssets } from '../../engine/runtime/nativeWebGlPreview';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';

type Props=React.ComponentProps<typeof GeneralModulePlayer>&{textures?:readonly PreparedCandidateAsset[]};
type Prepared={key:string;textures:readonly PreparedCandidateAsset[];bundle?:NativeWebGlPreviewAssets;error?:string};

export function LiveTestPlayer({textures=EMPTY_DRAFT_TEXTURES,...props}:Props) {
  const module=props.module;
  const assetSource=props.assetSource;
  // Do not re-decode when unrelated display metadata or layout changes.
  const key = useMemo(
    () =>
      JSON.stringify([
        module.id,
        module.game_type,
        module.framework,
        module.is_builtin,
        module.is_compiled_app,
        module.compiled_html,
        module.portable_package,
        module.source_code,
        module.entry_file,
        module.files,
        module.supported_types,
      ]),
    [
      module.id,
      module.game_type,
      module.framework,
      module.is_builtin,
      module.is_compiled_app,
      module.compiled_html,
      module.portable_package,
      module.source_code,
      module.entry_file,
      module.files,
      module.supported_types,
    ]
  );
  const latest=useRef(module);latest.current=module;
  const [prepared,setPrepared]=useState<Prepared|null>(null);
  useEffect(()=>{
    if(assetSource||!textures.length){setPrepared(null);return;}
    let active=true;
    void prepareNativeWebGlPreviewAssets(latest.current,textures,DRAFT_TEXTURE_LIMITS).then(
      bundle=>{if(active)setPrepared({key,textures,bundle});},
      error=>{if(active)setPrepared({key,textures,error:error instanceof Error?error.message:'Texture validation failed.'});}
    );
    return ()=>{active=false;};
  },[assetSource,key,textures]);
  if(assetSource||!textures.length)return <GeneralModulePlayer {...props}/>;
  // Never launch against an old bundle or silently fall back to source-only.
  if(prepared?.key!==key||prepared.textures!==textures)return <p role="status" className="p-4 text-xs">Preparing local textures…</p>;
  if(prepared.error)return <p role="alert" className="p-4 text-xs text-rose-600 dark:text-rose-300">{prepared.error}</p>;
  if(!prepared.bundle)return null;
  return <GeneralModulePlayer {...props} nativeWebGlPreview={prepared.bundle}/>;
}
