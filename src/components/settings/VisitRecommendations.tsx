import {fmtDate} from "@/lib/format";
import {useSuspenseQuery} from '@tanstack/react-query';
import {reservationsQuery,restaurantQuery} from '@/lib/data/queries';
import {visitRecommendations} from '@/lib/domain/visit-time';
import {dateKey,addDays} from '@/lib/domain/time';
import {Button} from '@/components/ui/button';
import {useI18n} from '@/lib/i18n';
export function VisitRecommendations({onApply}:{onApply:(party:number,minutes:number)=>void}) {
 const {tr,lang}=useI18n(),today=dateKey(new Date());
 const {data:visits}=useSuspenseQuery(reservationsQuery(addDays(today,-90),addDays(today,1))),{data:r}=useSuspenseQuery(restaurantQuery());
 const rows=visitRecommendations(visits,r.timezone);
 return <section className="surface space-y-3 p-5"><h2 className="text-xl">{tr('Learned visit times','Իրական այցերի տևողություն','Длительность реальных визитов')}</h2><p className="text-sm text-muted-foreground">{tr('Based on the last 90 days of recorded arrivals and departures. At least 5 visits per group and weekday; recommendations never change settings automatically.','Վերջին 90 օրերի գրանցված ժամերով։ Առնվազն 5 այց՝ յուրաքանչյուր խմբի և շաբաթվա օրվա համար։ Կանոններն ինքնաբերաբար չեն փոխվում։','По записанным приходу и уходу за 90 дней. Не менее 5 визитов на группу и день недели; настройки не меняются автоматически.')}</p>{!rows.length&&<p className="text-sm">{tr('Not enough recorded visits yet. Mark guests as seated and left to start learning.','Դեռ բավարար գրանցված այցեր չկան։ Նշեք հյուրերի նստելը և հեռանալը։','Пока недостаточно записанных визитов. Отмечайте приход и уход гостей.')}</p>}{rows.map(row=><div key={`${row.partySize}:${row.weekday}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"><p className="text-sm">{row.partySize} {tr('guests','հյուր','гостей')} · {fmtDate(new Date(Date.UTC(2026,11,27+row.weekday)),lang,{weekday:'long'})} · {row.samples} {tr('visits','այց','визитов')} → {row.minutes} {tr('min','ր','мин')}</p><Button variant="outline" size="sm" onClick={()=>onApply(row.partySize,row.minutes)}>{tr('Use for this party size','Կիրառել այս խմբի չափին','Применить к размеру группы')}</Button></div>)}</section>;
}
