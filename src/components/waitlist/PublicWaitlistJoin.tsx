import {useState} from 'react';
import {useNavigate} from '@tanstack/react-router';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {useWrite} from '@/lib/data/queries';
import {repo} from '@/lib/data';
import {normalizePhone} from '@/lib/domain/phone';
import type {L10n} from '@/lib/domain/types';
import {useI18n} from '@/lib/i18n';
export function PublicWaitlistJoin({slug,party,zones}:{slug:string;party:number;zones:{id:string;name:L10n}[]}){
 const {tr,pick}=useI18n(),navigate=useNavigate(),[name,setName]=useState(''),[phone,setPhone]=useState(''),[zone,setZone]=useState('any');
 const join=useWrite(()=>repo().joinPublicWaitlist(slug,{name,phone,partySize:party,zoneId:zone==='any'?null:zone,channel:'whatsapp'}));
 return <form className="space-y-3" onSubmit={e=>{e.preventDefault();join.mutate(undefined,{onSuccess:result=>navigate({to:'/w/$token',params:{token:result.token}})});}}><p className="text-sm text-muted-foreground">{tr('Join today’s queue. Your place and wait are estimates; the host seats you. We will message when a suitable table is being cleared.','Միացեք այսօրվա հերթին։ Տեղն ու ժամանակը մոտավոր են․ աշխատակիցն է նստեցնում։ Կտեղեկացնենք, երբ համապատասխան սեղանը մաքրվում է։','Встаньте в сегодняшнюю очередь. Место и ожидание приблизительные; размещает сотрудник. Сообщим, когда подходящий стол убирают.')}</p><Label htmlFor="wl-name">{tr('Name','Անուն','Имя')}</Label><Input id="wl-name" value={name} onChange={e=>setName(e.target.value)} required/><Label htmlFor="wl-phone">{tr('Phone number','Հեռախոսահամար','Номер телефона')}</Label><Input id="wl-phone" inputMode="tel" value={phone} onChange={e=>setPhone(e.target.value)} required/><Label htmlFor="wl-zone">{tr('Preferred zone','Նախընտրելի գոտի','Предпочтительная зона')}</Label><Select value={zone} onValueChange={setZone}><SelectTrigger id="wl-zone"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="any">{tr('Any zone','Ցանկացած գոտի','Любая зона')}</SelectItem>{zones.map(z=><SelectItem key={z.id} value={z.id}>{pick(z.name)}</SelectItem>)}</SelectContent></Select><Button variant="solid" type="submit" disabled={name.trim().length<2||!normalizePhone(phone)||join.isPending}>{tr('Join the waitlist','Միանալ սպասման ցուցակին','Встать в лист ожидания')}</Button></form>;
}
