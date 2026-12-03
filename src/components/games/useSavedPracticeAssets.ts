import {useEffect,useState} from 'react';
import type {GameModuleRecord} from '../../types/study';
import type {StudyRepository} from '../../persistence/repository';
import {loadSavedPracticeAssets,type SavedPracticeAssets} from '../../services/savedPracticeAssets';

type State={kind:'loading'}|{kind:'ready';value:SavedPracticeAssets}|{kind:'error';message:string};
type Result={kind:'plain'}|State;
export function useSavedPracticeAssets(repo:StudyRepository,module:GameModuleRecord|null,enabled:boolean):Result {
  const [entry,setEntry]=useState<{repo:StudyRepository;key:string;state:State}|null>(null);
  let key='',error='';
  if(enabled&&module&&!module.is_builtin&&module.id!=='standard'){
    try{
      const token=repo.getProjectAssetSaveToken(module.id);
      if(!token)throw Error('Saved game is no longer available.');
      if(token.assetRevision)key=JSON.stringify([token.moduleId,token.sourceSignature,token.assetRevision]);
    }catch(e){error=e instanceof Error?e.message:'Unable to read saved project.';}
  }
  const id=key?module?.id:undefined;
  useEffect(()=>{
    if(!id||!key){setEntry(null);return;}
    let active=true;
    setEntry({repo,key,state:{kind:'loading'}});
    void loadSavedPracticeAssets(repo,id).then(
      value=>{if(active)setEntry({repo,key,state:{kind:'ready',value}});},
      e=>{if(active)setEntry({repo,key,state:{kind:'error',message:e instanceof Error?e.message:'Unable to load saved textures.'}});}
    );
    return()=>{active=false;};
  },[repo,id,key]);
  if(error)return {kind:'error',message:error};
  if(!key)return {kind:'plain'};
  return entry?.repo===repo&&entry.key===key?entry.state:{kind:'loading'};
}
