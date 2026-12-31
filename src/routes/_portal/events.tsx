import {EventCommerce} from "@/components/events/EventCommerce";
import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHeader } from '@/components/app/PageHeader';
import { DateRangeField } from '@/components/app/DateRangeField';
import { EventForm } from '@/components/events/EventForm';
import { eventsQuery, floorQuery, restaurantQuery, useWrite } from '@/lib/data/queries';
import { repo } from '@/lib/data';
import type { RestaurantEvent } from '@/lib/domain/events';
import { restaurantParts } from '@/lib/domain/restaurant-time';
import { fmtDay } from '@/lib/format';
import { useI18n, type Tri } from '@/lib/i18n';
const STATUS:Record<RestaurantEvent['status'],Tri>={pending:['Pending approval','Սպասում է հաստատման','Ожидает подтверждения'],confirmed:['Confirmed','Հաստատված','Подтверждено'],declined:['Declined','Մերժված','Отклонено'],cancelled:['Cancelled','Չեղարկված','Отменено'],completed:['Completed','Ավարտված','Завершено']};
export const Route=createFileRoute('/_portal/events')({
 validateSearch:z.object({from:z.string().optional(),to:z.string().optional(),status:z.string().optional()}),
 head:()=>({meta:[{title:'Events — Tabla'},{name:'description',content:'Manage restaurant event reservations and requests.'},{property:'og:title',content:'Events — Tabla'},{property:'og:description',content:'Restaurant event bookings.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
 loader:({context})=>Promise.all([context.queryClient.ensureQueryData(eventsQuery()),context.queryClient.ensureQueryData(floorQuery()),context.queryClient.ensureQueryData(restaurantQuery())]),
 errorComponent:EventError,notFoundComponent:EventError,component:Events,
});
function Events(){
 const {tr,tl,lang}=useI18n(),s=Route.useSearch(),navigate=Route.useNavigate();
 const {data:events}=useSuspenseQuery(eventsQuery()),{data:floor}=useSuspenseQuery(floorQuery()),{data:r}=useSuspenseQuery(restaurantQuery());
 const [open,setOpen]=useState(false),[editing,setEditing]=useState<RestaurantEvent|undefined>();
 const update=useWrite((event:RestaurantEvent)=>repo().saveEvent(event,event.id));
 const rows=events.filter(e=>{const day=restaurantParts(e.start,r.timezone).day;return (!s.status||s.status==='all'||e.status===s.status)&&(!s.from||day>=s.from)&&(!s.to||day<=s.to);});
 return <div><PageHeader title={tr('Events','Միջոցառումներ','Мероприятия')} actions={<Button variant="solid" onClick={()=>{setEditing(undefined);setOpen(true);}}><Plus/>{tr('New event','Նոր միջոցառում','Новое мероприятие')}</Button>}/>
 <div className="mb-5 flex flex-wrap gap-3"><DateRangeField allowSingle label={tr('Date','Ամսաթիվ','Дата')} from={s.from??''} to={s.to??''} active={!!s.from} onApply={(from,to)=>navigate({to:'.',resetScroll:false,search:prev=>({...prev,from,to})})}/><Button variant="ghost" onClick={()=>navigate({to:'.',resetScroll:false,search:prev=>({...prev,from:undefined,to:undefined})})}>{tr('All dates','Բոլոր օրերը','Все даты')}</Button><Select value={s.status??'all'} onValueChange={status=>navigate({to:'.',resetScroll:false,search:prev=>({...prev,status})})}><SelectTrigger className="w-56" aria-label={tr('Event status','Միջոցառման կարգավիճակ','Статус мероприятия')}><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">{tr('All statuses','Բոլոր կարգավիճակները','Все статусы')}</SelectItem>{Object.entries(STATUS).map(([key,value])=><SelectItem key={key} value={key}>{tl(value)}</SelectItem>)}</SelectContent></Select></div>
 <div className="space-y-3">{!rows.length&&<p className="surface p-6 text-muted-foreground">{tr('No events in this range. Create an event or receive a request through your booking link.','Այս միջակայքում միջոցառումներ չկան։ Ստեղծեք միջոցառում կամ ստացեք հարցում Ձեր հղումով։','В этом периоде нет мероприятий. Создайте мероприятие или получите заявку по ссылке.')}</p>}{rows.map(e=><section key={e.id} className="surface space-y-3 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl">{e.name}</h2><p className="text-sm text-muted-foreground">{fmtDay(restaurantParts(e.start,r.timezone).day,lang)}</p><p className="text-sm">{new Date(e.start).toLocaleTimeString('en-GB',{timeZone:r.timezone,hour:'2-digit',minute:'2-digit'})}–{new Date(e.end).toLocaleTimeString('en-GB',{timeZone:r.timezone,hour:'2-digit',minute:'2-digit'})} · {e.partySize} {tr('guests','հյուր','гостей')}</p></div><span className="rounded-full bg-accent px-3 py-1 text-sm font-semibold text-primary">{tl(STATUS[e.status])}</span></div><p className="text-sm">{e.scope==='restaurant'?tr('Whole restaurant','Ամբողջ ռեստորանը','Весь ресторан'):tr(`Tables: ${e.tableIds.map(id=>floor.tables.find(t=>t.id===id)?.label??id).join(' + ')}`,`Սեղաններ՝ ${e.tableIds.map(id=>floor.tables.find(t=>t.id===id)?.label??id).join(' + ')}`,`Столы: ${e.tableIds.map(id=>floor.tables.find(t=>t.id===id)?.label??id).join(' + ')}`)}</p>{e.contactName&&<p className="text-sm">{e.contactName} · {e.phone}</p>}{e.notes&&<p className="text-sm text-muted-foreground">{e.notes}</p>}<div className="flex flex-wrap gap-2">{e.status==='pending'&&<><Button size="sm" variant="solid" disabled={update.isPending} onClick={()=>update.mutate({...e,status:'confirmed'})}>{tr('Approve','Հաստատել','Подтвердить')}</Button><Button size="sm" variant="outline" disabled={update.isPending} onClick={()=>update.mutate({...e,status:'declined'})}>{tr('Decline','Մերժել','Отклонить')}</Button></>}{['pending','confirmed'].includes(e.status)&&<><Button size="sm" variant="outline" onClick={()=>{setEditing(e);setOpen(true);}}>{tr('Edit','Խմբագրել','Изменить')}</Button><Button size="sm" variant="ghost" disabled={update.isPending} onClick={()=>update.mutate({...e,status:'cancelled'})}>{tr('Cancel event','Չեղարկել միջոցառումը','Отменить мероприятие')}</Button></>}{e.status==='confirmed'&&<Button size="sm" variant="outline" disabled={update.isPending} onClick={()=>update.mutate({...e,status:'completed'})}>{tr('Finish event','Ավարտել միջոցառումը','Завершить мероприятие')}</Button>}</div><EventCommerce event={e}/></section>)}</div>
 <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{editing?tr('Edit event','Խմբագրել միջոցառումը','Изменить мероприятие'):tr('New event','Նոր միջոցառում','Новое мероприятие')}</DialogTitle></DialogHeader><EventForm key={editing?.id??'new'} timezone={r.timezone} tables={floor.tables} {...(editing?{event:editing}:{})} onDone={()=>setOpen(false)}/></DialogContent></Dialog></div>;
}

function EventError(){const {tr}=useI18n();return <p>{tr("Unable to load events. Please reload.","Չհաջողվեց բեռնել միջոցառումները։ Թարմացրեք էջը։","Не удалось загрузить мероприятия. Обновите страницу.")}</p>;}
