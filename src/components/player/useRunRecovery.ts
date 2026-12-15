import {useEffect,useRef,useState} from 'react';
import {deleteRecoveryCheckpoint,registerRecoveryFlushHandler,type RecoveryCheckpoint} from '../../persistence/recoveryStore';
import {createRevisionedStudyCheckpointWriter} from '../../services/studyRecovery';
import {recoverySaveMessage} from './RecoverySaveNotice';
import {trackPlaybackWork,useManagedPlaybackScope} from '../../marketplace/playbackTeardown';

type RunType='adventure_run'|'independent_run';

/** Host launch recovery only; the guest's existing game-save contract is unchanged. */
export function useRunRecovery<T>(
  owner:string,runId:string,type:RunType,initial:RecoveryCheckpoint<T>|null|undefined,
  save:(owner:string,state:T,revision:number)=>Promise<RecoveryCheckpoint<T>>
){
  const managedTeardown=useManagedPlaybackScope();
  const latest=useRef<T|null>(initial?.state??null);
  const [error,setError]=useState<string|null>(null);
  const [writer]=useState(()=>createRevisionedStudyCheckpointWriter<T>(
    initial?.revision??0,
    (state,revision)=>save(owner,state,revision),
    revision=>deleteRecoveryCheckpoint(owner,type,runId,revision)
  ));
  const persist=async(strict=false)=>{
    if(latest.current===null){
      if(strict)throw new Error('Game recovery is not ready yet.');
      return;
    }
    try{await trackPlaybackWork(managedTeardown,writer.write(latest.current));setError(null);}
    catch(error){setError(recoverySaveMessage(error));if(strict)throw error;}
  };
  const persistRef=useRef(persist);
  persistRef.current=persist;
  useEffect(()=>registerRecoveryFlushHandler(
    type+':'+owner+':'+runId,strict=>persistRef.current(strict)
  ),[owner,runId,type]);
  return {
    error,
    capture(state:T){latest.current=structuredClone(state);void persist();},
    retry(){void persist();},
    discard:()=>trackPlaybackWork(managedTeardown,writer.discard()),
  };
}
