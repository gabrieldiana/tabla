import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {repo} from '@/lib/data';
import {floorQuery,liveQuery,reservationsQuery,settingsQuery,useWrite} from '@/lib/data/queries';
import {atRiskBookings,swapSuggestions} from '@/lib/domain/visit-time';
import {dateKey,addDays} from '@/lib/domain/time';
import type {Reservation} from '@/lib/domain/types';
import {useI18n} from '@/lib/i18n';
import {GuestLeftButton} from './GuestLeftButton';
export function LiveVisitControls({reservation:r}:{reservation:Reservation}) {
 const {tr}=useI18n(),day=dateKey(new Date(r.start));
 const {data:visits=[]}=useQuery(reservationsQuery(addDays(day,-1),addDays(day,2))),{data:floor}=useQuery(floorQuery()),{data:live=[]}=useQuery(liveQuery()),{data:settings}=useQuery(settingsQuery());
 const [proposed,setProposed]=useState<string|null>(null),[custom,setCustom]=useState('');
 const extend=useWrite((end:string)=>repo().extendVisit(r.id,end),tr('Visit time updated','Այցի ժամանակը թարմացված է','Время визита обновлено'));
 const swap=useWrite(({id,ids}:{id:string;ids:string[]})=>repo().updateReservation(id,{tableIds:ids}),tr('Next booking moved','Հաջորդ ամրագրումը տեղափոխված է','Следующая бронь перенесена'));
 if(r.status!=='seated'||r.eventId)return null;
 const current=r.expectedEnd??r.end, end=proposed??new Date(Math.max(Date.parse(current),Date.now())).toISOString();
 const affected=atRiskBookings(r,new Date(Date.parse(end)+(settings?.booking.clearingMinutes??0)*60000).toISOString(),visits);
 const apply=(minutes:number)=>setProposed(new Date(Math.max(Date.parse(current),Date.now())+minutes*60000).toISOString());
 return <section className="space-y-3 rounded-2xl border p-4"><h3 className="font-semibold">{tr('Live visit time','Այցի իրական ժամանակ','Время текущего визита')}</h3><p className="text-xs text-muted-foreground">{tr('Planned end','Նախատեսված ավարտ','Плановое окончание')}: {new Date(r.end).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})} · {tr('Expected end','Սպասվող ավարտ','Ожидаемое окончание')}: {new Date(current).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</p><div className="flex flex-wrap gap-2">{[15,30,60].map(n=><Button key={n} variant="outline" size="sm" onClick={()=>apply(n)}>+{n} {tr('min','ր','мин')}</Button>)}<GuestLeftButton reservation={r}/></div><Label htmlFor={`custom-end-${r.id}`}>{tr('Custom expected departure','Սպասվող հեռանալու այլ ժամ','Другое ожидаемое время ухода')}</Label><Input id={`custom-end-${r.id}`} type="datetime-local" value={custom} onChange={e=>{setCustom(e.target.value);if(e.target.value)setProposed(new Date(e.target.value).toISOString());}}/>
 {affected.map(next=><div key={next.id} className="space-y-2 rounded-xl bg-destructive-soft p-3"><p className="text-sm font-semibold text-destructive">{tr('Next booking at risk','Հաջորդ ամրագրումը վտանգված է','Следующая бронь под угрозой')}: {new Date(next.start).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})} · {next.eventName??`${next.partySize} ${tr('guests','հյուր','гостей')}`}</p>{!next.eventId&&floor&&swapSuggestions(next,visits,floor.tables,floor.combinations,live,settings?.booking.clearingMinutes??0).slice(0,3).map(ids=><Button key={ids.join()} size="sm" variant="outline" disabled={swap.isPending} onClick={()=>swap.mutate({id:next.id,ids})}>{tr('Move to tables','Տեղափոխել սեղաններ','Перенести на столы')} {ids.map(id=>floor.tables.find(t=>t.id===id)?.label).join(' + ')}</Button>)}<p className="text-xs">{tr('Move the next booking first, or arrange a different solution with the guest.','Նախ տեղափոխեք հաջորդ ամրագրումը կամ հյուրի հետ համաձայնեցրեք այլ լուծում։','Сначала перенесите следующую бронь или согласуйте другое решение с гостем.')}</p></div>)}
 {proposed&&<Button variant="solid" size="sm" disabled={affected.length>0||extend.isPending||Date.parse(proposed)<=Date.now()} onClick={()=>extend.mutate(proposed,{onSuccess:()=>setProposed(null)})}>{tr('Save expected departure','Պահպանել սպասվող ավարտը','Сохранить ожидаемый уход')}</Button>}
 </section>;
}
