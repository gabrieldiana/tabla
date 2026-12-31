import type { DiningTable, Reservation, TableCombination, TableLiveStatus } from './types';
import { tablesFree } from './table-assign';
import { restaurantParts } from './restaurant-time';
export function effectiveVisits(visits: readonly Reservation[]) { return visits.map(r=>({...r,end:r.status==='seated' ? r.expectedEnd ?? r.end : r.end})); }
export function atRiskBookings(visit: Reservation, end: string, visits: readonly Reservation[]) {
  return visits.filter(r=>r.id!==visit.id && r.status==='confirmed' && r.tableIds.some(t=>visit.tableIds.includes(t)) && Date.parse(r.start)<Date.parse(end) && Date.parse(r.end)>Date.parse(visit.start));
}
export function swapSuggestions(booking: Reservation, visits: readonly Reservation[], tables: readonly DiningTable[], combinations: readonly TableCombination[], live: readonly TableLiveStatus[], buffer=0) {
 const candidates = [...tables.filter(t=>t.maxSeats>=booking.partySize).map(t=>[t.id]), ...combinations.filter(c=>c.maxSeats>=booking.partySize).map(c=>c.tableIds)];
 return candidates.filter(ids=>!ids.some(id=>booking.tableIds.includes(id)) && !ids.some(id=>live.some(l=>l.tableId===id && l.status!=='available')) && tablesFree(ids,effectiveVisits(visits),new Date(Date.parse(booking.start)-buffer*60000),new Date(Date.parse(booking.end)+buffer*60000),booking.id)).sort((a,b)=>a.length-b.length);
}
export function visitRecommendations(visits: readonly Reservation[], timezone: string) {
 const groups = new Map<string,number[]>();
 for(const r of visits) {
  if(r.status!=='completed' || !r.seatedAt || !r.leftAt || r.eventId) continue;
  const minutes=(Date.parse(r.leftAt)-Date.parse(r.seatedAt))/60000;
  if(minutes<15 || minutes>480) continue;
  const day=restaurantParts(r.seatedAt,timezone).day;
  const weekday=new Date(`${day}T12:00:00Z`).getUTCDay();
  const key=`${r.partySize}:${weekday}`;
  groups.set(key,[...(groups.get(key)??[]),minutes]);
 }
 return [...groups].filter(([,values])=>values.length>=5).map(([key,values])=>{
  const [partySize=1,weekday=0]=key.split(':').map(Number);
  const sorted=[...values].sort((a,b)=>a-b);
  const minutes=Math.ceil((sorted[Math.floor(sorted.length*.8)]??120)/15)*15;
  return {partySize,weekday,samples:values.length,minutes};
 });
}
