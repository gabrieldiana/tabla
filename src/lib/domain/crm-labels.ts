import type { GuestTag } from './types';
export const SUGGESTED_GUEST_LABELS: Pick<GuestTag,'name'|'category'|'color'>[] = [
 {name:{en:'Nut allergy',am:'Ալերգիա ընկույզից',ru:'Аллергия на орехи'},category:'dietary',color:'red'},
 {name:{en:'Vegan',am:'Վեգան',ru:'Веган'},category:'dietary',color:'red'},
 {name:{en:'Gluten-free',am:'Առանց սնձանի',ru:'Без глютена'},category:'dietary',color:'red'},
 {name:{en:'Prefers terrace',am:'Նախընտրում է տեռասը',ru:'Предпочитает террасу'},category:'preference',color:'neutral'},
 {name:{en:'Window table',am:'Պատուհանի մոտ սեղան',ru:'Стол у окна'},category:'preference',color:'neutral'},
 {name:{en:'Loves dry Areni wine',am:'Սիրում է չոր Արենի գինի',ru:'Любит сухое вино Арени'},category:'preference',color:'blue'},
 {name:{en:'VIP',am:'VIP',ru:'VIP'},category:'status',color:'blue'},
 {name:{en:'Influencer',am:'Ինֆլյուենսեր',ru:'Инфлюенсер'},category:'status',color:'blue'},
];
