import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { DateField } from '@/components/app/DateField';
import { repo } from '@/lib/data';
import { useWrite } from '@/lib/data/queries';
import { restaurantAt, restaurantParts } from '@/lib/domain/restaurant-time';
import { normalizePhone } from '@/lib/domain/phone';
import type { EventInput, RestaurantEvent } from '@/lib/domain/events';
import type { DiningTable } from '@/lib/domain/types';
import { bookingErrorText } from '@/lib/errors';
import { BookingError } from '@/lib/data/repository';
import { useI18n } from '@/lib/i18n';
export function EventForm({timezone,tables=[],event,slug,onDone}:{timezone:string;tables?:DiningTable[];event?:RestaurantEvent;slug?:string;onDone:()=>void}) {
 const {tr}=useI18n();
 const local=restaurantParts(event?.start??new Date(),timezone),end=event?restaurantParts(event.end,timezone):null;
 const hm=(minutes:number)=>`${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;
 const [day,setDay]=useState(local.day),[from,setFrom]=useState(event?hm(local.minutes):'18:00'),[to,setTo]=useState(end?hm(end.minutes):'21:00');
 const [name,setName]=useState(event?.name??''),[party,setParty]=useState(event?.partySize??20),[contact,setContact]=useState(event?.contactName??''),[phone,setPhone]=useState(event?.phone??''),[notes,setNotes]=useState(event?.notes??'');
 const [scope,setScope]=useState<EventInput['scope']>(event?.scope??'restaurant'),[source,setSource]=useState<EventInput['source']>(event?.source??'phone'),[ids,setIds]=useState(event?.tableIds??[]);
 const [result,setResult]=useState<string|null>(null);
 const staff=useWrite((input:EventInput)=>repo().saveEvent(input,event?.id),tr('Event saved','Միջոցառումը պահպանված է','Мероприятие сохранено'));
 const online=useMutation({mutationFn:(input:EventInput)=>repo().createPublicEvent(slug??'',input),onSuccess:r=>setResult(r.status)});
 const input=():EventInput=>({name:name.trim(),partySize:party,start:restaurantAt(day,Number(from.slice(0,2))*60+Number(from.slice(3)),timezone).toISOString(),end:restaurantAt(day,Number(to.slice(0,2))*60+Number(to.slice(3)),timezone).toISOString(),scope,tableIds:ids,source:slug?'online':source,status:event?.status??'confirmed',contactName:contact.trim(),phone,notes});
 const valid=!!name.trim() && party>=1 && party<=200 && to>from && (!slug || (contact.trim().length>=2 && !!normalizePhone(phone))) && (scope==='restaurant'||ids.length>0);
 if(result) return <div role="status" className="space-y-3 rounded-2xl bg-accent p-5"><h3 className="text-xl">{result==='confirmed'?tr('Event confirmed','Միջոցառումը հաստատված է','Мероприятие подтверждено'):tr('Event request received','Հարցումը ստացված է','Заявка получена')}</h3><p>{result==='confirmed'?tr('Your event is booked. Contact the restaurant for changes.','Ձեր միջոցառումն ամրագրված է։ Փոփոխությունների համար կապվեք ռեստորանի հետ։','Ваше мероприятие забронировано. Для изменений свяжитесь с рестораном.'):tr('This is not a confirmed booking. The restaurant will review availability and contact you.','Սա հաստատված ամրագրում չէ։ Ռեստորանը կստուգի հասանելիությունը և կկապվի Ձեզ հետ։','Это не подтверждённая бронь. Ресторан проверит доступность и свяжется с вами.')}</p></div>;
 return <form className="space-y-4" onSubmit={e=>{e.preventDefault();if(!valid)return;if(slug)online.mutate(input());else staff.mutate(input(),{onSuccess:onDone});}}>
 <div><Label htmlFor="event-name">{tr('Event name','Միջոցառման անուն','Название мероприятия')}</Label><Input id="event-name" value={name} maxLength={120} onChange={e=>setName(e.target.value)} required/></div>
 <div className="flex flex-wrap items-end gap-3"><DateField value={day} onChange={setDay}/><div><Label htmlFor="event-start">{tr('Start time','Սկիզբ','Начало')}</Label><Input id="event-start" type="time" value={from} onChange={e=>setFrom(e.target.value)}/></div><div><Label htmlFor="event-end">{tr('End time','Ավարտ','Окончание')}</Label><Input id="event-end" type="time" value={to} onChange={e=>setTo(e.target.value)}/></div></div>
 <div><Label htmlFor="event-guests">{tr('Guests','Հյուրեր','Гости')}</Label><Input id="event-guests" type="number" min={1} max={200} value={party} onChange={e=>setParty(Number(e.target.value))}/></div>
 {!slug&&<><Label>{tr('Booking source','Ամրագրման աղբյուր','Источник брони')}</Label><Select value={source} onValueChange={v=>setSource(v==='in_person'?'in_person':'phone')}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="phone">{tr('Phone','Զանգով','По телефону')}</SelectItem><SelectItem value="in_person">{tr('In-person visit','Անձնական այց','Личный визит')}</SelectItem>{event?.source==='online'&&<SelectItem value="online">{tr('Online','Առցանց','Онлайн')}</SelectItem>}</SelectContent></Select>
 <Label>{tr('Reserve','Ամրագրել','Зарезервировать')}</Label><Select value={scope} onValueChange={v=>setScope(v==='tables'?'tables':'restaurant')}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="restaurant">{tr('Whole restaurant','Ամբողջ ռեստորանը','Весь ресторан')}</SelectItem><SelectItem value="tables">{tr('Group of tables','Սեղանների խումբ','Группа столов')}</SelectItem></SelectContent></Select>
 {scope==='tables'&&<div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto">{tables.map(t=><label key={t.id} className="flex items-center gap-2 rounded-xl border p-3"><Checkbox checked={ids.includes(t.id)} onCheckedChange={v=>setIds(v?[...ids,t.id]:ids.filter(id=>id!==t.id))}/>{tr(`Table ${t.label}`,`Սեղան ${t.label}`,`Стол ${t.label}`)} · {t.maxSeats}</label>)}</div>}</>}
 <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="event-contact">{tr('Contact name','Կոնտակտային անուն','Контактное имя')}</Label><Input id="event-contact" value={contact} onChange={e=>setContact(e.target.value)} required={!!slug}/></div><div><Label htmlFor="event-phone">{tr('Phone number','Հեռախոսահամար','Номер телефона')}</Label><Input id="event-phone" value={phone} inputMode="tel" onChange={e=>setPhone(e.target.value)} required={!!slug}/></div></div>
 <div><Label htmlFor="event-notes">{slug?tr('Event details','Միջոցառման մանրամասներ','Детали мероприятия'):tr('Notes','Նշումներ','Заметки')}</Label><Textarea id="event-notes" maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></div>
 {(online.error||staff.error)&&<p role="alert" className="text-sm text-destructive">{(online.error??staff.error) instanceof BookingError&&((online.error??staff.error) as BookingError).code==='conflict'?tr('Bookings or another event already use these tables at this time. Choose another time or other tables.','Այս ժամին այս սեղաններն արդեն զբաղված են ամրագրումներով կամ այլ միջոցառմամբ։ Ընտրեք այլ ժամ կամ այլ սեղաններ։','В это время эти столы уже заняты бронями или другим мероприятием. Выберите другое время или другие столы.'):bookingErrorText(online.error??staff.error,tr)}</p>}
 <Button type="submit" variant="solid" disabled={!valid||online.isPending||staff.isPending}>{slug?tr('Request event booking','Ուղարկել միջոցառման հարցում','Отправить заявку'):tr('Save event','Պահպանել միջոցառումը','Сохранить мероприятие')}</Button>
 </form>;
}
