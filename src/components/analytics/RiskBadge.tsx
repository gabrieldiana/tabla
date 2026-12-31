import {useRestaurantWeather} from "./useRestaurantWeather";
import {useQuery} from '@tanstack/react-query';
import {noShowRisk,type RiskReason} from '@/lib/domain/growth-analytics';
import {reservationsQuery} from '@/lib/data/queries';
import {dateKey,addDays} from '@/lib/domain/time';
import type {Reservation} from '@/lib/domain/types';
import {useI18n,type Tri} from '@/lib/i18n';
const REASONS:Record<RiskReason,Tri>={history:['Past no-shows','Նախկին չներկայանալ','Неявки в прошлом'],late_cancel:['Late cancellation','Ուշ չեղարկում','Поздняя отмена'],lead_time:['Booked far ahead','Շուտ արված ամրագրում','Бронь задолго до визита'],party:['Large party','Մեծ խումբ','Большая компания'],weather:['Heavy rain forecast','Հորդառատ անձրևի կանխատեսում','Прогноз сильного дождя'],unknown:['No previous history; limited confidence','Նախկին պատմություն չկա․ սահմանափակ վստահություն','Нет истории; ограниченная уверенность']};
export function RiskBadge({reservation,history}:{reservation:Reservation;history?:Reservation[]}) {
 const {data:weather=[]}=useRestaurantWeather();
 const {tr,tl}=useI18n(),today=dateKey(new Date()),{data:rows=[]}=useQuery({...reservationsQuery(addDays(today,-365),addDays(today,15)),enabled:!history&&reservation.status==='confirmed'&&!reservation.eventId});
 if(reservation.status!=='confirmed'||reservation.eventId)return null;
 const risk=noShowRisk(reservation,history??rows,weather);
 if(risk.level!=='high')return null;
 return <span tabIndex={0} title={risk.reasons.map(r=>tl(REASONS[r])).join(' · ')} className="inline-flex shrink-0 rounded-full bg-destructive-soft px-2 py-0.5 text-[10px] font-semibold text-destructive">{tr('High risk','Բարձր ռիսկ','Высокий риск')}</span>;
}
