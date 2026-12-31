import { CorrelationInsights } from "./GrowthInsights";
import {useSuspenseQuery} from '@tanstack/react-query';
import {guestsQuery} from '@/lib/data/queries';
import {LabelInsights} from './LabelInsights';
import type {Reservation} from '@/lib/domain/types';
import {useI18n} from '@/lib/i18n';
export function CustomerInsights({visits}:{visits:Reservation[]}) {
 const {tr}=useI18n(),{data:guests}=useSuspenseQuery(guestsQuery());
 const ids=new Set(visits.filter(r=>r.guestId&&['seated','completed'].includes(r.status)).map(r=>r.guestId));
 const customers=guests.filter(g=>ids.has(g.id)), opted=customers.filter(g=>g.marketingConsent).length;
 return <div className="space-y-5"><div className="grid gap-3 sm:grid-cols-3"><section className="surface p-5"><h2 className="text-sm">{tr('Identified visitors','Տվյալներով այցելուներ','Посетители с данными')}</h2><p className="text-3xl">{customers.length}</p></section><section className="surface p-5"><h2 className="text-sm">{tr('Marketing consent','Մարքեթինգի համաձայնություն','Согласие на маркетинг')}</h2><p className="text-3xl">{opted} / {customers.length}</p></section><section className="surface p-5"><h2 className="text-sm">{tr('Repeat visitors in this period','Կրկնվող այցելուներ այս ընթացքում','Повторные посетители за период')}</h2><p className="text-3xl">{customers.filter(g=>visits.filter(r=>r.guestId===g.id&&['seated','completed'].includes(r.status)).length>=2).length}</p></section></div><p className="text-xs text-muted-foreground">{tr('Customer cards count identified visitors in the selected period. Label insights count the same identified visitors; anonymous visits are excluded.','Քարտերը հաշվում են ընտրված ընթացքում տվյալներով այցելուներին։ Պիտակները՝ նույն տվյալներով այցելուների համար։ Անանուն այցերը բացառված են։','Карточки считают известных посетителей за период. Метки считают тех же известных посетителей; анонимные визиты исключены.')}</p><LabelInsights reservations={visits}/><CorrelationInsights visits={visits}/></div>;
}
