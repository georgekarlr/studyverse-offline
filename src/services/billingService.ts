import {supabase} from './supabase';
const BASE = (import.meta.env.VITE_STUDYVERSE_API_URL || 'https://studyapi.ceintelly.com').replace(/\/$/,'');
export type Profile = {id:string; handle:string; display_name:string; account_status:string};
export type Membership = {active:boolean; subscription:{expires_at:string|null}|null; effective_expires_at:string|null; active_and_scheduled_periods?:number; pending_payments?:number};
export type Plan = {plan_code:string; name:string; price_centavos:number; currency:string; duration_months:number};
export type Payment = {id:string; purpose:string; plan_code?:string|null; amount_centavos:number; currency:string; status:string; created_at:string; paid_at:string|null; starts_at?:string|null; ends_at?:string|null};
export type SubscriptionPeriod = {id:string; plan_code:string; status:'active'|'scheduled'|'refunded'|'expired'; starts_at:string; ends_at:string; payment_id:string; amount_centavos:number; currency:string; paid_at:string};
export type Intent = {payment_id:string; amount_centavos:number; currency:string; label:string; qr_image_data_url:string; test_url:string|null; expires_in_seconds:number; paymongo_mode:'test'|'live'};
export class NetworkError extends Error { constructor(){super('StudyVerse cannot be reached.');this.name='NetworkError';} }
export class ApiError extends Error { constructor(public status:number,message:string){super(message);} }
async function request<T>(path:string,token?:string,body?:unknown,method='GET'):Promise<T>{
  const headers = new Headers();
  if(token) headers.set('Authorization','Bearer '+token);
  if(body!==undefined)headers.set('Content-Type','application/json');
  let response:Response;
  try{response=await fetch(BASE+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(15000)});}
  catch{throw new NetworkError();}
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new ApiError(response.status,data?.error?.message||'StudyVerse API request failed ('+response.status+').');
  if(!data)throw new Error('Invalid response from StudyVerse.');
  return data as T;
}
export async function liveToken(owner:string):Promise<string>{
  if(!supabase || !navigator.onLine)throw new Error('Connect to StudyVerse first.');
  const {data,error}=await supabase.auth.getSession();
  if(error || !data.session || data.session.user.id!==owner)throw new ApiError(401,'Please sign in again.');
  return data.session.access_token;
}
export const profile=(token:string)=>request<{profile:Profile}>('/v1/me',token);
export const billing=(token:string)=>request<Membership>('/v1/billing/status',token);
export const plans=()=>request<{items:Plan[]}>('/v1/billing/plans');
export const payments=(token:string)=>request<{items:Payment[]}>('/v1/billing/payments',token);
export const periods=(token:string)=>request<{items:SubscriptionPeriod[]}>('/v1/billing/subscription-periods',token);
export const createIntent=(token:string,plan_code:string)=>request<Intent>('/v1/billing/qrph-intents',token,{purpose:'subscription',plan_code},'POST');
export const paymentStatus=(token:string,id:string)=>request<{payment:Payment}>('/v1/billing/payments/'+encodeURIComponent(id),token);
export const reconcile=(token:string,id:string)=>request<{payment_id:string;status:string}>('/v1/billing/payments/'+encodeURIComponent(id)+'/reconcile',token,undefined,'POST');
export const expiry=(m:Membership)=>m.effective_expires_at||m.subscription?.expires_at||null;
