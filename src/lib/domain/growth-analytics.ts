import type { BookingSettings, Floor, Guest, Reservation, RestaurantSettings, Review } from './types';
import { addDays } from './time';
import { restaurantAt as baseAt, restaurantParts as baseParts } from './restaurant-time';
import { turnTimeFor } from './turn-time';
function clockFor(timezone:string){const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});return {restaurantParts:(value:Date|string,tz:string)=>baseParts(value,tz,formatter),restaurantAt:(day:string,minutes:number,tz:string)=>baseAt(day,minutes,tz,formatter)};}
export const ENTRY_CHANNELS = ['instagram','google_maps','facebook','website','other','phone','walk_in'] as const;
export type EntryChannel = typeof ENTRY_CHANNELS[number];
export function entryChannel(value: unknown): EntryChannel {return ENTRY_CHANNELS.includes(value as EntryChannel)?value as EntryChannel:'other';}
export function sourcePerformance(visits: readonly Reservation[]) {
 return ENTRY_CHANNELS.map(source=>{const rows=visits.filter(r=>(r.entryChannel??(r.source==='online'?'other':r.source))===source);return {source,bookings:rows.length,guests:rows.reduce((n,r)=>n+r.partySize,0),noShowRate:rows.length?100*rows.filter(r=>r.status==='no_show').length/rows.length:0};});
}
export function seatHourEarnings(visits: readonly Reservation[],floor: Floor,settings:RestaurantSettings,from:string,to:string,timezone:string) {
 const {restaurantParts,restaurantAt}=clockFor(timezone);
 const slots=floor.tables.flatMap(table=>Array.from({length:12},(_,i)=>({tableId:table.id,label:table.label,hour:i*2,seatHours:0,revenue:0,recorded:0,missing:0,unusedSeatHours:0})));
 for(let day=from;day<to;day=addDays(day,1)) {
  const weekday=new Date(`${day}T12:00:00Z`).getUTCDay(), special=settings.specialDays.find(s=>s.date===day);
  if(special?.closed)continue;
  for(const row of slots) for(const shift of settings.shifts.filter(s=>s.weekdays.includes(weekday))) {
   const mins=(v:string)=>Number(v.slice(0,2))*60+Number(v.slice(3,5));
   const a=Math.max(row.hour*60,mins(shift.start)),b=Math.min((row.hour+2)*60,mins(shift.end));
   if(b<=a)continue;
   const closed=(special?.closedPeriods??[]).reduce((n,p)=>n+Math.max(0,Math.min(b,mins(p.end))-Math.max(a,mins(p.start))),0);
   row.seatHours+=Math.max(0,b-a-closed)/60*(floor.tables.find(t=>t.id===row.tableId)?.maxSeats??0);
  }
 }
 for(const r of visits.filter(r=>r.status==='completed'||r.status==='seated')) {
  const tables=floor.tables.filter(t=>r.tableIds.includes(t.id)),seats=tables.reduce((n,t)=>n+t.maxSeats,0);
  if(!seats)continue;
  const a=Date.parse(r.seatedAt??r.start), b=Date.parse(r.leftAt??r.expectedEnd??r.end);
  if(!(b>a))continue;
  for(const row of slots.filter(s=>r.tableIds.includes(s.tableId))) {
   const table=tables.find(t=>t.id===row.tableId);if(!table)continue;
   let overlap=0;
   for(let day=restaurantParts(new Date(a),timezone).day;day<=restaurantParts(new Date(b),timezone).day;day=addDays(day,1)) {
    if(day<from||day>=to)continue;
    const start=restaurantAt(day,row.hour*60,timezone).getTime(),end=restaurantAt(row.hour===22?addDays(day,1):day,row.hour===22?0:(row.hour+2)*60,timezone).getTime();
    overlap+=Math.max(0,Math.min(b,end)-Math.max(a,start));
   }
   if(!overlap)continue;
   if(r.spendAmd===null)row.missing++;else {row.recorded++;row.revenue+=r.spendAmd*table.maxSeats/seats*overlap/(b-a);}
   row.unusedSeatHours+=Math.max(0,seats-r.partySize)*table.maxSeats/seats*overlap/3600000;
  }
 }
 return slots.filter(r=>r.seatHours>0||r.recorded||r.missing).map(r=>({...r,revpash:r.recorded&&r.seatHours>0?r.revenue/r.seatHours:null}));
}
export function turnReality(visits: readonly Reservation[],booking:BookingSettings,timezone:string) {
 const {restaurantParts}=clockFor(timezone);
 const map=new Map<string,{weekday:number;hour:number;count:number;actual:number;configured:number}>();
 for(const r of visits) {
  if(r.status!=='completed'||!r.seatedAt||!r.leftAt)continue;
  const minutes=(Date.parse(r.leftAt)-Date.parse(r.seatedAt))/60000;if(minutes<5||minutes>720)continue;
  const local=restaurantParts(r.seatedAt,timezone),weekday=new Date(`${local.day}T12:00:00Z`).getUTCDay(),hour=Math.floor(local.minutes/120)*2,key=`${weekday}:${hour}`;
  const row=map.get(key)??{weekday,hour,count:0,actual:0,configured:0};row.count++;row.actual+=minutes;row.configured+=turnTimeFor(r.partySize,booking.turnTimes,booking.defaultTurnMinutes);map.set(key,row);
 }
 return [...map.values()].sort((a,b)=>a.weekday-b.weekday||a.hour-b.hour).map(r=>({...r,actual:r.actual/r.count,configured:r.configured/r.count,reliable:r.count>=5}));
}
export function correlations(visits:readonly Reservation[],guests:readonly Guest[],reviews:readonly Review[],groups:readonly {id:string;name:string;guestIds?:readonly string[];tableIds?:readonly string[]}[]) {
 return groups.map(group=>{
  const rows=visits.filter(r=>group.guestIds?.includes(r.guestId??'')||r.tableIds.some(t=>group.tableIds?.includes(t))),ids=new Set(rows.map(r=>r.id)),feedback=reviews.filter(r=>ids.has(r.reservationId));
  const checks=rows.filter(r=>r.status==='completed'&&r.spendAmd!==null);
  const words=new Map<string,number>();for(const rev of feedback.filter(r=>r.rating<=3))for(const w of new Set((rev.comment??'').toLocaleLowerCase().match(/[\p{L}]{4,}/gu)??[]))words.set(w,(words.get(w)??0)+1);
  return {id:group.id,name:group.name,reviews:feedback.length,rating:feedback.length>=3?feedback.reduce((n,r)=>n+r.rating,0)/feedback.length:null,averageCheck:checks.length>=3?checks.reduce((n,r)=>n+(r.spendAmd??0),0)/checks.length:null,checks:checks.length,words:feedback.length>=3?[...words].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([word])=>word):[]};
 });
}
export type WeatherDay={day:string;rainMm:number};
export type RiskReason='history'|'late_cancel'|'lead_time'|'party'|'weather'|'unknown';
export function noShowRisk(booking:Reservation,history:readonly Reservation[],weather:readonly WeatherDay[]=[]) {
 const previous=booking.guestId?history.filter(r=>r.id!==booking.id&&r.guestId===booking.guestId&&Date.parse(r.start)<Date.parse(booking.createdAt)):[];
 const reasons:RiskReason[]=[],noShows=previous.filter(r=>r.status==='no_show').length;
 let score=0;if(noShows){score+=Math.min(60,noShows*25);reasons.push('history');}
 if(previous.some(r=>r.status==='cancelled'&&r.cancelledAt&&Date.parse(r.start)-Date.parse(r.cancelledAt)<86400000)){score+=15;reasons.push('late_cancel');}
 if(Date.parse(booking.start)-Date.parse(booking.createdAt)>14*86400000){score+=10;reasons.push('lead_time');}
 if(booking.partySize>=8){score+=10;reasons.push('party');}
 if(weather.some(w=>w.day===booking.start.slice(0,10)&&w.rainMm>=10)){score+=10;reasons.push('weather');}
 if(!previous.length)reasons.push('unknown');
 return {level:score>=50?'high':score>=25?'medium':'low',score,reasons} as const;
}
export type HighRiskAction='off'|'reminder'|'reconfirm'|'deposit';
export function highRiskAction(level:string,configured:HighRiskAction,providers:{messaging:boolean;payments:boolean}) {return level!=='high'||configured==='off'?'off':configured==='deposit'?(providers.payments?'deposit':'unavailable'):(providers.messaging?configured:'unavailable');}
export function forecastDemand(history:readonly Reservation[],today:string,timezone:string,guestsPerWaiter:number,weather:readonly WeatherDay[]=[]) {
 const {restaurantParts}=clockFor(timezone);
 const past=history.filter(r=>['completed','seated','no_show'].includes(r.status)&&restaurantParts(r.start,timezone).day<today&&restaurantParts(r.start,timezone).day>=addDays(today,-56));
 return Array.from({length:14},(_,i)=>addDays(today,i)).map(day=>{
  const weekday=new Date(`${day}T12:00:00Z`).getUTCDay();
  const days=Array.from({length:56},(_,i)=>addDays(today,-i-1)).filter(d=>new Date(`${d}T12:00:00Z`).getUTCDay()===weekday);
  const baseline=past.filter(r=>days.includes(restaurantParts(r.start,timezone).day));
  const booked=history.filter(r=>restaurantParts(r.start,timezone).day===day&&['confirmed','seated'].includes(r.status));
  const factor=weather.some(w=>w.day===day&&w.rainMm>=10)?0.9:1;
  const blocks=Array.from({length:12},(_,i)=>i*2).map(hour=>{
   const normal=baseline.filter(r=>Math.floor(restaurantParts(r.start,timezone).minutes/120)*2===hour).reduce((n,r)=>n+r.partySize,0)/8;
   const current=booked.filter(r=>Math.floor(restaurantParts(r.start,timezone).minutes/120)*2===hour).reduce((n,r)=>n+r.partySize,0);
   const expected=Math.max(current,Math.round(normal*factor));return {hour,normal,booked:current,expected,waiters:Math.ceil(expected/Math.max(1,guestsPerWaiter))};
  });
  const normal=blocks.reduce((n,b)=>n+b.normal,0),expected=blocks.reduce((n,b)=>n+b.expected,0);
  return {day,normal,expected,change:normal?(expected/normal-1)*100:null,blocks:blocks.filter(b=>b.expected>0),reliable:baseline.length>=5};
 });
}
export function lapsedRegulars(guests:readonly Guest[],visits:readonly Reservation[],now:Date) {
 return guests.flatMap(guest=>{
  const dates=visits.filter(r=>r.guestId===guest.id&&r.status==='completed'&&Date.parse(r.start)<now.getTime()).map(r=>Date.parse(r.leftAt??r.start)).sort((a,b)=>a-b);
  if(dates.length<3||visits.some(r=>r.guestId===guest.id&&r.status==='confirmed'&&Date.parse(r.start)>now.getTime()))return [];
  const gaps=dates.slice(1).map((d,i)=>(d-(dates[i]??d))/86400000).filter(g=>g>=1).sort((a,b)=>a-b);if(gaps.length<2)return [];
  const middle=Math.floor(gaps.length/2),usual=gaps.length%2?(gaps[middle]??0):((gaps[middle-1]??0)+(gaps[middle]??0))/2,elapsed=(now.getTime()-(dates[dates.length-1]??now.getTime()))/86400000;
  return elapsed>usual*1.5?[{guest,usual,elapsed,canMessage:guest.marketingConsent&&!!guest.phone}]:[];
 });
}
