import {commitSessionRecovery,SessionWriteError,type SessionWriteRequest} from './sessionRecoveryCommit';
const scope=globalThis as unknown as {onmessage:((event:MessageEvent)=>void)|null;postMessage:(value:unknown)=>void};
scope.onmessage=event=>{
  const {id,request}=event.data as {id:number;request:SessionWriteRequest};
  void commitSessionRecovery(request).then(
    receipt=>scope.postMessage({id,receipt}),
    error=>scope.postMessage({id,error:{name:error?.name??'Error',message:error?.message??String(error),...(error instanceof SessionWriteError?{code:error.code,actualRevision:error.actualRevision}:{})}})
  );
};
