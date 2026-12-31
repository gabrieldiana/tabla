import {describe,it,expect} from 'vitest';
import {eventConfirmation,eventReservations,eventConflicts,type RestaurantEvent} from '@/lib/domain/events';
import {restaurantAt,restaurantParts} from '@/lib/domain/restaurant-time';
import {atRiskBookings,swapSuggestions,visitRecommendations} from '@/lib/domain/visit-time';
import {availableSlots} from '@/lib/domain/slots';
import {defaultSettings} from '@/lib/data/defaults';
import {buildDemoState} from '@/lib/data/demo-seed';
import type {Reservation} from '@/lib/domain/types';
const day='2027-01-15',at=(minutes:number)=>restaurantAt(day,minutes,'Asia/Yerevan').toISOString();
const seed=buildDemoState(new Date('2027-01-01T08:00:00Z')),table=seed.tables[0]!;
const booking={...defaultSettings('r').booking,turnTimes:[],defaultTurnMinutes:120,bookingWindowDays:60,minNoticeMinutes:0,clearingMinutes:15,minimumVisitMinutes:60};
const event:RestaurantEvent={id:'e',restaurantId:'r',name:'Party',start:at(19*60),end:at(22*60),partySize:10,scope:'restaurant',tableIds:[],status:'confirmed',source:'phone',contactName:'Anna',phone:'',notes:'',createdAt:'',token:''};
const visit=(id:string,start:number,end:number,ids=[table.id]):Reservation=>({id,restaurantId:'r',guestId:null,partySize:2,start:at(start),end:at(end),tableIds:ids,status:'confirmed',source:'phone',notifyChannel:'sms',occasion:null,requests:null,manageToken:'',guestConfirmed:false,spendAmd:null,createdAt:'',createdBy:''});
describe('events',()=>{
 it('supports manual, auto and party-size approval with an inclusive threshold',()=>{expect(eventConfirmation(2,booking)).toBe('pending');expect(eventConfirmation(200,{...booking,eventConfirmation:'auto'})).toBe('confirmed');expect(eventConfirmation(12,{...booking,eventConfirmation:'party_size',eventAutoConfirmMax:12})).toBe('confirmed');expect(eventConfirmation(13,{...booking,eventConfirmation:'party_size',eventAutoConfirmMax:12})).toBe('pending');});
 it('blocks all current tables for a whole-restaurant event, including added tables',()=>{expect(eventReservations([event],seed.tables)[0]?.tableIds).toEqual(seed.tables.map(t=>t.id));expect(eventReservations([event],[...seed.tables,{...table,id:'new'}])[0]?.tableIds).toContain('new');});
 it('only blocks selected groups and releases cancelled/pending events',()=>{expect(eventReservations([{...event,scope:'tables',tableIds:[table.id]}],seed.tables)[0]?.tableIds).toEqual([table.id]);expect(eventReservations([{...event,status:'pending'},{...event,status:'cancelled'}],seed.tables)).toEqual([]);});
 it('rejects overlapping event approval but accepts adjacent intervals',()=>{expect(eventConflicts(event,[visit('a',18*60,20*60)])).toBe(true);expect(eventConflicts(event,[visit('a',17*60,19*60)])).toBe(false);});
});
describe('shorter slots',()=>{
 const input={day,partySize:2,now:new Date('2027-01-01T08:00:00Z'),shifts:[{id:'s',restaurantId:'r',name:{en:'',am:'',ru:''},weekdays:[0,1,2,3,4,5,6],start:'18:00',lastSeating:'18:00',end:'23:00',intervalMinutes:15,maxCoversPerSlot:null}],specialDays:[],booking,tables:[{...table,minSeats:1,maxSeats:4,onlineBookable:true}],combinations:[],reservations:[visit('next',19*60+15,21*60)],onlineOnly:true,timezone:'Asia/Yerevan'};
 it('does not offer a short gap when disabled',()=>expect(availableSlots(input)).toEqual([]));
 it('offers a 60-minute visit before the next booking with a 15-minute buffer',()=>expect(availableSlots({...input,booking:{...booking,shortVisitsEnabled:true}})[0]).toMatchObject({time:'18:00',durationMinutes:60,short:true,departure:at(19*60)}));
 it('rejects gaps below the minimum',()=>expect(availableSlots({...input,booking:{...booking,shortVisitsEnabled:true,minimumVisitMinutes:65}})).toEqual([]));
 it('prefers the full duration on another suitable free table',()=>expect(availableSlots({...input,tables:[...input.tables,{...input.tables[0]!,id:'free'}],booking:{...booking,shortVisitsEnabled:true}})[0]).toMatchObject({durationMinutes:120,short:false}));
 it('rejects a full visit overlapping a dated closure',()=>expect(availableSlots({...input,reservations:[],specialDays:[{id:'closed',date:day,closed:false,note:'',closedPeriods:[{start:'19:00',end:'20:00'}]}]})).toEqual([]));
 it('enforces the booking-window cutoff',()=>expect(availableSlots({...input,reservations:[],booking:{...booking,bookingWindowDays:1}})).toEqual([]));
});
describe('live timing',()=>{
 it('warns about all next bookings sharing assigned tables',()=>expect(atRiskBookings(visit('current',18*60,19*60),at(20*60),[visit('next',19*60+30,21*60),visit('other',19*60,20*60,['other'])]).map(r=>r.id)).toEqual(['next']));
 it('suggests only suitable tables free for the whole next visit, not clearing tables',()=>{const next=visit('next',19*60,21*60),tables=[{...table,id:'a',maxSeats:4},{...table,id:'b',maxSeats:4},{...table,id:'c',maxSeats:4}];expect(swapSuggestions(next,[visit('busy',20*60,22*60,['b'])],tables,[],[{tableId:'c',status:'clearing',since:''}])).toEqual([['a']]);});
 it('withholds recommendations until five valid observed visits exist',()=>{const rows=Array.from({length:5},(_,i)=>({...visit(`r${i}`,18*60,20*60),status:'completed' as const,seatedAt:at(18*60),leftAt:at(19*60+30)}));expect(visitRecommendations(rows.slice(0,4),'Asia/Yerevan')).toEqual([]);expect(visitRecommendations(rows,'Asia/Yerevan')[0]).toMatchObject({minutes:90,samples:5});expect(visitRecommendations(rows.map(r=>({...r,leftAt:at(18*60+5)})),'Asia/Yerevan')).toEqual([]);});
 it('round trips restaurant times independent of device time zone and rejects nonexistent DST times',()=>{expect(at(18*60)).toBe('2027-01-15T14:00:00.000Z');expect(restaurantParts(at(18*60),'Asia/Yerevan')).toEqual({day,minutes:18*60});expect(()=>restaurantAt('2027-03-14',150,'America/New_York')).toThrow('closed');});
});
