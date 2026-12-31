import type { GuestNote, L10n, Reservation, WaitlistEntry } from './types';
export type SharingPolicy={notes:boolean;labels:boolean;incidents:boolean};
export type RestaurantGroup={id:string;name:string;sharing:SharingPolicy;hasBranches?:boolean;belongsToGroup?:boolean;restaurantIds?:string[]};
export type GroupSetup={name:string;hasBranches:boolean;belongsToGroup:boolean;restaurantIds:string[]};
export function groupActive(group:RestaurantGroup|null|undefined){return !!group && (group.hasBranches!==false || group.belongsToGroup===true);}
export function recognitionLabels(guest:GroupGuest|undefined,group:RestaurantGroup|null|undefined):('multi_branch'|'group_guest')[]{
 if(!groupActive(group)||!group?.sharing.labels||new Set(guest?.branches.filter(b=>b.visits>0).map(b=>b.restaurantId)).size<2)return [];
 return [...(group?.hasBranches!==false?['multi_branch' as const]:[]),...(group?.belongsToGroup===true?['group_guest' as const]:[])];
}
export type Branch={id:string;name:L10n;role:'owner'|'manager'|'host';groupId:string|null};
export type GroupGuest={phone:string;name:string;branches:{restaurantId:string;name:L10n;visits:number;lastVisit:string|null;vip:boolean;notes:GuestNote[];labels:string[];incidents:string[]}[]};
export type MenuItem={id:string;restaurantId:string;name:L10n;category:string;priceAmd:number;available:boolean};
export type EventOffer={start?:string;end?:string;id:string;restaurantId:string;eventId:string;name:L10n;kind:'ticket'|'minimum_spend';priceAmd:number;capacity:number;published:boolean;sold:number};
export type PaymentRequest={id:string;restaurantId:string;eventId:string|null;reservationId:string|null;token:string;amountAmd:number;provider:'idram'|'telcell'|'card';status:'pending'|'paid'|'refund_due'|'refunded';refundDeadline:string|null;perGuest:boolean;guestCount:number;createdAt:string;preorder:{menuItemId:string;name:string;quantity:number;priceAmd:number}[]};
export type PublicPayment={restaurantName:L10n;request:Omit<PaymentRequest,'restaurantId'|'reservationId'|'eventId'>;menu:MenuItem[]};
export type PublicWaitlist={restaurantName:L10n;slug:string;entry:Pick<WaitlistEntry,'partySize'|'status'|'notifiedAt'>;position:number;estimatedMinutes:number};
export type PublicWaitlistInput={name:string;phone:string;partySize:number;zoneId:string|null;channel:'sms'|'whatsapp'};
export function waitEstimate(entry:WaitlistEntry,queue:readonly WaitlistEntry[],visits:readonly Reservation[],now:Date,defaultMinutes:number){
 const waiting=queue.filter(w=>w.status==='waiting').sort((a,b)=>a.addedAt.localeCompare(b.addedAt)||a.id.localeCompare(b.id));
 const index=waiting.findIndex(w=>w.id===entry.id),active=visits.filter(r=>r.status==='seated').map(r=>Math.max(0,(Date.parse(r.expectedEnd??r.end)-now.getTime())/60000)).sort((a,b)=>a-b);
 const position=index<0?0:index+1,cycles=Math.floor(Math.max(0,index)/Math.max(1,active.length));
 return {position,estimatedMinutes:entry.status!=='waiting'||entry.notifiedAt?0:Math.round((active[0]??entry.quotedMinutes)+cycles*defaultMinutes)};
}
export function filterShared<T extends {notes:unknown[];labels:unknown[];incidents:unknown[]}>(row:T,policy:SharingPolicy):T{return {...row,notes:policy.notes?row.notes:[],labels:policy.labels?row.labels:[],incidents:policy.incidents?row.incidents:[]};}
export function offerAvailable(offer:Pick<EventOffer,'capacity'|'sold'|'published'>,party:number){return offer.published&&Number.isInteger(party)&&party>0&&offer.sold+party<=offer.capacity;}
export function refundable(request:Pick<PaymentRequest,'status'|'refundDeadline'>,now:Date){return request.status==='paid'&&!!request.refundDeadline&&now.getTime()<=Date.parse(request.refundDeadline);}
