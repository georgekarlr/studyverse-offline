import type {StudyRepository} from '../persistence/repository';
import type {PracticeLaunchConfig,StudySessionRecord} from '../types/study';
import type {SessionCompletion} from '../engine/runtime/sessionController';

type RecordInput=Parameters<StudyRepository['recordStudySession']>[0];
/** Immutable host-owned record input. Never accept a guest-supplied score. */
export function makeSessionRecordInput(completion:SessionCompletion,mode:PracticeLaunchConfig['mode'],startedAt:string,completionId?:string):RecordInput|null{
  if(!completion.recordable.length)return null;
  return structuredClone({
    ...(completionId?{completionId}:{}),
    studySetId:completion.recordable[0].entry.studySetId,mode,startedAt,
    attempts:completion.recordable.map(a=>({
      studySetId:a.entry.studySetId,studyItemId:a.entry.item.id,itemType:a.entry.item.item_type,
      strategy:a.entry.item.data.answer_key.grading_policy==='completion'?'completion':a.entry.item.data.answer_key.evaluator.strategy,
      userResponse:a.answer??{},isCorrect:a.result.isCorrect,isCompletionOnly:a.result.isCompletionOnly,score:a.result.score,
    })),
  });
}
/** Coalesce repeated saves, retain the exact snapshot on error, and retry
 * only after the staged SQLite transaction rejects. */
export function createSessionCompletionRecorder(repo:Pick<StudyRepository,'recordStudySession'>,completion:SessionCompletion,mode:PracticeLaunchConfig['mode'],startedAt:string,completionId?:string){
  const input=makeSessionRecordInput(completion,mode,startedAt,completionId);
  let pending:Promise<StudySessionRecord|null>|undefined;
  return {
    save():Promise<StudySessionRecord|null>{
      if(!pending){
        pending=Promise.resolve().then(()=>input?repo.recordStudySession(structuredClone(input)):null).catch(error=>{pending=undefined;throw error;});
      }
      return pending;
    },
  };
}
