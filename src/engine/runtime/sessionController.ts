import {immutableSessionQueue} from './immutableSessionQueue';
import type {AnswerCheckMode,EvaluationResult,LearnerAnswer,StudyItemType,StudyQueueItem} from '../../types/study';
import {normalizeGameAnswer,projectPublicGameItem} from '../localHtmlModuleSdk';
import {evaluateStudyItem} from '../evaluator';
import {evaluateSessionResponses,projectAnswerFeedback,type EvaluatedSessionAttempt} from '../studySessionHelpers';

export const SESSION_PROTOCOL_VERSION=1 as const;
export type SessionFinishReason='completed'|'timeout'|'defeat';
export interface PublicSessionState{
  readonly version:typeof SESSION_PROTOCOL_VERSION;
  readonly revision:number;
  readonly index:number;
  readonly total:number;
  readonly answeredCount:number;
  readonly remainingSeconds:number|null;
  readonly checkMode:AnswerCheckMode;
  readonly item:ReturnType<typeof projectPublicGameItem>;
  readonly answer:LearnerAnswer|null;
  readonly editing:boolean;
  readonly encounter?:{mode:'completion'|'mastery';pass:number;mastered:number;gradedTotal:number;pending:number;eligible:boolean;perfect:boolean;canAdvance:boolean;paused:boolean;limitReached:boolean;defeatPending?:boolean};
  readonly feedback:Pick<EvaluationResult,'isCorrect'|'isCompletionOnly'|'score'|'feedback'|'correctAnswerDisplay'|'explanation'>|null;
}
export type SessionRequestKind='finish_requested'|'exit_requested'|'defeat_requested';
export type SessionRequestDecision=
  | {accepted:true;kind:'state'|SessionRequestKind;state:PublicSessionState}
  | {accepted:false;reason:'invalid_source'|'inactive'|'invalid_envelope'|'invalid_token'|'stale_revision'|'invalid_answer'|'already_answered'|'out_of_bounds'|'unknown_type'};
export interface SessionCompletion{
  readonly reason:SessionFinishReason;
  readonly attempts:EvaluatedSessionAttempt[];
  readonly recordable:EvaluatedSessionAttempt[];
  readonly encounter?:{mode:'completion'|'mastery';eligible:boolean;perfect:boolean;pass:number;attemptCount:number};
}
export const SESSION_CONTROLLER_SNAPSHOT_VERSION=1 as const;
export interface SessionControllerSnapshot{
  readonly version:typeof SESSION_CONTROLLER_SNAPSHOT_VERSION;
  readonly queue:StudyQueueItem[];
  readonly supportedTypes:StudyItemType[];
  readonly moduleName:string;
  readonly checkMode:AnswerCheckMode;
  readonly showCorrectAnswer?:boolean;
  readonly encounterMode?:'completion'|'mastery';
  readonly repeatIncorrect?:boolean;
  readonly timerSeconds?:number;
  readonly remainingMs:number|null;
  readonly savedAtWallMs:number;
  readonly index:number;
  readonly revision:number;
  readonly phase:'active'|'finished';
  readonly answers:Record<string,LearnerAnswer>;
  readonly results:Record<string,EvaluationResult>;
  readonly reopened:string[];
  readonly firstResults:Record<string,EvaluationResult>;
  /** Optional on older host checkpoints; never sent to the guest. */
  readonly firstAnswers?:Record<string,LearnerAnswer>;
  readonly pass:number;
  readonly passQueue:number[];
  readonly passPosition:number;
  readonly currentAccepted:boolean;
  readonly paused:boolean;
  readonly defeatPending:boolean;
  readonly attemptCount:number;
}
export interface SessionController{
  getState():PublicSessionState;
  /** Clock-only read; does not project questions or scan answer records. */
  getRemainingSeconds():number|null;
  exportSnapshot(reuseRecoveryQueue?:boolean):SessionControllerSnapshot;
  handleMessage(input:{source:unknown;expectedSource:unknown;data:unknown}):SessionRequestDecision;
  navigate(index:number):boolean;
  reopenAnswer():boolean;
  setPaused(paused:boolean):boolean;
  finish(reason:SessionFinishReason):SessionCompletion|null;
  expireIfDue():SessionCompletion|null;
  dispose():void;
}
interface Options{
  queue:readonly StudyQueueItem[];
  supportedTypes:readonly StudyItemType[];
  moduleName:string;
  token:string;
  checkMode:AnswerCheckMode;
  showCorrectAnswer?:boolean;
  encounterMode?:'completion'|'mastery';
  repeatIncorrect?:boolean;
  timerSeconds?:number;
  /** Trusted monotonic milliseconds; browser integration supplies performance.now. */
  now:()=>number;
}
interface InternalSeed{
  remainingMs:number|null;
  index:number;
  revision:number;
  phase:'active'|'finished';
  answers:Record<string,LearnerAnswer>;
  results:Record<string,EvaluationResult>;
  reopened:string[];
  firstResults:Record<string,EvaluationResult>;
  firstAnswers?:Record<string,LearnerAnswer>;
  pass:number;
  passQueue:number[];
  passPosition:number;
  currentAccepted:boolean;
  paused:boolean;
  defeatPending:boolean;
  attemptCount:number;
}
const activeTypes=new Set<StudyItemType>(['flashcard','multiple_choice','multiple_select','fill_blank','short_answer','matching','ordering']);
function plain(value:unknown):value is Record<string,unknown>{
  if(value===null||typeof value!=='object'||Array.isArray(value))return false;
  const proto=Object.getPrototypeOf(value);
  return proto===Object.prototype||proto===null;
}
function exactKeys(record:Record<string,unknown>,keys:readonly string[]){
  return Object.keys(record).length===keys.length&&keys.every(k=>Object.hasOwn(record,k));
}
function buildSessionController(options:Options,seed?:InternalSeed):SessionController{
  const queue=structuredClone(options.queue.filter(q=>q.included));
  if(!queue.length||new Set(queue.map(q=>q.queueKey)).size!==queue.length||queue.some(q=>!q.queueKey))throw Error('Choose a nonempty study queue with unique entries.');
  const supported=new Set(options.supportedTypes);
  if(!supported.size||[...supported].some(t=>!activeTypes.has(t))||queue.some(q=>q.item.item_type!==q.item.data.item_type||!supported.has(q.item.item_type)))throw Error('Session game must support every included study item type.');
  const {token,moduleName,checkMode,now}=options;
  if(!token||!moduleName.trim()||(checkMode!=='after_answering'&&checkMode!=='review_at_end'))throw Error('Invalid session configuration.');
  if(options.timerSeconds!==undefined&&(!Number.isSafeInteger(options.timerSeconds)||options.timerSeconds<=0||options.timerSeconds>Number.MAX_SAFE_INTEGER/1000))throw Error('Invalid session timer.');
  let lastClock=now();
  if(!Number.isFinite(lastClock))throw Error('Invalid session clock.');
  const initialRemainingMs=seed?seed.remainingMs:(options.timerSeconds===undefined?null:options.timerSeconds*1000);
  const deadline=initialRemainingMs===null?null:lastClock+Math.max(0,initialRemainingMs);
  const answers:Record<string,LearnerAnswer>=Object.create(null);
  const results:Record<string,EvaluationResult>=Object.create(null);
  const reopened=new Set<string>(seed?.reopened??[]);
  const mode=options.encounterMode;
  if(mode!==undefined&&(mode!=='completion'&&mode!=='mastery'||checkMode!=='after_answering'))throw Error('Continuous encounters require immediate checking.');
  const firstResults:Record<string,EvaluationResult>=Object.create(null);
  const firstAnswers:Record<string,LearnerAnswer>=Object.create(null);
  if(seed){
    for(const q of queue){
      if(Object.hasOwn(seed.answers,q.queueKey))answers[q.queueKey]=structuredClone(seed.answers[q.queueKey]);
      if(Object.hasOwn(seed.results,q.queueKey))results[q.queueKey]=structuredClone(seed.results[q.queueKey]);
      if(Object.hasOwn(seed.firstResults,q.queueKey))firstResults[q.queueKey]=structuredClone(seed.firstResults[q.queueKey]);
      if(seed.firstAnswers&&Object.hasOwn(seed.firstAnswers,q.queueKey))firstAnswers[q.queueKey]=structuredClone(seed.firstAnswers[q.queueKey]);
    }
  }
  const gradedTotal=queue.filter(q=>q.item.item_type!=='flashcard').length;
  let pass=seed?.pass??1,
    passQueue=seed?.passQueue?.length?structuredClone(seed.passQueue):queue.map((_,i)=>i),
    passPosition=seed?.passPosition??0,
    currentAccepted=seed?.currentAccepted??false,
    paused=seed?.paused??false,
    defeatPending=seed?.defeatPending??false,
    attemptCount=seed?.attemptCount??0;
  const attemptLimit=Math.max(1000,queue.length*20);
  // Only answer-dependent aggregates are cached. Pass, pause and eligibility
  // continue to use the current authoritative transition state.
  let aggregateCache:{answered:number;misses:number[];mastered:number;firstPerfect:boolean}|null=null;
  function aggregates(){
    if(aggregateCache)return aggregateCache;
    const misses:number[]=[];let mastered=0,answered=0,firstPerfect=true;
    for(let i=0;i<queue.length;i++){
      const key=queue[i].queueKey,result=results[key];
      if(Object.hasOwn(answers,key))answered++;
      if(result&&!result.isCompletionOnly){if(result.score<1)misses.push(i);else if(result.score===1)mastered++;}
      if(!firstResults[key]?.isCorrect)firstPerfect=false;
    }
    return aggregateCache={answered,misses,mastered,firstPerfect};
  }
  const missIndices=()=>aggregates().misses.slice();
  function encounterStatus(){
    const {misses,answered,mastered,firstPerfect}=aggregates();
    const complete=answered===queue.length;
    const reviewRequired=mode==='mastery'||(mode==='completion'&&Boolean(options.repeatIncorrect)&&pass===1);
    const remainingInPass=passPosition<passQueue.length-1;
    const eligible=complete&&!remainingInPass&&currentAccepted&&(!reviewRequired||!misses.length);
    const perfect=eligible&&gradedTotal>0&&firstPerfect;
    const limitReached=attemptCount>=attemptLimit;
    return {mode:mode!,pass,mastered,gradedTotal,pending:misses.length,eligible,perfect,canAdvance:!defeatPending&&currentAccepted&&!eligible&&!limitReached&&(remainingInPass||reviewRequired&&misses.length>0),paused,limitReached,...(defeatPending?{defeatPending:true}:{})};
  }
  let index=seed?.index??0,revision=seed?.revision??0,phase:'active'|'finished'|'disposed'=seed?.phase??'active';
  function remainingMs():number|null{
    if(deadline===null)return null;
    const time=now();
    if(Number.isFinite(time))lastClock=Math.max(lastClock,time);
    return Math.max(0,deadline-lastClock);
  }
  function remaining(){
    const ms=remainingMs();
    return ms===null?null:Math.max(0,Math.ceil(ms/1000));
  }
  const active=()=>phase==='active'&&remaining()!==0;
  function getState():PublicSessionState{
    const entry=queue[index],evaluated=checkMode==='after_answering'&&!reopened.has(entry.queueKey)&&(!mode||currentAccepted)?results[entry.queueKey]:undefined;
    const result=evaluated?projectAnswerFeedback(evaluated,options.showCorrectAnswer):undefined;
    // No future items, queue/database IDs, grading keys or aggregate correctness.
    return structuredClone({
      version:SESSION_PROTOCOL_VERSION,revision,index,total:queue.length,
      answeredCount:aggregates().answered,remainingSeconds:remaining(),checkMode,
      item:projectPublicGameItem(entry.item.data),answer:mode&&!currentAccepted?null:answers[entry.queueKey]??null,editing:!mode&&reopened.has(entry.queueKey),
      ...(mode?{encounter:encounterStatus()}:{}),
      feedback:result?{isCorrect:result.isCorrect,isCompletionOnly:result.isCompletionOnly,score:result.score,feedback:result.feedback,correctAnswerDisplay:result.correctAnswerDisplay,explanation:result.explanation}:null,
    });
  }
  function toPlainRecord<T>(src:Record<string,T>):Record<string,T>{
    const out:Record<string,T>={};
    for(const q of queue){
      if(Object.hasOwn(src,q.queueKey))Object.defineProperty(out,q.queueKey,{value:src[q.queueKey],enumerable:true,configurable:true,writable:true});
    }
    return out;
  }
  let recoveryQueue:StudyQueueItem[]|undefined;
  function exportSnapshot(reuseRecoveryQueue=false):SessionControllerSnapshot{
    const snapshot=structuredClone({
      version:SESSION_CONTROLLER_SNAPSHOT_VERSION,
      queue:reuseRecoveryQueue?[]:queue,
      supportedTypes:Array.from(supported),
      moduleName,
      checkMode,
      ...(options.showCorrectAnswer!==undefined?{showCorrectAnswer:options.showCorrectAnswer}:{}),
      ...(mode!==undefined?{encounterMode:mode}:{}),
      ...(options.repeatIncorrect!==undefined?{repeatIncorrect:options.repeatIncorrect}:{}),
      ...(options.timerSeconds!==undefined?{timerSeconds:options.timerSeconds}:{}),
      remainingMs:remainingMs(),
      savedAtWallMs:Date.now(),
      index,
      revision,
      phase:phase==='disposed'?'finished':phase,
      answers:toPlainRecord(answers),
      results:toPlainRecord(results),
      reopened:Array.from(reopened),
      firstResults:toPlainRecord(firstResults),
      firstAnswers:toPlainRecord(firstAnswers),
      pass,
      passQueue,
      passPosition,
      currentAccepted,
      paused,
      defeatPending,
      attemptCount,
    }) as SessionControllerSnapshot;
    return reuseRecoveryQueue?{...snapshot,queue:recoveryQueue??=immutableSessionQueue(queue)}:snapshot;
  }
  function navigate(next:number){
    if(mode||!active()||!Number.isSafeInteger(next)||next<0||next>=queue.length)return false;
    if(next!==index){index=next;revision++;}
    return true;
  }
  function reopenAnswer(){
    const key=queue[index].queueKey;
    if(mode||!active()||!Object.hasOwn(answers,key)||reopened.has(key))return false;
    reopened.add(key);revision++;return true;
  }
  function finish(reason:SessionFinishReason):SessionCompletion|null{
    if(phase!=='active')return null;
    const expired=remaining()===0;
    if(reason==='timeout'&&!expired)return null;
    const sessionQueue=queue.map(q=>({...q,moduleId:'session'}));
    const attempts=evaluateSessionResponses(sessionQueue,answers,new Map([['session',moduleName]]),false,checkMode==='after_answering'?results:undefined);
    const recordable=checkMode==='review_at_end'?attempts:attempts.filter(a=>a.answer!==null);
    const status=mode?encounterStatus():undefined;
    const completion=structuredClone({reason:expired?'timeout' as const:defeatPending?'defeat' as const:reason,attempts,recordable,...(status?{encounter:{mode:status.mode,eligible:status.eligible,perfect:status.perfect,pass:status.pass,attemptCount}}:{})});
    phase='finished';revision++;
    return completion;
  }
  function handleMessage({source,expectedSource,data}:Parameters<SessionController['handleMessage']>[0]):SessionRequestDecision{
    if(!expectedSource||source!==expectedSource)return {accepted:false,reason:'invalid_source'};
    if(!active()||defeatPending)return {accepted:false,reason:'inactive'};
    if(!plain(data)||data.version!==SESSION_PROTOCOL_VERSION||typeof data.type!=='string')return {accepted:false,reason:'invalid_envelope'};
    if(data.token!==token)return {accepted:false,reason:'invalid_token'};
    if(data.revision!==revision)return {accepted:false,reason:'stale_revision'};
    const defeat=data.type==='STUDYVERSE_SESSION_REQUEST_DEFEAT_EXIT'||data.type==='STUDYVERSE_SESSION_REQUEST_DEFEAT_REVIEW';
    // A terminal report may cross a host menu's pause message; all other guest actions stay blocked.
    if(mode&&paused&&!defeat)return {accepted:false,reason:'inactive'};
    const common=['version','type','token','revision'];
    const state=():SessionRequestDecision=>({accepted:true,kind:'state',state:getState()});
    switch(data.type){
      case 'STUDYVERSE_SESSION_SUBMIT':{
        if(!exactKeys(data,[...common,'answer']))return {accepted:false,reason:'invalid_envelope'};
        const entry=queue[index],key=entry.queueKey;
        if(mode?(currentAccepted||attemptCount>=attemptLimit):(Object.hasOwn(answers,key)&&!reopened.has(key)))return {accepted:false,reason:'already_answered'};
        let answer:LearnerAnswer;
        try{answer=normalizeGameAnswer(projectPublicGameItem(entry.item.data),data.answer);}
        catch{return {accepted:false,reason:'invalid_answer'};}
        // Review at End never runs the evaluator on the submission path.
        if(checkMode==='after_answering'){
          const result=evaluateStudyItem(entry.item.data,answer);
          if(!result.valid)return {accepted:false,reason:'invalid_answer'};
          results[key]=result;
          if(mode){if(!Object.hasOwn(firstResults,key)){firstResults[key]=result;firstAnswers[key]=structuredClone(answer);}currentAccepted=true;attemptCount++;}
        }
        answers[key]=answer;aggregateCache=null;reopened.delete(key);revision++;
        return state();
      }
      case 'STUDYVERSE_SESSION_PREVIOUS':
      case 'STUDYVERSE_SESSION_NEXT':
        if(!exactKeys(data,common))return {accepted:false,reason:'invalid_envelope'};
        if(mode){
          if(data.type!=='STUDYVERSE_SESSION_NEXT'||!encounterStatus().canAdvance)return {accepted:false,reason:'out_of_bounds'};
          if(passPosition+1<passQueue.length)passPosition++;
          else{passQueue=missIndices();passPosition=0;pass++;}
          index=passQueue[passPosition];currentAccepted=false;revision++;return state();
        }
        return navigate(index+(data.type==='STUDYVERSE_SESSION_NEXT'?1:-1))?state():{accepted:false,reason:'out_of_bounds'};
      case 'STUDYVERSE_SESSION_REQUEST_FINISH':
      case 'STUDYVERSE_SESSION_REQUEST_EXIT':
      case 'STUDYVERSE_SESSION_REQUEST_DEFEAT_EXIT': // Compatibility with previously imported games.
      case 'STUDYVERSE_SESSION_REQUEST_DEFEAT_REVIEW':
        if(!exactKeys(data,common))return {accepted:false,reason:'invalid_envelope'};
        if(mode&&data.type==='STUDYVERSE_SESSION_REQUEST_FINISH'&&!encounterStatus().eligible)return {accepted:false,reason:'out_of_bounds'};
        if(defeat&&!mode)return {accepted:false,reason:'out_of_bounds'};
        if(defeat){defeatPending=true;paused=true;}
        revision++;
        return {accepted:true,kind:data.type==='STUDYVERSE_SESSION_REQUEST_FINISH'?'finish_requested':defeat?'defeat_requested':'exit_requested',state:getState()};
      default:return {accepted:false,reason:'unknown_type'};
    }
  }
  return {getState,getRemainingSeconds:remaining,exportSnapshot,handleMessage,navigate,reopenAnswer,setPaused(value){if(!mode||phase!=='active'||defeatPending||paused===value)return false;paused=value;return true;},finish,expireIfDue:()=>remaining()===0?finish('timeout'):null,dispose(){phase='disposed';revision++;}};
}
/** Host-only foundation. No frame, persistence or registry readiness changes. */
export function createSessionController(options:Options):SessionController{
  return buildSessionController(options);
}
/** Restore an authoritative controller snapshot using a fresh runtime launch token. */
export function restoreSessionController(
  snapshot:SessionControllerSnapshot,
  options:{token:string;now:()=>number;currentWallMs?:number}
):SessionController{
  if(!snapshot||snapshot.version!==SESSION_CONTROLLER_SNAPSHOT_VERSION)throw Error('Unsupported session checkpoint format.');
  if(!Array.isArray(snapshot.queue)||!snapshot.queue.length)throw Error('Session checkpoint has an empty study queue.');
  if(!Number.isSafeInteger(snapshot.index)||snapshot.index<0||snapshot.index>=snapshot.queue.length)throw Error('Session checkpoint item index is out of range.');
  if(!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0)throw Error('Session checkpoint revision is invalid.');
  if(snapshot.phase!=='active'&&snapshot.phase!=='finished')throw Error('Session checkpoint phase is invalid.');
  if(!Array.isArray(snapshot.passQueue)||!snapshot.passQueue.length||snapshot.passQueue.some(i=>!Number.isSafeInteger(i)||i<0||i>=snapshot.queue.length))throw Error('Session checkpoint pass queue is invalid.');
  if(!Number.isSafeInteger(snapshot.passPosition)||snapshot.passPosition<0||snapshot.passPosition>=snapshot.passQueue.length)throw Error('Session checkpoint pass position is invalid.');
  if(!Number.isSafeInteger(snapshot.pass)||snapshot.pass<1||!Number.isSafeInteger(snapshot.attemptCount)||snapshot.attemptCount<0)throw Error('Session checkpoint progression is invalid.');
  let remainingMs:number|null=snapshot.remainingMs;
  if(remainingMs!==null){
    if(!Number.isFinite(remainingMs)||!Number.isFinite(snapshot.savedAtWallMs))throw Error('Session checkpoint timer is invalid.');
    const wallNow=options.currentWallMs??Date.now();
    // Elapsed wall clock counts against the remaining deadline; backward clock shifts grant 0 extra time.
    const elapsed=Math.max(0,wallNow-snapshot.savedAtWallMs);
    remainingMs=Math.max(0,remainingMs-elapsed);
  }
  const keySet=new Set(snapshot.queue.map(q=>q.queueKey));
  const reopened=Array.isArray(snapshot.reopened)?snapshot.reopened.filter(k=>typeof k==='string'&&keySet.has(k)):[];
  return buildSessionController({
    queue:snapshot.queue,
    supportedTypes:snapshot.supportedTypes,
    moduleName:snapshot.moduleName,
    token:options.token,
    checkMode:snapshot.checkMode,
    showCorrectAnswer:snapshot.showCorrectAnswer,
    encounterMode:snapshot.encounterMode,
    repeatIncorrect:snapshot.repeatIncorrect,
    timerSeconds:snapshot.timerSeconds,
    now:options.now,
  },{
    remainingMs,
    index:snapshot.index,
    revision:snapshot.revision,
    phase:snapshot.phase,
    answers:plain(snapshot.answers)?snapshot.answers as Record<string,LearnerAnswer>:{},
    results:plain(snapshot.results)?snapshot.results as Record<string,EvaluationResult>:{},
    reopened,
    firstResults:plain(snapshot.firstResults)?snapshot.firstResults as Record<string,EvaluationResult>:{},
    firstAnswers:plain(snapshot.firstAnswers)?snapshot.firstAnswers as Record<string,LearnerAnswer>:{},
    pass:snapshot.pass,
    passQueue:snapshot.passQueue,
    passPosition:snapshot.passPosition,
    currentAccepted:Boolean(snapshot.currentAccepted),
    paused:Boolean(snapshot.paused),
    defeatPending:Boolean(snapshot.defeatPending),
    attemptCount:snapshot.attemptCount,
  });
}
