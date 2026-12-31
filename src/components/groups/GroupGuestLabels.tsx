import {useQuery} from '@tanstack/react-query';
import {Sparkles} from 'lucide-react';
import {repo} from '@/lib/data';
import {settingsQuery} from '@/lib/data/queries';
import {recognitionLabels} from '@/lib/domain/restaurant-growth';
import {useI18n} from '@/lib/i18n';
export function GroupGuestLabels({phone,preview}:{phone?:string;preview?:'multi_branch'|'group_guest'}){
 const {tr}=useI18n(),{data:group}=useQuery({queryKey:['group'],queryFn:()=>repo().getGroup()}),{data:guests=[]}=useQuery({queryKey:['group-guests'],queryFn:()=>repo().listGroupGuests(),enabled:!!phone}),{data:settings}=useQuery(settingsQuery());
 const labels=preview?[preview]:settings?.automaticGuestLabels===false?[]:recognitionLabels(guests.find(g=>g.phone===phone),group);
 return <>{labels.map(label=><span key={label} title={tr('Assigned by Tabla for visits across connected locations; hidden when label sharing is off.','Tabla-ն նշանակել է կապված վայրերում այցերի համար․ թաքցվում է պիտակների փոխանակումն անջատելիս։','Назначено Tabla за визиты в связанных заведениях; скрывается при отключении обмена метками.')} className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground"><Sparkles aria-hidden="true" className="size-3 shrink-0"/>{label==='multi_branch'?tr('Multi-branch','Մի քանի մասնաճյուղի հյուր','Гость нескольких филиалов'):tr('Group guest','Խմբի հյուր','Гость группы')}</span>)}</>;
}
