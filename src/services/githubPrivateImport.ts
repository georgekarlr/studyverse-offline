import {liveToken} from './billingService';
export type PrivateGithubAccess={ticket:string;expires:number};
const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export class PrivateGithubError extends Error{constructor(public status:number,message:string){super(message);}}
async function request<T>(body:unknown,signal?:AbortSignal,token?:string):Promise<T>{
  const op=typeof body==='object'&&body!==null&&'op' in body?String(body.op):'request';
  const response=await fetch('/api/github-import',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),cache:'no-store',signal,credentials:'same-origin'});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result){const ray=response.headers.get('cf-ray');const ref=typeof result?.requestId==='string'?result.requestId:ray;const detail=typeof result?.error==='string'?result.error:'GitHub '+op+' stage returned HTTP '+response.status+' without a valid JSON response.';throw new PrivateGithubError(response.status,detail+(ref?' (Reference: '+ref+')':''));}
  return result as T;
}
export function readPrivateGithub<T>(access:PrivateGithubAccess,path:string,signal:AbortSignal){
  if(Date.now()>=access.expires)throw new PrivateGithubError(401,'Temporary permission expired. Request access again.');
  return request<T>({op:'read',ticket:access.ticket,path},signal);
}
export async function releasePrivateGithub(access:PrivateGithubAccess){
  // Local permission is discarded immediately; remote revocation is best effort.
  try{await fetch('/api/github-import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'release',ticket:access.ticket}),cache:'no-store',keepalive:true,credentials:'same-origin'});}catch{}
}
type OAuthMessage={type?:string;state?:string;code?:string|null;error?:string|null};
const channelName=(state:string)=>'studyverse-github-auth:'+state;
function showPopupStatus(popup:Window,message:string){
  // Only write to the initial same-origin blank page, never to GitHub.
  try{if(popup.location.href==='about:blank'){popup.document.title='GitHub authorization';popup.document.body.textContent=message;popup.document.body.style.cssText='font:16px system-ui;line-height:1.6;padding:2rem;color:#222';}}catch{}
}
export async function requestPrivateGithubAccess(owner:string,repo:string,signal:AbortSignal,purpose:'import'|'push'='import'):Promise<PrivateGithubAccess>{
  const popup=window.open('about:blank','studyverse_github_'+crypto.randomUUID(),'width=640,height=720');
  if(!popup)throw new Error('Allow the GitHub authorization pop-up and try again.');
  showPopupStatus(popup,'Preparing secure GitHub authorization. Keep this window open.');
  let channel:BroadcastChannel|undefined,state:string|undefined,navigated=false,completed=false;
  const notify=(ok:boolean)=>{
    if(!state)return;
    const message={type:'STUDYVERSE_GITHUB_RESULT',state,ok};
    try{channel?.postMessage(message);}catch{}
    try{popup.postMessage(message,location.origin);}catch{}
  };
  try{
    const verifier=b64(crypto.getRandomValues(new Uint8Array(32)));
    const challenge=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    if(signal.aborted)throw new Error('Authorization cancelled.');
    const token=await liveToken(owner);
    const start=await request<{url:string;state:string}>({op:'start',repo,challenge,purpose},signal,token);
    const url=new URL(start.url);
    if(url.origin!=='https://github.com'||url.pathname!=='/login/oauth/authorize'||url.searchParams.get('state')!==start.state||typeof start.state!=='string'||!start.state)throw new Error('Unexpected GitHub authorization destination.');
    state=start.state;
    if(typeof BroadcastChannel!=='undefined'){try{channel=new BroadcastChannel(channelName(state));}catch{}}
    const code=await new Promise<string>((resolve,reject)=>{
      let settled=false;
      const finish=(error?:Error,value?:string)=>{if(settled)return;settled=true;clearTimeout(timeout);signal.removeEventListener('abort',abort);window.removeEventListener('message',message);channel?.removeEventListener('message',broadcast);if(error)reject(error);else resolve(value!);};
      const abort=()=>finish(new Error('Authorization cancelled.'));
      const accept=(data:OAuthMessage|null|undefined)=>{
        if(data?.type!=='STUDYVERSE_GITHUB_IMPORT'||data.state!==state)return;
        if(data.error||typeof data.code!=='string'||!data.code){finish(new Error(data.error==='access_denied'?'GitHub authorization was declined. Request access again when ready.':'GitHub did not return an authorization code. Check the GitHub App callback and try again.'));return;}
        finish(undefined,data.code);
      };
      const message=(e:MessageEvent)=>{if(e.origin===location.origin&&e.source===popup)accept(e.data);};
      const broadcast=(e:MessageEvent)=>accept(e.data);
      const timeout=window.setTimeout(()=>finish(new Error('GitHub authorization timed out. Close the authorization window and try again.')),5*60*1000);
      signal.addEventListener('abort',abort,{once:true});window.addEventListener('message',message);channel?.addEventListener('message',broadcast);
      if(signal.aborted){abort();return;}
      // Check only before navigation. Cross-origin isolation can make a live popup report closed.
      if(popup.closed){finish(new Error('The authorization window was closed before GitHub opened. Please retry.'));return;}
      try{popup.location.replace(url.toString());navigated=true;}catch{finish(new Error('Could not open GitHub authorization. Please retry in your browser.'));}
    });
    if(signal.aborted)throw new Error('Authorization cancelled.');
    const currentToken=await liveToken(owner);
    const {permit}=await request<{permit:string}>({op:'authorize-exchange',repo,state:start.state,code,verifier,purpose},signal,currentToken);
    if(typeof permit!=='string'||!permit)throw new Error('Missing verified exchange permit.');
    if(signal.aborted)throw new Error('Authorization cancelled.');
    // A one-time code is never retried automatically. Membership is verified
    // in the preceding request, with the permit tied to this exact session.
    const {pending}=await request<{pending:string}>({op:'exchange',repo,permit,code,verifier,purpose},undefined,currentToken);
    if(typeof pending!=='string'||!pending)throw new Error('Missing temporary GitHub permission.');
    let access:PrivateGithubAccess;
    try{
      if(signal.aborted)throw new Error('Authorization cancelled.');
      access=await request<PrivateGithubAccess>({op:'verify-repository',pending},undefined,currentToken);
    }catch(e){
      void request({op:'release-pending',pending},undefined,currentToken).catch(()=>undefined);
      throw e;
    }
    if(typeof access.ticket!=='string'||!Number.isFinite(access.expires)||access.expires<=Date.now())throw new Error('Invalid temporary permission.');
    if(signal.aborted){void releasePrivateGithub(access);throw new Error('Authorization cancelled.');}
    completed=true;notify(true);
    try{popup.close();}catch{}
    return access;
  }catch(e){
    if(!signal.aborted){const detail=e instanceof Error?e.message:'GitHub authorization failed.';
      if(!navigated)showPopupStatus(popup,'GitHub authorization could not start: '+detail+' Return to StudyVerse to retry.');
      notify(false);
    }else{notify(false);try{popup.close();}catch{}}
    throw e;
  }finally{
    // Do not close the window on failure; a callback without its opener can still display the result.
    if(!completed&&!navigated&&signal.aborted){try{popup.close();}catch{}}
    channel?.close();
  }
}

export type GithubPushInput={branch:string;folder:string;message:string;files:Array<{path:string;content:string}>;assets?:Array<{path:string;contentBase64:string}>};
export type GithubPushReview={plan:string;additions:string[];overwrites:string[];repo:string;branch:string;folder:string};
export type GithubPushResult={commit:string;unchanged:boolean};
export async function reviewGithubPush(owner:string,access:PrivateGithubAccess,input:GithubPushInput,signal:AbortSignal){
  const token=await liveToken(owner);
  if(signal.aborted)throw new Error('Push review cancelled.');
  return request<GithubPushReview>({op:'prepare-push',ticket:access.ticket,...input},signal,token);
}
export async function confirmGithubPush(owner:string,access:PrivateGithubAccess,input:GithubPushInput,plan:string){
  const token=await liveToken(owner);
  return request<GithubPushResult>({op:'push',ticket:access.ticket,plan,...input},undefined,token);
}
