import { createWorkflow } from '@lovable.dev/workflows-sdk';
import { queueCampaignBatch } from './queue.server';
export const crmRetention=createWorkflow({id:'crm-retention',version:'v1',description:'Prepares consent-aware retention and event invitations. Delivery stays blocked until messaging providers are connected.'}).handler(async ctx=>{
 const batches=await ctx.step('prepare-batches',()=>[0,10,20,30,40,50,60,70,80,90],{meta:{title:'Prepare restaurant batches',description:'Checks up to 100 restaurants in small batches. No guest messages are sent.'}});
 for(const offset of batches) await ctx.step(`queue-${offset}`,()=>queueCampaignBatch(offset),{retry:{maxAttempts:2,backoff:'exponential',baseMs:1000},meta:{title:'Prepare retention messages',description:`Prepares messages due today using each restaurant's local date.
- Birthday and anniversary offers require consent and match the configured 7–14-day lead.
- Win-back offers match 60 or 90 days with no upcoming booking.
- Event invitations match the selected interests and live segments.
- Duplicate messages are skipped; delivery remains blocked.
- Does nothing until your own infrastructure keys are configured.`,group:{id:'restaurant-batches',label:'Restaurant batches'}}});
 return {prepared:true};
});
