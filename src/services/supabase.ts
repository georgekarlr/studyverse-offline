import {createClient} from '@supabase/supabase-js';
import {encryptedStorage} from '../security/encryptedStorage';
export const SESSION_KEY = 'studyverse_offline_auth_session';
const url = import.meta.env.VITE_SUPABASE_URL || 'https://ngvboubqljpmcuubsvwo.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
export const supabase = key ? createClient(url,key,{
  auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:true,flowType:'pkce',storageKey:SESSION_KEY,storage:encryptedStorage}
}) : null;
