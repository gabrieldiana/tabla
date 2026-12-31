import { createClient } from '@supabase/supabase-js';
/** Own-infrastructure only. These server keys must never be VITE_ variables. */
export async function queueCampaignBatch(offset:number) {
 const url=process.env['SUPABASE_URL'],key=process.env['SUPABASE_SERVICE_ROLE_KEY'];
 if(!url||!key) return {queued:0,configured:false};
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await db.rpc('queue_crm_batch',{_offset:offset,_limit:10});
 if(error)throw new Error('CRM campaign queue failed');
 return {queued:Number(data??0),configured:true};
}
