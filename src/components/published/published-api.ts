import { liveToken } from '../../services/billingService';

const base=(import.meta.env.VITE_STUDYVERSE_API_URL || 'https://studyapi.ceintelly.com').replace(/\/$/,'');
const sessions='/v1/offline/study-sessions';
export type StudyItem={id:string;study_set_id:string;item_type:string;content:Record<string,unknown>};
type Session={session:{id:string;status:string};study_set_ids:string[];total_items:number};
type Page={session_id:string;items:StudyItem[];total_items:number;offset:number};
export type Receipt={response_id:string;evaluation_status:string;score:number|null;feedback?:{explanation?:{general?:string}}};
export const validId=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);

export function publishedApi(owner:string,signal:AbortSignal){
  async function request<T>(path:string,body?:unknown):Promise<T>{
    signal.throwIfAborted();
    const token=await liveToken(owner);
    const response=await fetch(base+path,{
      method:body===undefined?'GET':'POST',redirect:'error',cache:'no-store',
      headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},
      body:body===undefined?undefined:JSON.stringify(body),
      signal:AbortSignal.any([signal,AbortSignal.timeout(25000)])
    });
    if(response.status===401)throw Error('Sign in again with the account you use in StudyVerse.');
    if(response.status===403)throw Error('Check your membership or purchase and use the same account as in Marketplace.');
    if(response.status===404)throw Error('This Study Set or resource is unavailable.');
    if(response.status===409)throw Error('This session or publication changed. Reopen the set to continue.');
    if(response.status===429)throw Error('Please wait a moment before trying again.');
    if(!response.ok)throw Error('StudyVerse could not complete this request. Please try again.');
    const data=await response.json();
    await liveToken(owner);
    signal.throwIfAborted();
    return data;
  }
  return {
    async title(id:string){
      if(!validId(id))throw Error('Invalid Study Set link.');
      const {study_set:set,entitled}=await request<{study_set:{id:string;title:string;state:string};entitled:boolean}>('/v1/study-sets/'+id);
      if(set.id!==id||set.state!=='published'||typeof set.title!=='string')throw Error('This Study Set is unavailable.');
      if(!entitled)throw Error('This set requires access. Check your purchase in Marketplace.');
      return set.title;
    },
    async start(id:string,sessionId:string){
      const data=await request<Session>(sessions,{study_set_ids:[id],client_session_id:sessionId,feedback_mode:'immediate'});
      if(data.session.id!==sessionId||data.session.status!=='active'||data.study_set_ids.length!==1||
         data.study_set_ids[0]!==id||!Number.isSafeInteger(data.total_items)||data.total_items<1)
        throw Error('Unable to verify this Study Set. Reopen it from Marketplace.');
      return data.total_items;
    },
    async page(id:string,sessionId:string,offset:number,total:number){
      const page=await request<Page>(sessions+'/'+sessionId+'/items?limit=20&offset='+offset);
      if(page.session_id!==sessionId||page.total_items!==total||page.offset!==offset||
         page.items.length!==Math.min(20,total-offset)||page.items.some(i=>!validId(i.id)||i.study_set_id!==id||
         !i.content||typeof i.content!=='object'||typeof i.item_type!=='string'))
        throw Error('The Study Set changed. Please open it again.');
      return page.items;
    },
    async submit(session:string,item:string,answer:unknown,attempt:string){
      const data=await request<Receipt>(sessions+'/'+session+'/responses',{
        item_id:item,response:answer,client_attempt_id:attempt,request_feedback:true
      });
      if(!validId(data.response_id)||typeof data.evaluation_status!=='string')throw Error('Could not verify the saved answer.');
      return data;
    },
    async finish(session:string){
      const data=await request<{session:{id:string;status:string}}>(sessions+'/'+session+'/complete',{});
      if(data.session.id!==session||data.session.status!=='completed')throw Error('Could not verify completion.');
    },
    asset:(id:string,kind:'preview'|'download')=>request<{preview_url?:string;download_url?:string}>('/v1/study-assets/'+id+'/'+kind)
  };
}
export type PublishedApi=ReturnType<typeof publishedApi>;
