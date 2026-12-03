// Repository-scoped GitHub App broker. Reads and explicit push; no persistent connection.
import {PushFailure,pushInput,pushDigest,preparePush,executePush} from '../../server/githubPush';
type StudyApiBinding={fetch:(request:Request)=>Promise<Response>};
type Env={STUDYVERSE_API?:StudyApiBinding;GITHUB_IMPORT_CLIENT_ID?:string;GITHUB_IMPORT_CLIENT_SECRET?:string;GITHUB_IMPORT_TICKET_KEY?:string;GITHUB_IMPORT_ORIGIN?:string};
type Ctx={request:Request;env:Env};
type Config={id:string;secret:string;key:CryptoKey;origin:string};
type Purpose='import'|'push';
type Grant={kind:'grant';repo:string;owner:string;purpose:Purpose;token:string;expires:number};
type PushPlan={kind:'push-plan';owner:string;repo:string;head:string;digest:string;grantDigest:string;expires:number};
type State={kind:'state';repo:string;owner:string;purpose:Purpose;challenge:string;expires:number};
type ExchangePermit={kind:'exchange-permit';repo:string;owner:string;purpose:Purpose;challenge:string;codeDigest:string;authDigest:string;expires:number};
type PendingGrant={kind:'pending-grant';repo:string;owner:string;purpose:Purpose;token:string;authDigest:string;expires:number;grantExpires:number};
type Sealed=Grant|State|PushPlan|ExchangePermit|PendingGrant;
const API='https://api.github.com';
const STUDY_API='https://studyapi.ceintelly.com';
const DEFAULT_ORIGIN='https://offline-studyverse.ceintelly.com';
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
class Failure extends Error{constructor(public status:number,message:string,public code='github_request_failed'){super(message);}}
const repoPattern=/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
function repository(v:unknown){if(typeof v!=='string'||v.length>220||!repoPattern.test(v)||v.split('/').some(s=>s==='.'||s==='..'))throw new Failure(400,'Invalid repository.');return v.toLowerCase();}
async function config(env:Env):Promise<Config>{
  if(!env.GITHUB_IMPORT_CLIENT_ID||!env.GITHUB_IMPORT_CLIENT_SECRET||!env.GITHUB_IMPORT_TICKET_KEY)throw new Failure(503,'GitHub authorization is not configured.');
  let bytes:ReturnType<typeof unb64>;try{bytes=unb64(env.GITHUB_IMPORT_TICKET_KEY);}catch{throw new Failure(503,'GitHub authorization ticket key is invalid.','ticket_key_invalid');}if(bytes.length!==32)throw new Failure(503,'GitHub authorization ticket key is invalid.','ticket_key_invalid');
  const origin=env.GITHUB_IMPORT_ORIGIN||DEFAULT_ORIGIN;if(new URL(origin).origin!==origin||!origin.startsWith('https://'))throw new Failure(503,'GitHub authorization is not configured.');
  return {id:env.GITHUB_IMPORT_CLIENT_ID,secret:env.GITHUB_IMPORT_CLIENT_SECRET,key:await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt']),origin};
}
async function seal(c:Config,value:Sealed){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(c.origin+'|github-import-v1')},c.key,enc.encode(JSON.stringify(value))));
  return b64(iv)+'.'+b64(encrypted);
}
async function open<T extends Sealed>(c:Config,value:unknown,kind:T['kind']):Promise<T>{
  try{
    if(typeof value!=='string'||value.length>8192)throw Error();
    const [i,b,...rest]=value.split('.');if(rest.length||!i||!b)throw Error();
    const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(i),additionalData:enc.encode(c.origin+'|github-import-v1')},c.key,unb64(b));
    const result=JSON.parse(dec.decode(decoded)) as T;
    if(result.kind!==kind||!Number.isFinite(result.expires)||result.expires<=Date.now())throw Error();
    return result;
  }catch{throw new Failure(401,'Temporary repository permission expired. Authorize again.');}
}
async function getJson(url:string,init:RequestInit={}){
  // Workers fetch uses a plain request; a bounded wait avoids unsupported
  // fetch cache/signal combinations in edge runtimes. Never follow redirects
  // with credentials and never retry a one-time OAuth code.
  const res=await bounded(()=>fetch(url,{...init,redirect:'manual'}),12000);
  const data=await bounded(()=>res.json().catch(()=>null),12000);
  return {res,data};
}
const digestText=async(value:string)=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))));
function bearer(request:Request){
  const auth=request.headers.get('Authorization');
  if(!auth||!/^Bearer [^\s]+$/.test(auth))throw new Failure(401,'Sign in to StudyVerse first.','missing_session');
  return auth;
}
async function oauthCodeFields(body:any){
  if(typeof body.code!=='string'||!body.code||body.code.length>256||typeof body.verifier!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(body.verifier))throw new Failure(400,'Invalid GitHub callback. Request access again.','callback_invalid');
  return {codeDigest:await digestText(body.code),challenge:await digestText(body.verifier)};
}
type StudyPath='/v1/me'|'/v1/billing/status';
type StudyTransport='binding'|'https';
type StudyAttempt={res:Response;data:any};
function transportReason(error:unknown){
  // Never return or log exception messages that may include URLs or credentials.
  const name=error instanceof Error?error.name:'unknown';
  const message=error instanceof Error?error.message:'';
  if(name==='AbortError'||name==='TimeoutError'||/timeout|timed out/i.test(message))return 'timeout';
  if(/loop limit|recursive|recursion/i.test(message))return 'routing-loop';
  if(/not a function|not defined|unsupported/i.test(message))return 'runtime-incompatible';
  if(/dns|resolve|host not found/i.test(message))return 'dns';
  if(/network|fetch|connection|disconnected|socket/i.test(message))return 'connection';
  return name==='TypeError'?'transport-type-error':'transport-error';
}
async function bounded<T>(work:()=>Promise<T>,ms:number):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([Promise.resolve().then(work),new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Request timeout')),ms);})]);}
  finally{if(timer!==undefined)clearTimeout(timer);}
}
async function studyAttempt(env:Env,path:StudyPath,authorization:string,transport:StudyTransport):Promise<StudyAttempt>{
  const headers=new Headers({Authorization:authorization,Accept:'application/json','Cache-Control':'no-cache'});
  return bounded(async()=>{
    // Use a plain Request for service bindings, with no attached browser/abort signal.
    const url=STUDY_API+path;
    const res=transport==='binding'
      ?await env.STUDYVERSE_API!.fetch(new Request(url,{method:'GET',headers,redirect:'manual'}))
      :await fetch(url,{method:'GET',headers,redirect:'manual'});
    const data=await res.json().catch(()=>null);
    return {res,data};
  },16000);
}
async function studyJson(env:Env,path:StudyPath,authorization:string,requestId:string){
  const transports:StudyTransport[]=env.STUDYVERSE_API?['binding','https']:['https'];
  const failures:string[]=[];
  for(const transport of transports){
    try{
      const attempt=await studyAttempt(env,path,authorization,transport);
      const {res,data}=attempt;
      // A denial is authoritative; never try another path to override it.
      if(res.status===401||res.status===403||res.status===404)return attempt;
      if(res.ok&&data!==null)return attempt;
      if(res.status>=400&&res.status<500&&res.status!==429)return attempt;
      failures.push(transport+':'+(res.ok?'invalid-json':'http-'+res.status));
    }catch(e){failures.push(transport+':'+transportReason(e));}
  }
  console.error('github-authorization-upstream',requestId,path,failures.join(','));
  throw new Failure(503,'StudyVerse '+(path==='/v1/me'?'account':'membership')+' verification unavailable ('+failures.join('; ')+'). Try again.','studyverse_unreachable');
}
async function member(request:Request,env:Env,requestId:string){
  const authorization=request.headers.get('Authorization');
  if(!authorization||!/^Bearer [^\s]+$/.test(authorization))throw new Failure(401,'Sign in to StudyVerse first.');
  const [p,m]=await Promise.all([studyJson(env,'/v1/me',authorization,requestId),studyJson(env,'/v1/billing/status',authorization,requestId)]);
  const expiry=m.data?.effective_expires_at||m.data?.subscription?.expires_at;
  if(!p.res.ok||!m.res.ok||typeof p.data?.profile?.id!=='string'||p.data.profile.account_status!=='active'||m.data?.active!==true||!Number.isFinite(Date.parse(expiry))||Date.parse(expiry)<=Date.now())throw new Failure(403,'Online StudyVerse membership verification required.');
  return p.data.profile.id as string;
}
const ghHeaders=(token:string)=>({Authorization:'Bearer '+token,'User-Agent':'StudyVerse-Offline',Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'});
function readPath(repo:string,path:unknown){
  if(typeof path!=='string'||path.length>500)throw new Failure(400,'Invalid repository request.');
  const prefix='/repos/'+repo;
  if(path.slice(0,prefix.length).toLowerCase()!==prefix)throw new Failure(403,'Permission is limited to the selected repository.');
  const suffix=path.slice(prefix.length);
  if(suffix!==''&&suffix!=='/branches?per_page=100'&&!/^\/commits\/[A-Za-z0-9._%~-]+$/.test(suffix)&&!/^\/git\/trees\/[a-f0-9]{40}(\?recursive=1)?$/i.test(suffix)&&!/^\/git\/blobs\/[a-f0-9]{40}$/i.test(suffix))throw new Failure(403,'Only repository metadata and source reads are permitted.');
  if(suffix.startsWith('/commits/')){const branch=decodeURIComponent(suffix.slice(9));if(branch.length>200||branch.split('/').some(p=>!p||p==='.'||p==='..')||/[\x00-\x20\\?#]/.test(branch))throw new Failure(400,'Invalid branch.');}
  return prefix+suffix;
}
async function revoke(c:Config,token:string){
  const response=await bounded(()=>fetch(API+'/applications/'+encodeURIComponent(c.id)+'/token',{method:'DELETE',headers:{Authorization:'Basic '+btoa(c.id+':'+c.secret),'User-Agent':'StudyVerse-Offline',Accept:'application/vnd.github+json','Content-Type':'application/json','X-GitHub-Api-Version':'2022-11-28'},body:JSON.stringify({access_token:token}),redirect:'manual'}),8000);
  return response.ok||response.status===404;
}
export async function onRequestGet({request,env}:Ctx){
  if(new URL(request.url).origin!==(env.GITHUB_IMPORT_ORIGIN||DEFAULT_ORIGIN))return json({error:'Invalid request origin.'},403);
  try{await config(env);return json({status:'ready',service:'github-authorization',accountService:env.STUDYVERSE_API?'bound':'https'});}catch{return json({status:'unavailable',service:'github-authorization'},503);}
}
export async function onRequestPost({request,env}:Ctx){
  const requestId=crypto.randomUUID();
  let operation='request';
  try{
    const c=await config(env);
    if(new URL(request.url).origin!==c.origin||request.headers.get('Origin')!==c.origin)throw new Failure(403,'Invalid request origin.');
    if(!request.headers.get('Content-Type')?.startsWith('application/json'))throw new Failure(400,'Invalid request.');
    const raw=await request.text();if(raw.length>52*1024*1024)throw new Failure(413,'Request too large.');
    let body:any;try{body=JSON.parse(raw);}catch{throw new Failure(400,'Invalid request JSON.','invalid_json');}
    if(!body||typeof body!=='object')throw new Failure(400,'Invalid request.','invalid_json');
    if(['start','authorize-exchange','exchange','verify-repository','release-pending','read','release','prepare-push','push'].includes(body.op))operation=body.op;
    if(!['prepare-push','push'].includes(body.op)&&raw.length>16000)throw new Failure(413,'Request too large.');
    if(body.op==='start'){
      const owner=await member(request,env,requestId),repo=repository(body.repo),challenge=body.challenge;
      const purpose:Purpose=body.purpose==='push'?'push':'import';
      if(typeof challenge!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(challenge))throw new Failure(400,'Invalid authorization challenge.');
      const state=await seal(c,{kind:'state',owner,repo,purpose,challenge,expires:Date.now()+5*60*1000});
      const url=new URL('https://github.com/login/oauth/authorize');url.search=new URLSearchParams({client_id:c.id,redirect_uri:c.origin+'/auth/github/callback',state,code_challenge:challenge,code_challenge_method:'S256'}).toString();
      return json({url:url.toString(),state});
    }
    if(body.op==='authorize-exchange'){
      const state=await open<State>(c,body.state,'state');
      const fields=await oauthCodeFields(body);
      if(state.repo!==repository(body.repo)||state.purpose!==(body.purpose==='push'?'push':'import')||fields.challenge!==state.challenge)throw new Failure(403,'GitHub callback did not match this authorization.','callback_mismatch');
      const owner=await member(request,env,requestId);
      if(state.owner!==owner)throw new Failure(403,'StudyVerse account changed. Request access again.','account_changed');
      const authDigest=await digestText(bearer(request));
      const permit=await seal(c,{kind:'exchange-permit',owner,repo:state.repo,purpose:state.purpose,challenge:fields.challenge,codeDigest:fields.codeDigest,authDigest,expires:Math.min(state.expires,Date.now()+60000)});
      return json({permit});
    }
    if(body.op==='exchange'){
      const permit=await open<ExchangePermit>(c,body.permit,'exchange-permit');
      const fields=await oauthCodeFields(body);
      if(permit.repo!==repository(body.repo)||permit.purpose!==(body.purpose==='push'?'push':'import')||permit.challenge!==fields.challenge||permit.codeDigest!==fields.codeDigest||permit.authDigest!==await digestText(bearer(request)))throw new Failure(403,'GitHub exchange did not match the verified session.','exchange_mismatch');
      let remote:Awaited<ReturnType<typeof getJson>>;
      try{
        remote=await getJson('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded','User-Agent':'StudyVerse-Offline'},body:new URLSearchParams({client_id:c.id,client_secret:c.secret,code:body.code,redirect_uri:c.origin+'/auth/github/callback',code_verifier:body.verifier}).toString()});
      }catch(e){throw new Failure(502,'GitHub token exchange could not be reached ('+transportReason(e)+'). Request access again.','github_exchange_transport');}
      const {res,data}=remote;
      if(res.status>=500||res.status===429||!data)throw new Failure(502,'GitHub token exchange returned HTTP '+res.status+(data?'': ' without JSON')+'. Request access again.','github_exchange_upstream');
      if(!res.ok||typeof data?.access_token!=='string'||!data.access_token.startsWith('ghu_')||data.scope){
        const known=['bad_verification_code','incorrect_client_credentials','redirect_uri_mismatch','access_denied','unverified_user_email','incorrect_code_verifier'];
        const reason=known.includes(data?.error)?data.error:'authorization_not_granted';
        throw new Failure(403,'GitHub token exchange was rejected ('+reason+'). Check the App settings and request access again.','github_exchange_rejected');
      }
      const token=data.access_token as string;
      const grantExpires=Date.now()+Math.min(600,typeof data.expires_in==='number'&&Number.isFinite(data.expires_in)?data.expires_in:600)*1000;
      if(grantExpires<=Date.now()){await revoke(c,token).catch(()=>false);throw new Failure(403,'GitHub returned an expired token. Request access again.','github_token_expired');}
      const pending=await seal(c,{kind:'pending-grant',repo:permit.repo,owner:permit.owner,purpose:permit.purpose,token,authDigest:permit.authDigest,expires:Math.min(grantExpires,Date.now()+60000),grantExpires});
      return json({pending});
    }
    if(body.op==='verify-repository'||body.op==='release-pending'){
      const pending=await open<PendingGrant>(c,body.pending,'pending-grant');
      if(pending.authDigest!==await digestText(bearer(request)))throw new Failure(403,'StudyVerse session changed. Request access again.','account_changed');
      if(body.op==='release-pending')return json({released:await revoke(c,pending.token).catch(()=>false)});
      try{
        let remote:Awaited<ReturnType<typeof getJson>>;
        try{remote=await getJson(API+'/repos/'+pending.repo,{headers:ghHeaders(pending.token)});}
        catch(e){throw new Failure(502,'GitHub repository verification could not be reached ('+transportReason(e)+'). Request access again.','github_repository_transport');}
        if(remote.res.status>=500||remote.res.status===429||!remote.data&&remote.res.ok)throw new Failure(502,'GitHub repository verification returned HTTP '+remote.res.status+'. Request access again.','github_repository_upstream');
        if(!remote.res.ok||(pending.purpose==='import'&&remote.data?.private!==true)||remote.data?.full_name?.toLowerCase()!==pending.repo)throw new Failure(403,'GitHub App has no access to the selected repository. Install or grant repository access to the App in GitHub, then retry.','github_repository_denied');
        if(pending.purpose==='push'&&remote.data?.permissions?.push!==true)throw new Failure(403,'GitHub write permission is required for the selected repository.','github_push_denied');
        return json({ticket:await seal(c,{kind:'grant',repo:pending.repo,owner:pending.owner,purpose:pending.purpose,token:pending.token,expires:pending.grantExpires}),expires:pending.grantExpires});
      }catch(e){await revoke(c,pending.token).catch(()=>false);throw e;}
    }
    if(body.op==='prepare-push'||body.op==='push'){
      const grant=await open<Grant>(c,body.ticket,'grant');
      const owner=await member(request,env,requestId);
      if(grant.owner!==owner||grant.purpose!=='push')throw new Failure(403,'Request write authorization for this repository.');
      const input=pushInput(body);
      const git=async(suffix:string,method='GET',payload?:unknown)=>{
        const remote=await getJson(API+'/repos/'+grant.repo+suffix,{method,headers:{...ghHeaders(grant.token),'Content-Type':'application/json'},...(payload===undefined?{}:{body:JSON.stringify(payload)})});
        if(!remote.res.ok)throw new Failure(remote.res.status,method==='PATCH'?'GitHub rejected the branch update. Check branch protection, permissions and current head.':'GitHub rejected the repository operation. Check permissions, branch and rate limits.');
        return remote.data;
      };
      const digest=await pushDigest(input);
      const grantDigest=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(body.ticket))));
      if(body.op==='prepare-push'){
        const result=await preparePush(git,input);
        const plan=await seal(c,{kind:'push-plan',owner,repo:grant.repo,head:result.head,digest,grantDigest,expires:Math.min(grant.expires,Date.now()+120000)});
        return json({plan,additions:result.additions,overwrites:result.overwrites,repo:grant.repo,branch:input.branch,folder:input.folder});
      }
      const plan=await open<PushPlan>(c,body.plan,'push-plan');
      if(plan.owner!==owner||plan.repo!==grant.repo||plan.digest!==digest||plan.grantDigest!==grantDigest)throw new Failure(409,'The confirmed snapshot or destination changed. Review again.');
      const result=await executePush(git,input,plan.head);
      return json(result);
    }
    if(body.op==='read'||body.op==='release'){
      const grant=await open<Grant>(c,body.ticket,'grant');
      if(body.op==='release')return json({released:await revoke(c,grant.token).catch(()=>false)});
      const path=readPath(grant.repo,body.path);
      const remote=await getJson(API+path,{headers:ghHeaders(grant.token)});
      if(!remote.res.ok)throw new Failure(remote.res.status,'GitHub repository read failed. Check repository permission and rate limits.');
      return json(remote.data);
    }
    throw new Failure(400,'Unsupported operation.');
  }catch(e){
    if(e instanceof Failure||e instanceof PushFailure){const code=e instanceof Failure?e.code:'push_request_failed';if(e.status>=500)console.error('github-authorization',requestId,operation,code,e.status);return json({error:e.message,code,requestId},e.status);}
    // Log only the operation and error class, not credentials, state, or source files.
    console.error('github-authorization',requestId,operation,e instanceof Error?e.name:'unknown');
    return json({error:'GitHub authorization service could not complete '+operation+'. Try again; if pushing, check the destination before retrying.',code:'github_service_error',requestId},502);
  }
}
