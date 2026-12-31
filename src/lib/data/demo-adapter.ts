import {groupActive} from '@/lib/domain/restaurant-growth';
import { noShowRisk, entryChannel } from "@/lib/domain/growth-analytics";
import { waitEstimate, offerAvailable, refundable } from "@/lib/domain/restaurant-growth";
import { eventConfirmation, eventConflicts, eventReservations, type EventInput } from "@/lib/domain/events";
import { effectiveVisits } from "@/lib/domain/visit-time";
import { restaurantAt, restaurantParts } from "@/lib/domain/restaurant-time";
import { SUGGESTED_GUEST_LABELS } from "@/lib/domain/crm-labels";
import { INCIDENT_LABELS, validateIncident, type Incident, type IncidentInput } from "@/lib/domain/incidents";
import { DEFAULT_REVIEW_ALERTS, needsReviewAction } from "@/lib/domain/review-actions";
import { defaultCampaigns, validateCampaign } from "@/lib/domain/campaigns";
import { mergeGuestIdentity } from "@/lib/domain/guest-merge";
import { normalizeAutoLabelRules, withSpendRanks } from "@/lib/domain/auto-labels";
import { labelAvailable, matchingLabel } from "@/lib/domain/guest-labels";
import { requireTablaAdmin, validateHqRestaurant } from "@/lib/domain/hq";
// Demo backend: keeps the sample restaurant in this browser (localStorage) so every screen
// works before your own Supabase is connected. Same contract as supabase-adapter.ts.
import type {
  Guest,
  GuestAccount,
  Review,
  ReviewInput,
  GuestTag,
  Lang,
  OutboxMessage,
  Reservation,
  Restaurant,
  RestaurantSettings,
  Session,
  TemplateKind,
  WaitlistEntry,
} from "@/lib/domain/types";
import { assignTables, tablesFree } from "@/lib/domain/table-assign";
import { turnTimeFor } from "@/lib/domain/turn-time";
import { addMinutes, atMinutes, dateKey, hmToMinutes } from "@/lib/domain/time";
import { availableSlots } from "@/lib/domain/slots";
import { coversFit, seatingOf, usesTables } from "@/lib/domain/seating";
import { planReservationMessages } from "@/lib/domain/reminders";
import { renderTemplate, templateBody } from "@/lib/domain/templates";
import { findGuestByPhone, guestStats } from "@/lib/domain/guests";
import { normalizePhone } from "@/lib/domain/phone";
import { isBookingSlug } from "@/lib/domain/booking-link";
import { registrationProblems, slugFromName, uniqueSlug } from "@/lib/domain/registration";
import { closureOverlaps, weeklyOpeningHours } from "@/lib/domain/opening-hours";
import { nextToNotify, splitName, waitlistOrder, waitlistProblem } from "@/lib/domain/waitlist";
import { normalizeGuestNotification } from "@/lib/domain/guest-notifications";
import { normalizeReview, reviewRequestAt, reviewState, shouldRequestReview } from "@/lib/domain/reviews";
import { BookingError, type Repository, type GuestContact, type NewReservation, type WaitlistInput } from "./repository";
import { buildDemoState, DEMO_RESTAURANT_ID, DEMO_VERSION, demoFloorElements, makeToken, refreshDemoWaitlist, seedNoteLabels, seedReviews, seedSeatedExample, sampleGoogleReviews, type DemoState } from "./demo-seed";
import { DEFAULT_TEMPLATES, defaultSettings } from "./defaults";
import { fileToStoredUrl } from "./files";

const KEY = "tabla-demo-state";
let state: DemoState | null = null;

function load(): DemoState {
  if (state) return state;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.version === DEMO_VERSION) {
        state = parsed;
        seedSeatedExample(parsed, new Date());
        // Upgrade saved split schedules without replacing restaurants, bookings or edits.
        for (const [restaurantId, settings] of Object.entries(parsed.settings)) {
          settings.shifts = weeklyOpeningHours(settings.shifts, restaurantId, () => crypto.randomUUID())
            .filter((shift) => shift.weekdays.length > 0);
          // New message kinds (such as "table ready") get their default text.
          for (const t of DEFAULT_TEMPLATES) if (!settings.templates.some((x) => x.kind === t.kind)) settings.templates.push(t);
        }
        // Waitlist entries saved before zones, tables and messages existed.
        parsed.waitlist = parsed.waitlist.map((w) => {
          const old: Partial<DemoState["waitlist"][number]> = w;
          return { ...w, guestId: old.guestId ?? null, zoneId: old.zoneId ?? null, tableId: old.tableId ?? null, notes: old.notes ?? null, autoNotify: old.autoNotify ?? false, notifyChannel: old.notifyChannel ?? "whatsapp", notifiedAt: old.notifiedAt ?? null, reservationId: old.reservationId ?? null };
        });
        refreshDemoWaitlist(parsed, new Date());
        persist();
        if (parsed.session && parsed.session.userId !== "u-tabla-admin") parsed.session.platformAdmin = false;
        if (!parsed.reviews) {
          seedReviews(parsed, new Date());
          persist();
        }
        if (!parsed.noteLabelsSeeded) {
          seedNoteLabels(parsed);
          persist();
        }
        if (!parsed.elements) {
          parsed.elements = demoFloorElements();
          persist();
        }
        return parsed;
      }
    }
  } catch {
    // corrupted or unavailable storage: rebuild below
  }
  state = buildDemoState(new Date());
  persist();
  return state;
}

function persist() {
  if (!state) return;
  syncCrm(state);
  syncGrowth(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("[Tabla demo] could not save to this browser's storage", e);
  }
}

function syncCrm(s: DemoState) {
 s.incidents ??= []; s.reviewActions ??= []; s.campaigns ??= [];
 // Every restaurant, including one created from scratch, starts with the same retention
 // workflows and incident labels as the database trigger restaurant_crm_defaults().
 s.crmDefaults ??= s.restaurants.filter((r) => s.campaigns?.some((c) => c.restaurantId === r.id)).map((r) => r.id);
 for (const rest of s.restaurants) {
  if (s.crmDefaults.includes(rest.id)) continue;
  s.campaigns.push(...defaultCampaigns(rest.id));
  INCIDENT_LABELS.forEach((label,i) => { if (!s.tags.some(t => t.restaurantId===rest.id && t.category==='incident' && t.name.en===label.name.en)) s.tags.push({id:`incident-label-${i}-${rest.id}`,restaurantId:rest.id,name:label.name,category:'incident',color:'red'}); });
  s.crmDefaults.push(rest.id);
 }
 if (!s.crmSeeded) {
  // Sample labels belong to the demo restaurant only; new restaurants create their own.
  for(const [j,label] of SUGGESTED_GUEST_LABELS.entries()) if(!s.tags.some(t=>t.restaurantId===DEMO_RESTAURANT_ID&&t.name.en===label.name.en)) s.tags.push({...label,id:`crm-label-${j}-${DEMO_RESTAURANT_ID}`,restaurantId:DEMO_RESTAURANT_ID});
  const guests=s.guests.filter(g=>g.restaurantId===DEMO_RESTAURANT_ID);
  const g=guests.find(g=>s.reservations.some(r=>r.guestId===g.id && r.status==='confirmed'));
  if(g) g.tagIds.push(`incident-label-2-${g.restaurantId}`);
  s.crmSeeded=true;
 }
 for(const g of s.guests) for(const tag of s.tags.filter(t=>t.category==='incident'&&t.restaurantId===g.restaurantId&&g.tagIds.includes(t.id))) {
  if(s.incidents.some(i=>i.guestId===g.id&&i.tagId===tag.id))continue;
  const r=s.reservations.filter(r=>r.guestId===g.id&&['seated','completed'].includes(r.status)).sort((a,b)=>b.start.localeCompare(a.start))[0];
  s.incidents.push({id:crypto.randomUUID(),restaurantId:g.restaurantId,guestId:g.id,reservationId:r?.id??null,tableIds:r?.tableIds??[],tagId:tag.id,type:tag.name.en,description:tag.name.en,severity:tag.name.en==='Allergy missed'?'high':'medium',status:'open',resolution:'',author:s.session?.name??'Tabla',createdAt:new Date().toISOString(),resolvedAt:null});
 }
 for(const r of s.reviews??[]) if(needsReviewAction(r,s.settings[r.restaurantId]?.reviewAlerts?.threshold??3)&&!s.reviewActions.some(a=>a.reviewId===r.id)) s.reviewActions.push({id:crypto.randomUUID(),restaurantId:r.restaurantId,guestId:r.guestId,reviewId:r.id,status:'todo',note:'',handledBy:'',read:false,createdAt:r.createdAt});
}

function syncGrowth(s:DemoState) {
 if(s.growthSeeded)return;s.growthSeeded=true;
 const original=s.restaurants.find(r=>r.id===DEMO_RESTAURANT_ID);if(!original)return;
 const id='rest-areni-branch',groupId='group-areni';original.groupId=groupId;
 s.groups??=[];s.groups.push({id:groupId,name:'Areni House',sharing:{notes:false,labels:false,incidents:false}});
 s.restaurants.push({...structuredClone(original),id,slug:'areni-house-north',name:{en:'Areni House · North',am:'Արենի Հաուս · Հյուսիս',ru:'Арени Хаус · Север'},photoUrls:[]});
 s.settings[id]=structuredClone(s.settings[DEMO_RESTAURANT_ID]??defaultSettings(id));
 for(const shift of s.settings[id]!.shifts)shift.restaurantId=id;
 const zoneIds=new Map<string,string>();for(const z of s.zones.filter(z=>z.restaurantId===DEMO_RESTAURANT_ID)){zoneIds.set(z.id,`${z.id}-north`);s.zones.push({...z,id:`${z.id}-north`,restaurantId:id});}
 for(const t of s.tables.filter(t=>t.restaurantId===DEMO_RESTAURANT_ID))s.tables.push({...t,id:`${t.id}-north`,restaurantId:id,zoneId:zoneIds.get(t.zoneId)??''});
 for(const g of s.guests.filter(g=>g.restaurantId===DEMO_RESTAURANT_ID).slice(0,8)){const copy={...structuredClone(g),id:`${g.id}-north`,restaurantId:id,tagIds:[]};s.guests.push(copy);for(const r of s.reservations.filter(r=>r.guestId===g.id&&r.status==='completed').slice(0,2))s.reservations.push({...r,id:`${r.id}-north`,restaurantId:id,guestId:copy.id,tableIds:r.tableIds.map(t=>`${t}-north`),manageToken:makeToken(Math.random)});}
 for(const [i,r] of s.reservations.entries())r.entryChannel=r.source==='online'?(['instagram','google_maps','website','facebook','other'] as const)[i%5]??'other':r.source;
 s.menuItems??=[];s.menuItems.push({id:'menu-wine',restaurantId:DEMO_RESTAURANT_ID,name:{en:'Areni red wine',am:'Արենի կարմիր գինի',ru:'Красное вино Арени'},category:'Wine',priceAmd:8500,available:true},{id:'menu-starter',restaurantId:DEMO_RESTAURANT_ID,name:{en:'Shared starter platter',am:'Ընդհանուր նախուտեստի ափսե',ru:'Ассорти закусок'},category:'Starters',priceAmd:6500,available:true});
}

const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const rid = () => load().session?.restaurantId ?? DEMO_RESTAURANT_ID;
const restaurantOf = (id: string) => {
  const r = load().restaurants.find((x) => x.id === id);
  if (!r) throw new BookingError("not_found");
  return r;
};
const settingsOf = (id: string): RestaurantSettings => {
  const s = load().settings;
  if (!s[id]) s[id] = defaultSettings(id);
  return s[id] as RestaurantSettings;
};

function localeOf(lang: Lang) {
  return lang === "am" ? "hy-AM" : lang === "ru" ? "ru-RU" : "en-GB";
}

const origin = () => (typeof window !== "undefined" ? window.location.origin : "");

function queueMessage(r: Reservation, guest: Guest, kind: TemplateKind, sendAt: Date, channel = r.notifyChannel, link = `${origin()}/m/${r.manageToken}`) {
  const s = load();
  const rest = restaurantOf(r.restaurantId);
  const st = settingsOf(r.restaurantId);
  const start = new Date(r.start);
  const body = renderTemplate(templateBody(st.templates, kind, guest.language), {
    name: guest.firstName,
    restaurant: rest.name[guest.language],
    date: start.toLocaleDateString(localeOf(guest.language), { day: "numeric", month: "long" }),
    time: start.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
    party: r.partySize,
    link,
  });
  const due = sendAt.getTime() <= Date.now();
  const msg: OutboxMessage & { restaurantId: string } = {
    restaurantId: r.restaurantId,
    id: uid("m"),
    reservationId: r.id,
    guestId: guest.id,
    channel,
    kind,
    sendAt: sendAt.toISOString(),
    // Nothing is really sent in the demo; "sent" shows what your provider would do.
    status: due ? "sent" : "scheduled",
    body,
    reply: null,
  };
  s.outbox.push(msg);
}

/** After a completed visit: one private review link, sent by the channel the booking used. */
function queueReviewRequest(r: Reservation) {
  const s = load();
  const guest = s.guests.find((g) => g.id === r.guestId);
  const st = settingsOf(r.restaurantId);
  syncCrm(s);
  const campaign=s.campaigns?.find(c=>c.restaurantId===r.restaurantId&&c.kind==="thankyou");
  const auto = campaign ? {enabled:campaign.enabled,days:0} : st.automations.find((a) => a.kind === "post_visit");
  if (!guest || !auto || !shouldRequestReview(r, guest, auto.enabled, st.notifications.channels)) return;
  const links = s.reviewLinks ?? (s.reviewLinks = []);
  if (links.some((x) => x.reservationId === r.id) || (s.reviews ?? []).some((x) => x.reservationId === r.id)) return;
  const token = `rv${makeToken(Math.random)}`;
  links.push({ token, reservationId: r.id, createdAt: new Date().toISOString() });
  queueMessage(r, guest, "review", campaign ? new Date(Date.parse(r.leftAt??r.end)+campaign.offset*3_600_000) : reviewRequestAt(r.leftAt??r.end, auto.days), r.notifyChannel, `${origin()}/r/${token}`);
  if(campaign){const m=s.outbox[s.outbox.length-1];if(m)m.body=campaign.body[guest.language].replaceAll("{name}",guest.firstName).replaceAll("{restaurant}",restaurantOf(r.restaurantId).name[guest.language]).replaceAll("{perk}",campaign.perk[guest.language]).replaceAll("{link}",`${origin()}/r/${token}`);}
}

function saveReview(r: Reservation, input: ReviewInput, via: Review["via"]) {
  const s = load();
  const clean = normalizeReview(input);
  if (!clean) throw new BookingError("invalid_review");
  const reviews = s.reviews ?? (s.reviews = []);
  if (reviewState(r, reviews.some((x) => x.reservationId === r.id), new Date()) !== "open") throw new BookingError("review_closed");
  const guest = s.guests.find((g) => g.id === r.guestId);
  if (!r.guestId) throw new BookingError("not_found");
  reviews.push({ ...clean, id: uid("rev"), restaurantId: r.restaurantId, reservationId: r.id, guestId: r.guestId, language: guest?.language ?? "am", via, createdAt: new Date().toISOString() });
  // Reviewed before the request went out? Then the request is no longer needed.
  s.outbox.forEach((m) => {
    if (m.reservationId === r.id && m.kind === "review" && m.status === "scheduled") m.status = "skipped";
  });
  persist();
}

const guestAccount = (): GuestAccount | null => {
  const s = load();
  const id = s.guestSession?.accountId;
  return (id && (s.guestAccounts ?? []).find((a) => a.id === id)) || null;
};
const requireGuest = (): GuestAccount => {
  const a = guestAccount();
  if (!a) throw new BookingError("not_found");
  return a;
};
/** Every booking at any restaurant made with this phone number. */
const myReservations = (phone: string) => {
  const s = load();
  const ids = new Set(s.guests.filter((g) => g.phone === phone).map((g) => g.id));
  return s.reservations.filter((r) => r.guestId !== null && ids.has(r.guestId));
};

function upsertGuestByContact(restaurantId: string, c: GuestContact, source: Guest["source"], nameOptional = false): Guest {
  const s = load();
  const scoped = s.guests.filter((g) => g.restaurantId === restaurantId);
  if (c.guestId) {
    const g = scoped.find((x) => x.id === c.guestId);
    if (g) return g;
  }
  const phone = c.phone.trim() ? normalizePhone(c.phone) : null;
  if (c.phone.trim() && !phone) throw new BookingError("invalid_phone");
  if (phone) {
    const existing = findGuestByPhone(scoped, phone);
    if (existing) {
      // Fill in what we didn't know yet; never overwrite what the host saved.
      if (!existing.email && c.email) existing.email = c.email;
      if (c.marketingConsent) existing.marketingConsent = true;
      return existing;
    }
  }
  if (!nameOptional && !c.firstName.trim()) throw new BookingError("invalid_name");
  const guest: Guest = {
    id: uid("g"),
    restaurantId,
    phone: phone ?? "",
    firstName: c.firstName.trim(),
    lastName: c.lastName.trim(),
    email: c.email?.trim() || null,
    language: c.language ?? "am",
    birthday: null,
    anniversary: null,
    marketingConsent: c.marketingConsent ?? false,
    preferredChannel: "whatsapp",
    source,
    tagIds: [],
    createdAt: new Date().toISOString(),
  };
  s.guests.push(guest);
  return guest;
}

function inventory(restaurantId: string): Reservation[] {
  const s=load(), tables=s.tables.filter(t=>t.restaurantId===restaurantId);
  return [...effectiveVisits(s.reservations.filter(r=>r.restaurantId===restaurantId)),...eventReservations((s.events??[]).filter(e=>e.restaurantId===restaurantId),tables,seatingOf(settingsOf(restaurantId).booking).totalSeats)];
}
function finishVisit(r: Reservation, status: "available"|"clearing") {
  r.status="completed"; if(r.seatedAt || Date.parse(r.end)>Date.now()){r.leftAt=new Date().toISOString(); r.expectedEnd=r.leftAt;}
  for(const id of r.tableIds) {setLive(r.restaurantId,id,status);if(status==="available"||status==="clearing")autoNotifyWaitlist(r.restaurantId,id);}
  queueReviewRequest(r);
}
function saveRestaurantEvent(restaurantId: string, input: EventInput, id?: string) {
 const s=load(), existing=(s.events??[]).find(e=>e.id===id&&e.restaurantId===restaurantId);
 if(id&&!existing)throw new BookingError("not_found");
 if(!input.name.trim() || input.name.length>120 || input.notes.length>2000 || input.partySize<1 || input.partySize>200 || !Number.isFinite(Date.parse(input.start)) || Date.parse(input.end)<=Date.parse(input.start))throw new BookingError("invalid_name");
 if(!['pending','confirmed','declined','cancelled','completed'].includes(input.status))throw new BookingError("forbidden");
 const tables=s.tables.filter(t=>t.restaurantId===restaurantId);
 if(input.scope==='tables' && (!input.tableIds.length || new Set(input.tableIds).size!==input.tableIds.length || input.tableIds.some(id=>!tables.some(t=>t.id===id))))throw new BookingError("no_table");
 const event={...input,id:id??uid('event'),restaurantId,createdAt:existing?.createdAt??new Date().toISOString(),token:existing?.token??makeToken(Math.random)};
 if(event.status==='confirmed') {
  if(eventConflicts(event,inventory(restaurantId)))throw new BookingError("conflict");
  const capacity=event.scope==='restaurant' ? (tables.length ? tables.reduce((n,t)=>n+t.maxSeats,0) : seatingOf(settingsOf(restaurantId).booking).totalSeats) : tables.filter(t=>event.tableIds.includes(t.id)).reduce((n,t)=>n+t.maxSeats,0);
  if(event.partySize>capacity)throw new BookingError("too_large");
  const tz=restaurantOf(restaurantId).timezone, local=restaurantParts(event.start,tz), localEnd=restaurantParts(event.end,tz);
  const st=settingsOf(restaurantId);
  if(closureOverlaps(st.specialDays,atMinutes(local.day,local.minutes),atMinutes(localEnd.day,localEnd.minutes)))throw new BookingError("closed");
  // Same rule as the database: the event must fit inside one opening schedule on that day.
  const weekday=new Date(`${local.day}T12:00:00Z`).getUTCDay();
  if(local.day!==localEnd.day || !st.shifts.some(sh=>sh.weekdays.includes(weekday)&&local.minutes>=hmToMinutes(sh.start)&&localEnd.minutes<=hmToMinutes(sh.end)))throw new BookingError("closed");
 }
 if(event.status==='cancelled') {for(const p of s.paymentRequests??[])if(p.eventId===event.id&&refundable(p,new Date()))p.status='refund_due';s.offerBookings=(s.offerBookings??[]).filter(b=>!(s.offers??[]).some(o=>o.id===b.offerId&&o.eventId===event.id));}
 s.events??=[]; if(existing)s.events[s.events.indexOf(existing)]=event;else s.events.push(event);
 const language=restaurantOf(restaurantId).defaultLang;
 const statuses={pending:{en:'Pending approval',am:'Սպասում է հաստատման',ru:'Ожидает подтверждения'},confirmed:{en:'Confirmed',am:'Հաստատված',ru:'Подтверждено'},declined:{en:'Declined',am:'Մերժված',ru:'Отклонено'},cancelled:{en:'Cancelled',am:'Չեղարկված',ru:'Отменено'},completed:{en:'Completed',am:'Ավարտված',ru:'Завершено'}};
 if(input.phone)s.outbox.push({id:uid('msg'),restaurantId,reservationId:null,guestId:'',kind:event.status==='cancelled'?'cancellation':'confirmation',channel:'sms',body:`${event.name}: ${statuses[event.status][language]}`,sendAt:new Date().toISOString(),status:'scheduled',reply:null});
 persist();return event;
}
function insertReservation(restaurantId: string, input: NewReservation, createdBy: string): Reservation {
  const s = load();
  const st = settingsOf(restaurantId);
  const start = new Date(input.start);
  const duration = input.durationMinutes ?? turnTimeFor(input.partySize, st.booking.turnTimes, st.booking.defaultTurnMinutes);
  const end = addMinutes(start, duration);
  const localStart=restaurantParts(start,restaurantOf(restaurantId).timezone), localEnd=restaurantParts(end,restaurantOf(restaurantId).timezone);
  if (closureOverlaps(st.specialDays,atMinutes(localStart.day,localStart.minutes),atMinutes(localEnd.day,localEnd.minutes))) throw new BookingError("closed");
  const tables = s.tables.filter((t) => t.restaurantId === restaurantId);
  const combos = s.combinations.filter((c) => c.restaurantId === restaurantId);
  const clearing=input.source==="online"&&st.booking.shortVisitsEnabled?(st.booking.clearingMinutes??15):0;
  const existing = inventory(restaurantId).map(r=>({...r,start:addMinutes(new Date(r.start),-clearing).toISOString(),end:addMinutes(new Date(r.end),clearing).toISOString()}));
  const seating = seatingOf(st.booking);
  let tableIds = input.tableIds?.length ? input.tableIds : null;
  if (!usesTables(seating)) {
    // Cover-based seating: no tables, only total seats (and pacing for online bookings).
    if (!coversFit({ partySize: input.partySize, start, end, seating, reservations: existing, ignorePacing: input.source !== "online" }).ok) throw new BookingError("full");
    tableIds = [];
  } else if (tableIds) {
    if (!tablesFree(tableIds, existing, start, end)) throw new BookingError("conflict");
  } else {
    tableIds = assignTables({ partySize: input.partySize, start, end, tables, combinations: combos, reservations: existing, onlineOnly: input.source === "online" });
    if (!tableIds) throw new BookingError("no_table");
  }
  // Walk-ins may have partial details; empty details never create a profile.
  const anonymous = input.guest.anonymous || (!input.guest.guestId && ![input.guest.phone, input.guest.firstName, input.guest.lastName, input.guest.email ?? ""].some((v) => v.trim()));
  const guest = anonymous ? null : upsertGuestByContact(restaurantId, input.guest, input.source, true);
  if (input.source === "phone") {
    if (!guest || !normalizePhone(guest.phone)) throw new BookingError("invalid_phone");
    if (!guest.firstName.trim()) throw new BookingError("invalid_name");
  }
  if (guest && input.notifyChannel) guest.preferredChannel = input.notifyChannel;
  const r: Reservation = {
    id: uid("r"),
    restaurantId,
    guestId: guest?.id ?? null,
    partySize: input.partySize,
    start: start.toISOString(),
    end: end.toISOString(),
    status: input.status ?? "confirmed",
    source: input.source,
    entryChannel:input.source==="online"?"other":input.source,
    notifyChannel: input.notifyChannel,
    tableIds,
    occasion: input.occasion ?? null,
    requests: input.requests ?? null,
    manageToken: makeToken(Math.random),
    guestConfirmed: false,
    spendAmd: null,
    createdAt: new Date().toISOString(),
    createdBy,
    seatedAt: input.status === "seated" ? new Date().toISOString() : null,
    expectedEnd: input.status === "seated" ? end.toISOString() : null,
  };
  s.reservations.push(r);
  if (r.status === "seated") {
    for (const id of r.tableIds) setLive(restaurantId, id, "seated");
  }
  if (guest && (guest.phone || guest.email)) {
    for (const p of planReservationMessages(r, st.notifications, new Date())) queueMessage(r, guest, p.kind, p.sendAt, p.channel);
  }
  queueHighRisk(r);
  persist();
  return r;
}

function queueHighRisk(r:Reservation) {
 const s=load(),action=settingsOf(r.restaurantId).booking.highRiskAction??'off',g=s.guests.find(g=>g.id===r.guestId);
 if(r.status!=='confirmed'||r.riskActionQueuedAt||action==='off'||action==='deposit'||!g||noShowRisk(r,s.reservations).level!=='high'||!settingsOf(r.restaurantId).notifications.channels[r.notifyChannel])return;
 queueMessage(r,g,'reminder',new Date());const message=s.outbox.at(-1);if(!message)return;message.status='scheduled';r.riskActionQueuedAt=new Date().toISOString();
 if(action==='reconfirm'){r.riskReconfirmRequested=true;message.body+=` ${g.language==='am'?'Խնդրում ենք վերահաստատել այցը։':g.language==='ru'?'Пожалуйста, подтвердите визит ещё раз.':'Please reconfirm your visit.'} ${origin()}/m/${r.manageToken}`;}
}
function setLive(restaurantId: string, tableId: string, status: DemoState["live"][number]["status"]) {
  const s = load();
  s.live = s.live.filter((l) => !(l.restaurantId === restaurantId && l.tableId === tableId));
  if (status !== "available") s.live.push({ restaurantId, tableId, status, since: new Date().toISOString() });
}

type DemoWaitlistEntry = DemoState["waitlist"][number];

function waitlistEntry(id: string): DemoWaitlistEntry {
  const w = load().waitlist.find((x) => x.id === id && x.restaurantId === rid());
  if (!w) throw new BookingError("not_found");
  return w;
}

function checkWaitlistInput(restaurantId: string, input: WaitlistInput) {
  const problem = waitlistProblem(input);
  if (problem) throw new BookingError(problem);
  const s = load();
  if (input.zoneId && !s.zones.some((z) => z.id === input.zoneId && z.restaurantId === restaurantId)) throw new BookingError("not_found");
  if (input.tableId && !s.tables.some((t) => t.id === input.tableId && t.restaurantId === restaurantId)) throw new BookingError("not_found");
}

/** Guest profile by phone number (one per phone); null when no phone was given. */
function waitlistGuest(restaurantId: string, input: WaitlistInput): Guest | null {
  if (!input.guestId && !input.phone.trim()) return null;
  const guest = upsertGuestByContact(restaurantId, { ...(input.guestId ? { guestId: input.guestId } : {}), phone: input.phone, ...splitName(input.name) }, "walk_in");
  guest.preferredChannel = input.notifyChannel;
  return guest;
}

/** "Table ready" by WhatsApp or SMS. Nothing is really sent in the demo; the Messages log shows it. */
function sendWaitlistMessage(w: DemoWaitlistEntry) {
  const s = load();
  const guest = s.guests.find((g) => g.id === w.guestId) ?? (w.phone ? waitlistGuest(w.restaurantId, { name: w.name, partySize: w.partySize, quotedMinutes: w.quotedMinutes, zoneId: w.zoneId, tableId: w.tableId, notes: w.notes, autoNotify: w.autoNotify, notifyChannel: w.notifyChannel, phone: w.phone }) : null);
  if (!guest?.phone) throw new BookingError("phone_required");
  w.guestId = guest.id;
  const st = settingsOf(w.restaurantId);
  const rest = restaurantOf(w.restaurantId);
  const now = new Date();
  const body = renderTemplate(templateBody(st.templates, "waitlist_ready", guest.language) || templateBody(DEFAULT_TEMPLATES, "waitlist_ready", guest.language), {
    name: guest.firstName,
    restaurant: rest.name[guest.language],
    date: now.toLocaleDateString(localeOf(guest.language), { day: "numeric", month: "long" }),
    time: now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
    party: w.partySize,
    link: "",
  });
  s.outbox.push({ restaurantId: w.restaurantId, id: uid("m"), reservationId: null, guestId: guest.id, channel: w.notifyChannel, kind: "waitlist_ready", sendAt: now.toISOString(), status: "sent", body, reply: null });
  w.notifiedAt = now.toISOString();
}

/** A table became free: message the longest-waiting guest who fits it and asked to be told. */
function autoNotifyWaitlist(restaurantId: string, tableId: string) {
  const s = load();
  const table = s.tables.find((t) => t.id === tableId && t.restaurantId === restaurantId);
  if (!table) return;
  const st = settingsOf(restaurantId);
  const now = new Date();
  const entries = s.waitlist.filter((w) => w.restaurantId === restaurantId);
  const reservations = inventory(restaurantId);
  const live = s.live.filter((l) => l.restaurantId === restaurantId);
  const next = nextToNotify(table, entries, reservations, live, now, (party) => turnTimeFor(party, st.booking.turnTimes, st.booking.defaultTurnMinutes));
  if (next) sendWaitlistMessage(next);
}

const session = (): Session => {
  const s = load().session;
  if (!s) throw new Error("Not signed in");
  return s;
};

function logHq(action: string, restaurantId: string | null) {
  const s = load();
  s.hqActivity = [...(s.hqActivity ?? []), { id: crypto.randomUUID(), actor: s.session?.name ?? "", action, restaurantId, createdAt: new Date().toISOString() }];
}

export const demoRepository: Repository = {
  async createRestaurantGroup(name,restaurantIds) {requireTablaAdmin(load().session);if(!name.trim()||restaurantIds.length<2||new Set(restaurantIds).size!==restaurantIds.length)throw new BookingError("invalid_name");const rows=restaurantIds.map(id=>load().restaurants.find(r=>r.id===id&&!r.groupId));if(rows.some(r=>!r))throw new BookingError("conflict");const groupId=uid("group");(load().groups??=[]).push({id:groupId,name:name.trim(),sharing:{notes:false,labels:false,incidents:false}});rows.forEach(r=>{if(r)r.groupId=groupId;});persist();},
  async listBranches() {const s=load(),user=session();return s.restaurants.filter(r=>r.id===DEMO_RESTAURANT_ID||r.id==="rest-areni-branch"||!["rest-lavash","rest-dolma"].includes(r.id)).flatMap(r=>{const member=settingsOf(r.id).team.find(m=>m.email.toLowerCase()===user.email.toLowerCase());return member?[{id:r.id,name:r.name,role:member.role,groupId:r.groupId??null}]:[];});},
  async switchBranch(id) {const branch=(await demoRepository.listBranches()).find(b=>b.id===id);if(!branch)throw new BookingError('forbidden');const user=session();load().session={...user,restaurantId:id,role:branch.role};persist();return load().session!;},
  async getGroup() {session();const groupId=restaurantOf(rid()).groupId;const g=load().groups?.find(g=>g.id===groupId);return g?structuredClone({...g,restaurantIds:load().restaurants.filter(r=>r.groupId===g.id).map(r=>r.id)}):null;},
  async saveGroupSetup(setup) {
    const user=session(),s=load(),current=restaurantOf(rid()),existing=s.groups?.find(g=>g.id===current.groupId);
    if(user.role!=='owner')throw new BookingError('forbidden');
    const ids=[...new Set([current.id,...setup.restaurantIds])];
    if(ids.length!==new Set(setup.restaurantIds).size||setup.name.trim().length>120||((setup.hasBranches||setup.belongsToGroup)&&!setup.name.trim()))throw new BookingError('invalid_name');
    const affected=s.restaurants.filter(r=>ids.includes(r.id)||existing&&r.groupId===existing.id);
    if(ids.some(id=>!s.restaurants.some(r=>r.id===id))||affected.some(r=>!settingsOf(r.id).team.some(m=>m.email.toLowerCase()===user.email.toLowerCase()&&m.role==='owner')))throw new BookingError('forbidden');
    if(affected.some(r=>ids.includes(r.id)&&r.groupId&&r.groupId!==existing?.id))throw new BookingError('conflict');
    if(!existing&&!setup.hasBranches&&!setup.belongsToGroup)return;
    const g=existing??{id:uid('group'),name:setup.name.trim(),sharing:{notes:false,labels:false,incidents:false}};
    Object.assign(g,{name:setup.name.trim()||g.name,hasBranches:setup.hasBranches,belongsToGroup:setup.belongsToGroup});
    if(!existing)(s.groups??=[]).push(g);
    affected.forEach(r=>{r.groupId=ids.includes(r.id)?g.id:null;});persist();
  },
  async saveGroupSharing(sharing) {if(session().role!=='owner')throw new BookingError('forbidden');const g=load().groups?.find(g=>g.id===restaurantOf(rid()).groupId);if(!g)throw new BookingError('not_found');g.sharing={notes:sharing.notes===true,labels:sharing.labels===true,incidents:sharing.incidents===true};persist();},
  async listGroupGuests() {
    session();const s=load(),group=await demoRepository.getGroup();if(!groupActive(group)||!group)return [];
    const branches=s.restaurants.filter(r=>r.groupId===group.id),phones=new Set(s.guests.filter(g=>branches.some(b=>b.id===g.restaurantId)).map(g=>g.phone).filter(Boolean));
    return [...phones].map(phone=>{const guests=s.guests.filter(g=>g.phone===phone&&branches.some(b=>b.id===g.restaurantId)),first=guests[0];return {phone,name:`${first?.firstName??''} ${first?.lastName??''}`.trim(),branches:guests.map(g=>{const visits=s.reservations.filter(r=>r.guestId===g.id&&r.status==='completed');return {restaurantId:g.restaurantId,name:restaurantOf(g.restaurantId).name,visits:visits.length,lastVisit:visits.map(r=>r.start).sort().at(-1)??null,vip:group.sharing.labels&&s.tags.some(t=>g.tagIds.includes(t.id)&&t.name.en.toLowerCase()==='vip'),notes:group.sharing.notes?s.notes.filter(n=>n.guestId===g.id):[],labels:group.sharing.labels?s.tags.filter(t=>g.tagIds.includes(t.id)).map(t=>t.name[session().role==='owner'?'en':'am']):[],incidents:group.sharing.incidents?(s.incidents??[]).filter(i=>i.guestId===g.id).map(i=>i.description):[]};})};});
  },
  async listGroupReservations(from,to) {session();const group=await demoRepository.getGroup();if(!groupActive(group)||!group)return [];const ids=load().restaurants.filter(r=>r.groupId===group.id).map(r=>r.id);return structuredClone(load().reservations.filter(r=>ids.includes(r.restaurantId)&&r.start>=from&&r.start<to));},
  async listMenuItems() {session();return structuredClone((load().menuItems??[]).filter(m=>m.restaurantId===rid()));},
  async saveMenuItem(item) {if(session().role==='host')throw new BookingError('forbidden');if(!Object.values(item.name).some(v=>v.trim())||!Number.isFinite(item.priceAmd)||item.priceAmd<0)throw new BookingError('invalid_name');const s=load(),value={...item,restaurantId:rid()},old=s.menuItems?.find(m=>m.id===item.id&&m.restaurantId===rid());if(old)Object.assign(old,value);else(s.menuItems??=[]).push(value);persist();},
  async listEventOffers() {session();return structuredClone((load().offers??[]).filter(m=>m.restaurantId===rid()).map(o=>({...o,start:load().events?.find(e=>e.id===o.eventId)?.start??'',end:load().events?.find(e=>e.id===o.eventId)?.end??'',sold:(load().offerBookings??[]).filter(b=>b.offerId===o.id&&(!b.expiresAt||Date.parse(b.expiresAt)>Date.now())).reduce((n,b)=>n+b.party,0)})));},
  async saveEventOffer(offer) {if(session().role==='host')throw new BookingError('forbidden');const e=load().events?.find(e=>e.id===offer.eventId&&e.restaurantId===rid()&&e.status==='confirmed');if(!e)throw new BookingError('not_found');if(!Object.values(offer.name).some(v=>v.trim())||offer.priceAmd<0||!Number.isFinite(offer.priceAmd)||!Number.isInteger(offer.capacity)||offer.capacity<1||offer.capacity>e.partySize)throw new BookingError('too_large');const sold=(load().offerBookings??[]).filter(b=>b.offerId===offer.id&&(!b.expiresAt||Date.parse(b.expiresAt)>Date.now())).reduce((n,b)=>n+b.party,0);if(offer.capacity<sold)throw new BookingError('full');const other=(load().offers??[]).filter(o=>o.restaurantId===rid()&&o.eventId===e.id&&o.id!==offer.id&&o.published).reduce((n,o)=>n+o.capacity,0);if(offer.published&&other+offer.capacity>e.partySize)throw new BookingError('too_large');const value={...offer,restaurantId:rid(),sold},old=load().offers?.find(o=>o.id===offer.id&&o.restaurantId===rid());if(old)Object.assign(old,value);else(load().offers??=[]).push(value);persist();},
  async listPayments() {session();return structuredClone((load().paymentRequests??[]).filter(p=>p.restaurantId===rid()));},
  async createPayment(input) {session();if((!input.eventId&&!input.reservationId)||!Number.isFinite(input.amountAmd)||input.amountAmd<=0||input.guestCount<1)throw new BookingError('invalid_name');if(input.eventId&&!load().events?.some(e=>e.id===input.eventId&&e.restaurantId===rid()))throw new BookingError('not_found');if(input.reservationId&&!load().reservations.some(r=>r.id===input.reservationId&&r.restaurantId===rid()))throw new BookingError('not_found');const p={...input,id:uid('payment'),restaurantId:rid(),token:makeToken(Math.random),status:'pending' as const,createdAt:new Date().toISOString(),preorder:[]};(load().paymentRequests??=[]).push(p);persist();return p;},
  async getPublicPayment(token) {const p=load().paymentRequests?.find(p=>p.token===token);if(!p)return null;const {restaurantId:_r,reservationId:_b,eventId:_e,...request}=p;return {restaurantName:restaurantOf(p.restaurantId).name,request:structuredClone(request),menu:structuredClone((load().menuItems??[]).filter(m=>m.restaurantId===p.restaurantId&&m.available))};},
  async savePublicPreorder(token,items) {const p=load().paymentRequests?.find(p=>p.token===token);if(!p||p.status!=='pending')throw new BookingError('not_found');if(items.length>50||new Set(items.map(i=>i.menuItemId)).size!==items.length)throw new BookingError('invalid_name');const list=items.map(i=>{const m=load().menuItems?.find(m=>m.id===i.menuItemId&&m.restaurantId===p.restaurantId&&m.available);if(!m||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>100)throw new BookingError('invalid_name');return {menuItemId:m.id,name:m.name.en||m.name.am,priceAmd:m.priceAmd,quantity:i.quantity};});p.preorder=list;persist();},
  async getPublicOffers(slug) {const restaurant=load().restaurants.find(r=>r.slug===slug&&!r.suspended);if(!restaurant)return [];return (load().offers??[]).filter(o=>o.restaurantId===restaurant.id&&o.published&&load().events?.some(e=>e.id===o.eventId&&e.status==='confirmed'&&Date.parse(e.start)>Date.now())).map(o=>({...o,start:load().events?.find(e=>e.id===o.eventId)?.start??'',end:load().events?.find(e=>e.id===o.eventId)?.end??'',sold:(load().offerBookings??[]).filter(b=>b.offerId===o.id&&(!b.expiresAt||Date.parse(b.expiresAt)>Date.now())).reduce((n,b)=>n+b.party,0)}));},
  async reservePublicOffer(slug,offerId,party,name,phone) {const offer=(await demoRepository.getPublicOffers(slug)).find(o=>o.id===offerId);if(!offer||!offerAvailable(offer,party))throw new BookingError('full');if(!normalizePhone(phone))throw new BookingError('invalid_phone');if(name.trim().length<2)throw new BookingError('invalid_name');const token=makeToken(Math.random);(load().offerBookings??=[]).push({offerId,party,name,phone:normalizePhone(phone)??'',token,expiresAt:new Date(Date.now()+30*60000).toISOString()});const p={id:uid('payment'),restaurantId:offer.restaurantId,eventId:offer.eventId,reservationId:null,token,amountAmd:party*offer.priceAmd,provider:'idram' as const,status:'pending' as const,refundDeadline:null,perGuest:true,guestCount:party,createdAt:new Date().toISOString(),preorder:[]};(load().paymentRequests??=[]).push(p);persist();return {token};},
  async joinPublicWaitlist(slug,input) {const r=load().restaurants.find(r=>r.slug===slug&&!r.suspended);if(!r)throw new BookingError('not_found');if(!normalizePhone(input.phone))throw new BookingError('invalid_phone');const w:DemoWaitlistEntry={id:uid('wait'),restaurantId:r.id,name:input.name,phone:normalizePhone(input.phone),partySize:input.partySize,quotedMinutes:20,zoneId:input.zoneId,tableId:null,notes:null,autoNotify:true,notifyChannel:input.channel,guestId:null,addedAt:new Date().toISOString(),status:'waiting' as const,notifiedAt:null,reservationId:null,publicToken:makeToken(Math.random)};const {guestId:_g,...contact}=w;checkWaitlistInput(r.id,{...contact,phone:input.phone});const existing=load().waitlist.find(w=>w.restaurantId===r.id&&w.phone===normalizePhone(input.phone)&&w.status==='waiting');if(existing)throw new BookingError('conflict');w.guestId=waitlistGuest(r.id,{...contact,phone:input.phone})?.id??null;load().waitlist.push(w);persist();return {token:w.publicToken??""};},
  async getPublicWaitlist(token) {const w=load().waitlist.find(w=>w.publicToken===token);if(!w)return null;const r=restaurantOf(w.restaurantId);return {restaurantName:r.name,slug:r.slug,entry:{partySize:w.partySize,status:w.status,notifiedAt:w.notifiedAt},...waitEstimate(w,load().waitlist.filter(q=>q.restaurantId===r.id),inventory(r.id),new Date(),settingsOf(r.id).booking.defaultTurnMinutes)};},
  async leavePublicWaitlist(token) {const w=load().waitlist.find(w=>w.publicToken===token);if(!w)throw new BookingError('not_found');if(w.status==='waiting')w.status='left';persist();},
  async sendLapsedMessage(guestId,body) {session();const g=load().guests.find(g=>g.id===guestId&&g.restaurantId===rid());if(!g?.marketingConsent||!g.phone||!settingsOf(rid()).notifications.channels.whatsapp||!body.trim()||body.length>2000)throw new BookingError('forbidden');load().outbox.push({restaurantId:rid(),id:uid('msg'),guestId,reservationId:null,channel:'whatsapp',kind:'winback',body,sendAt:new Date().toISOString(),status:'scheduled',reply:null});persist();},
  async requestRiskAction(id) {session();const r=load().reservations.find(r=>r.id===id&&r.restaurantId===rid()&&r.status==='confirmed');if(!r)throw new BookingError('not_found');if(noShowRisk(r,load().reservations).level!=='high')throw new BookingError('forbidden');queueHighRisk(r);persist();},
  async listEvents() {return structuredClone((load().events??[]).filter(e=>e.restaurantId===rid()).sort((a,b)=>a.start.localeCompare(b.start)));},
  async saveEvent(input,id) {session();return saveRestaurantEvent(rid(),input,id);},
  async createPublicEvent(slug,input) {
    const restaurant=load().restaurants.find(r=>r.slug===slug&&!r.suspended);if(!restaurant)throw new BookingError('not_found');
    if(!normalizePhone(input.phone))throw new BookingError('invalid_phone');if(input.contactName.trim().length<2)throw new BookingError('invalid_name');
    if(Date.parse(input.start)<Date.now()+settingsOf(restaurant.id).booking.minNoticeMinutes*60000)throw new BookingError('past');
    if(Date.parse(input.start)>Date.now()+settingsOf(restaurant.id).booking.bookingWindowDays*86400000)throw new BookingError('closed');
    const status=eventConfirmation(input.partySize,settingsOf(restaurant.id).booking);
    saveRestaurantEvent(restaurant.id,{...input,phone:normalizePhone(input.phone)??'',notes:input.notes,tableIds:[],scope:'restaurant',source:'online',status});return {status};
  },
  async extendVisit(id,expectedEnd) {
    const r=load().reservations.find(r=>r.id===id&&r.restaurantId===rid());if(!r||r.status!=='seated')throw new BookingError('not_found');
    if(!Number.isFinite(Date.parse(expectedEnd))||Date.parse(expectedEnd)<=Date.now())throw new BookingError('past');
    if(!tablesFree(r.tableIds,inventory(r.restaurantId),new Date(r.start),addMinutes(new Date(expectedEnd),settingsOf(r.restaurantId).booking.clearingMinutes??15),r.id))throw new BookingError('conflict');
    r.expectedEnd=expectedEnd;persist();
  },
  mode: "demo",

  async listIncidents() { syncCrm(load()); return (load().incidents??[]).filter(i=>i.restaurantId===rid()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)); },
  async saveIncident(input, id) {
   const clean=validateIncident(input), s=load();
   // A null guest is an anonymous guest (for example a walk-in who gave no details).
   if(clean.guestId!==null&&!s.guests.some(g=>g.id===clean.guestId&&g.restaurantId===rid()))throw new BookingError('not_found');
   if(clean.reservationId&&!s.reservations.some(r=>r.id===clean.reservationId&&r.guestId===clean.guestId&&r.restaurantId===rid()))throw new BookingError('not_found');
   const old=s.incidents?.find(i=>i.id===id&&i.restaurantId===rid());
   if(id&&!old)throw new BookingError('not_found');
   const incident: Incident={...clean,id:old?.id??crypto.randomUUID(),restaurantId:rid(),author:session().name,createdAt:old?.createdAt??new Date().toISOString(),resolvedAt:clean.status==='resolved'?new Date().toISOString():null};
   if(old)Object.assign(old,incident);else(s.incidents??=[]).push(incident);
   persist();return incident;
  },
  async resolveIncident(id,resolution) { const i=load().incidents?.find(i=>i.id===id&&i.restaurantId===rid());if(!i)throw new BookingError('not_found');if(!resolution.trim())throw new BookingError('invalid_name');i.status='resolved';i.resolution=resolution.trim();i.resolvedAt=new Date().toISOString();persist(); },
  async listReviewActions() { syncCrm(load());return (load().reviewActions??[]).filter(a=>a.restaurantId===rid()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)); },
  async updateReviewAction(id,patch) { const a=load().reviewActions?.find(a=>a.id===id&&a.restaurantId===rid());if(!a)throw new BookingError('not_found');if(!['todo','contacted','resolved'].includes(patch.status)||patch.note.length>4000)throw new BookingError('invalid_name');Object.assign(a,patch,{handledBy:session().name});persist(); },
  async listCampaigns() { syncCrm(load());return (load().campaigns??[]).filter(c=>c.restaurantId===rid()); },
  async saveCampaign(c) { if(session().role==='host')throw new Error('Forbidden');validateCampaign(c);const s=load(),value={...c,restaurantId:rid()},old=s.campaigns?.find(x=>x.id===c.id&&x.restaurantId===rid());if(old)Object.assign(old,value);else(s.campaigns??=[]).push(value);persist(); },
  async mergeGuests(targetId,sourceId) {
   if(session().role==='host')throw new Error('Forbidden');if(targetId===sourceId)throw new BookingError('conflict');
   const s=load(),target=s.guests.find(g=>g.id===targetId&&g.restaurantId===rid()),source=s.guests.find(g=>g.id===sourceId&&g.restaurantId===rid());if(!target||!source)throw new BookingError('not_found');
   Object.assign(target,mergeGuestIdentity(target,source));
   for(const items of [s.reservations,s.notes,s.reviews??[],s.incidents??[],s.reviewActions??[],s.outbox,s.waitlist])for(const item of items)if(item.guestId===sourceId)item.guestId=targetId;
   for(const tag of s.tags)if(tag.guestId===sourceId)tag.guestId=targetId;
   s.guests=s.guests.filter(g=>g.id!==sourceId);persist();
  },
  async getSession() {
    return load().session;
  },
  async signIn(email) {
    const s = load();
    const wanted = email.trim().toLowerCase();
    // Restaurants registered from the business page sign in to their own restaurant.
    for (const r of s.restaurants) {
      if (r.id === DEMO_RESTAURANT_ID || r.id === "rest-areni-branch") continue;
      const owner = settingsOf(r.id).team.find((m) => m.email.toLowerCase() === wanted);
      if (owner) {
        s.session = { userId: owner.id, name: owner.name, email: owner.email, role: owner.role, restaurantId: r.id, platformAdmin: false };
        persist();
        return s.session;
      }
    }
    const member = settingsOf(DEMO_RESTAURANT_ID).team.find((m) => m.email.toLowerCase() === wanted);
    s.session = {
      userId: member?.id ?? "u-lilit",
      name: member?.name ?? "Lilit Avetisyan",
      email: member?.email ?? email,
      role: member?.role ?? "owner",
      restaurantId: DEMO_RESTAURANT_ID,
      platformAdmin: false,
    };
    persist();
    return s.session;
  },
  async signOut() {
    load().session = null;
    persist();
  },
  // The demo accepts any password, so there is nothing to store.
  async changePassword() {},
  async addTeamMember({ name, email, role }) {
    const settings = settingsOf(rid());
    const mail = email.trim().toLowerCase();
    if (settings.team.some((m) => m.email.toLowerCase() === mail)) throw new BookingError("email_taken");
    settings.team = [...settings.team, { id: uid("u"), name: name.trim(), email: mail, role }];
    persist();
  },
  async setTeamRole(id, role) {
    const settings = settingsOf(rid());
    settings.team = settings.team.map((m) => (m.id === id && m.role !== "owner" ? { ...m, role } : m));
    persist();
  },
  async removeTeamMember(id) {
    const settings = settingsOf(rid());
    settings.team = settings.team.filter((m) => m.id !== id || m.role === "owner");
    persist();
  },
  async registerRestaurant(input) {
    if (Object.keys(registrationProblems({ ...input, password2: input.password })).length) throw new BookingError("invalid_name");
    const s = load();
    const email = input.email.trim().toLowerCase();
    const emailUsed = s.restaurants.some((r) => settingsOf(r.id).team.some((m) => m.email.toLowerCase() === email));
    if (emailUsed) throw new BookingError("email_taken");
    const name = input.restaurantName.trim();
    const r: Restaurant = {
      id: uid("rest"), slug: uniqueSlug(slugFromName(name), (slug) => s.restaurants.some((x) => x.slug === slug)),
      // One name in all three languages; the owner can translate it in Settings.
      name: { am: name, en: name, ru: name }, description: { am: "", en: "", ru: "" }, address: { am: "", en: "", ru: "" },
      phone: normalizePhone(input.phone) ?? input.phone.trim(), email, timezone: "Asia/Yerevan", defaultLang: input.lang, logoUrl: null, photoUrls: [], menu: [],
      suspended: false, createdAt: new Date().toISOString(),
    };
    const owner = { id: uid("u"), name: input.ownerName.trim(), email, role: "owner" as const };
    const settings = defaultSettings(r.id);
    settings.shifts = weeklyOpeningHours(settings.shifts, r.id, () => uid("shift"));
    settings.team = [owner];
    s.restaurants.push(r);
    s.settings[r.id] = settings;
    s.session = { userId: owner.id, name: owner.name, email, role: "owner", restaurantId: r.id, platformAdmin: false };
    persist();
    return { session: s.session };
  },

  async getRestaurant() {
    return restaurantOf(rid());
  },
  async updateRestaurant(patch) {
    if (patch.suspended !== undefined) requireTablaAdmin(load().session);
    const r = restaurantOf(rid());
    if (patch.slug !== undefined) {
      if (!isBookingSlug(patch.slug)) throw new BookingError("invalid_slug");
      if (load().restaurants.some((other) => other.id !== r.id && other.slug === patch.slug)) throw new BookingError("slug_taken");
    }
    Object.assign(r, patch);
    persist();
    return r;
  },
  async uploadFile(_kind, file) {
    return fileToStoredUrl(file);
  },

  async getFloor() {
    const s = load();
    const id = rid();
    return {
      zones: s.zones.filter((z) => z.restaurantId === id).sort((a, b) => a.sort - b.sort),
      tables: s.tables.filter((t) => t.restaurantId === id),
      combinations: s.combinations.filter((c) => c.restaurantId === id),
      elements: (s.elements ?? []).filter((e) => e.restaurantId === id),
    };
  },
  async saveFloor(floor) {
    const s = load();
    const id = rid();
    s.zones = [...s.zones.filter((z) => z.restaurantId !== id), ...floor.zones];
    s.tables = [...s.tables.filter((t) => t.restaurantId !== id), ...floor.tables];
    s.combinations = [...s.combinations.filter((c) => c.restaurantId !== id), ...floor.combinations];
    s.elements = [...(s.elements ?? []).filter((e) => e.restaurantId !== id), ...floor.elements];
    persist();
  },
  async getLiveStatuses() {
    const id = rid();
    return load().live.filter((l) => l.restaurantId === id);
  },
  async setTableStatus(tableId, status) {
    const s = load();
    const id = rid();
    const now = new Date();
    const previousLive=s.live.find(l=>l.tableId===tableId&&l.restaurantId===id)?.status??"available";
    const seated = s.reservations.find((r) => r.restaurantId === id && r.status === "seated" && r.tableIds.includes(tableId));
    if ((status === "clearing" || status === "available") && seated) {
      finishVisit(seated,status);persist();return;
    }
    if ((status === "seated" || status === "mains" || status === "bill") && !seated) {
      // Seat the next booking for this table if it is due within 30 minutes.
      const next = s.reservations
        .filter((r) => r.restaurantId === id && r.status === "confirmed" && r.tableIds.includes(tableId))
        .filter((r) => Math.abs(Date.parse(r.start) - now.getTime()) < 45 * 60_000)
        .sort((a, b) => a.start.localeCompare(b.start))[0];
      if (next) {next.status = "seated";next.seatedAt=now.toISOString();next.expectedEnd=next.end;for(const t of next.tableIds)setLive(id,t,"seated");}
    }
    setLive(id, tableId, status);
    if ((status === "clearing" && previousLive!=="clearing") || (status === "available" && previousLive!=="clearing"&&previousLive!=="available")) autoNotifyWaitlist(id, tableId);
    persist();
  },

  async getSettings() {
    return settingsOf(rid());
  },
  async updateSettings(patch) {
    const id = rid();
    load().settings[id] = { ...settingsOf(id), ...patch, ...(patch.autoLabels ? { autoLabels: normalizeAutoLabelRules(patch.autoLabels) } : {}) };
    if(patch.booking)for(const r of load().reservations.filter(r=>r.restaurantId===id&&Date.parse(r.start)>Date.now()))queueHighRisk(r);
    persist();
  },

  async listReservations({ from, to }) {
    const id = rid();
    return [...load().reservations.filter(r=>r.restaurantId===id),...eventReservations((load().events??[]).filter(e=>e.restaurantId===id),load().tables.filter(t=>t.restaurantId===id))].filter((r) => r.start >= from && r.start < to)
      .sort((a, b) => a.start.localeCompare(b.start));
  },
  async listGuestNotifications() {
    return (load().guestNotifications ?? []).filter((n) => n.restaurantId === rid());
  },
  async saveGuestNotification(input, id) {
    const s = load();
    const normalized = normalizeGuestNotification(input);
    const rules = s.guestNotifications ?? (s.guestNotifications = []);
    if (id) {
      const rule = rules.find((n) => n.id === id && n.restaurantId === rid());
      if (!rule) throw new BookingError("not_found");
      Object.assign(rule, normalized);
      persist();
      return rule;
    }
    const rule = { ...normalized, id: uid("notification"), restaurantId: rid() };
    rules.push(rule);
    persist();
    return rule;
  },
  async deleteGuestNotification(id) {
    const s = load();
    if (!(s.guestNotifications ?? []).some((n) => n.id === id && n.restaurantId === rid())) throw new BookingError("not_found");
    s.guestNotifications = (s.guestNotifications ?? []).filter((n) => n.id !== id);
    persist();
  },
  async createReservation(input) {
    // Online bookings belong to the public guest flow, never the staff + form.
    if (input.source === "online") throw new BookingError("forbidden");
    if (input.source === "phone") {
      const contact = input.guest.guestId
        ? load().guests.find((g) => g.id === input.guest.guestId && g.restaurantId === rid())
        : input.guest;
      if (input.guest.guestId && !contact) throw new BookingError("not_found");
      if (input.guest.anonymous || !contact || !normalizePhone(contact.phone)) throw new BookingError("invalid_phone");
      if (!contact.firstName.trim()) throw new BookingError("invalid_name");
    }
    return insertReservation(rid(), input, session().name);
  },
  async updateReservation(id, patch) {
    const s = load();
    const original = s.reservations.find((x) => x.id === id && x.restaurantId === rid());
    if (!original) throw new BookingError("not_found");
    // Keep query snapshots immutable so open booking panels observe the saved assignment.
    const r = { ...original, tableIds: [...original.tableIds] };
    if (patch.status === "cancelled") r.cancelledAt = new Date().toISOString();
    const nextStatus = patch.status ?? r.status;
    const coverSettings = seatingOf(settingsOf(r.restaurantId).booking);
    if (!usesTables(coverSettings) && (nextStatus === "confirmed" || nextStatus === "seated")) {
      const start = new Date(patch.start ?? r.start);
      const duration = patch.durationMinutes ?? (Date.parse(r.end) - Date.parse(r.start)) / 60_000;
      const end = addMinutes(start, duration);
      const others = inventory(r.restaurantId);
      if (!coversFit({ partySize: patch.partySize ?? r.partySize, start, end, seating: coverSettings, reservations: others, excludeReservationId: r.id, ignorePacing: true }).ok) throw new BookingError("full");
    }
    const moving = patch.start !== undefined || patch.tableIds !== undefined || patch.partySize !== undefined || patch.durationMinutes !== undefined;
    const oldTableIds = [...r.tableIds];
    if (moving) {
      const start = new Date(patch.start ?? r.start);
      const duration = patch.durationMinutes ?? (Date.parse(r.end) - Date.parse(r.start)) / 60_000;
      const end = addMinutes(start, duration);
      if (closureOverlaps(settingsOf(r.restaurantId).specialDays, start, end)) throw new BookingError("closed");
      const tableIds = patch.tableIds ?? r.tableIds;
      if (patch.tableIds && (!tableIds.length || new Set(tableIds).size !== tableIds.length || tableIds.some((id) => !s.tables.some((t) => t.id === id && t.restaurantId === r.restaurantId)))) throw new BookingError("not_found");
      const others = inventory(r.restaurantId);
      if (!tablesFree(tableIds, others, start, end, r.id)) throw new BookingError("conflict");
      r.start = start.toISOString();
      r.end = end.toISOString();
      r.tableIds = tableIds;
    }
    const prevStatus = r.status;
    const { durationMinutes: _d, ...rest } = patch;
    Object.assign(r, { ...rest, start: r.start, tableIds: r.tableIds });
    s.reservations[s.reservations.indexOf(original)] = r;
    if (patch.tableIds && prevStatus === "seated" && r.status === "seated") {
      for (const t of r.tableIds) if (!oldTableIds.includes(t)) setLive(r.restaurantId, t, "seated");
      for (const t of oldTableIds) if (!r.tableIds.includes(t)) {
        setLive(r.restaurantId, t, "available");
        autoNotifyWaitlist(r.restaurantId, t);
      }
    }
    if (patch.status && patch.status !== prevStatus) {
      const guest = s.guests.find((g) => g.id === r.guestId);
      if (patch.status === "seated") {r.seatedAt=new Date().toISOString();r.expectedEnd=r.end;for (const t of r.tableIds) setLive(r.restaurantId, t, "seated");}
      if (patch.status === "completed") finishVisit(r,"available");
      if (patch.status === "cancelled" || patch.status === "no_show") {
        s.outbox.forEach((m) => {
          if (m.reservationId === r.id && m.status === "scheduled") m.status = "skipped";
        });
        if (prevStatus === "seated") for (const t of r.tableIds) {
          setLive(r.restaurantId, t, "available");
          autoNotifyWaitlist(r.restaurantId, t);
        }
      }
      if (patch.status === "cancelled" && guest && Date.parse(r.start) > Date.now()) queueMessage(r, guest, "cancellation", new Date());
    }
    persist();
    return r;
  },

  async listGuests() {
    const s = load();
    const id = rid();
    const now = new Date();
    const res = s.reservations.filter((r) => r.restaurantId === id);
    const rules = normalizeAutoLabelRules(settingsOf(id).autoLabels);
    return withSpendRanks(s.guests.filter((g) => g.restaurantId === id).map((g) => ({ ...g, stats: guestStats(g.id, res, now, rules) })));
  },
  async getGuest(guestId) {
    const s = load();
    const guest = s.guests.find((g) => g.id === guestId && g.restaurantId === rid());
    if (!guest) throw new BookingError("not_found");
    const reservations = s.reservations.filter((r) => r.guestId === guestId).sort((a, b) => b.start.localeCompare(a.start));
    const now = new Date();
    const restaurantReservations = s.reservations.filter((r) => r.restaurantId === guest.restaurantId);
    const rules = normalizeAutoLabelRules(settingsOf(guest.restaurantId).autoLabels);
    const ranked = withSpendRanks(s.guests.filter((g) => g.restaurantId === guest.restaurantId).map((g) => ({ id: g.id, stats: guestStats(g.id, restaurantReservations, now, rules) })));
    return {
      guest,
      stats: ranked.find((g) => g.id === guestId)?.stats ?? guestStats(guestId, reservations, now, rules),
      notes: s.notes.filter((n) => n.guestId === guestId).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt)),
      reservations,
      reviews: (s.reviews ?? []).filter((x) => x.guestId === guestId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  },
  async saveGuest(input) {
    const s = load();
    const id = rid();
    const phone = input.phone.trim() ? normalizePhone(input.phone) : "";
    if (phone === null) throw new BookingError("invalid_phone");
    if (!input.firstName.trim()) throw new BookingError("invalid_name");
    if (input.tagIds.some((tagId) => !s.tags.some((tag) => tag.id === tagId && tag.restaurantId === id && labelAvailable(tag, input.id)))) throw new BookingError("not_found");
    const clash = phone ? s.guests.find((g) => g.restaurantId === id && g.phone === phone && g.id !== input.id) : undefined;
    if (clash) throw new BookingError("conflict");
    if (input.id) {
      const g = s.guests.find((x) => x.id === input.id && x.restaurantId === id);
      if (!g) throw new BookingError("not_found");
      Object.assign(g, { ...input, phone });
      persist();
      return g;
    }
    const g: Guest = { ...input, phone, id: uid("g"), restaurantId: id, createdAt: new Date().toISOString(), source: input.source ?? "phone" };
    s.guests.push(g);
    persist();
    return g;
  },
  async addNote(guestId, body, pinned) {
    load().notes.push({ id: uid("n"), guestId, body, pinned, author: session().name, createdAt: new Date().toISOString() });
    persist();
  },
  async addNoteWithLabels(guestId, body, labels) {
    const s = load();
    const restaurantId = rid();
    const guest = s.guests.find((g) => g.id === guestId && g.restaurantId === restaurantId);
    if (!guest) throw new BookingError("not_found");
    if (!body.trim() || body.length > 4000 || labels.length > 30 || labels.some((l) => !l.name.trim() || l.name.trim().length > 60 || !["guest", "restaurant"].includes(l.scope))) throw new BookingError("invalid_name");
    const available = s.tags.filter((t) => t.restaurantId === restaurantId);
    if (labels.some((l) => l.tagId && !matchingLabel(available, l, guestId))) throw new BookingError("not_found");
    for (const label of labels) {
      let tag = matchingLabel(available, label, guestId);
      if (!tag) {
        const name = label.name.trim();
        tag = { id: uid("tag"), restaurantId, guestId: label.scope === "guest" ? guestId : null, name: { am: name, en: name, ru: name }, category: label.scope === "guest" ? "preference" : "status", color: "green", custom: true };
        s.tags.push(tag); available.push(tag);
      }
      if (!guest.tagIds.includes(tag.id)) guest.tagIds.push(tag.id);
    }
    s.notes.push({ id: uid("n"), guestId, body, pinned: false, author: session().name, createdAt: new Date().toISOString() });
    persist();
  },
  async setNotePinned(noteId, pinned) {
    const n = load().notes.find((x) => x.id === noteId);
    if (n) n.pinned = pinned;
    persist();
  },
  async deleteNote(noteId) {
    const s = load();
    s.notes = s.notes.filter((n) => n.id !== noteId);
    persist();
  },
  async listTags() {
    const id = rid();
    return load().tags.filter((t) => t.restaurantId === id);
  },
  async createTag(tag) {
    if (!tag.name.en.trim() && !tag.name.am.trim() && !tag.name.ru.trim()) throw new BookingError("invalid_name");
    if (tag.guestId && !load().guests.some((g) => g.id === tag.guestId && g.restaurantId === rid())) throw new BookingError("not_found");
    const t: GuestTag = { ...tag, id: uid("tag"), restaurantId: rid() };
    load().tags.push(t);
    if (t.guestId) load().guests.find((g) => g.id === t.guestId)?.tagIds.push(t.id);
    persist();
    return t;
  },
  async updateTag(id, tag) {
    const t = load().tags.find((x) => x.id === id && x.restaurantId === rid());
    if (!t) throw new BookingError("not_found");
    if (!tag.name.en.trim() && !tag.name.am.trim() && !tag.name.ru.trim()) throw new BookingError("invalid_name");
    if (tag.guestId && !load().guests.some((g) => g.id === tag.guestId && g.restaurantId === rid())) throw new BookingError("not_found");
    Object.assign(t, tag);
    if (t.guestId) for (const g of load().guests) {
      if (g.id !== t.guestId) g.tagIds = g.tagIds.filter((id) => id !== t.id);
      else if (!g.tagIds.includes(t.id)) g.tagIds.push(t.id);
    }
    persist();
    return t;
  },
  async deleteTag(id) {
    const s = load();
    const t = s.tags.find((x) => x.id === id && x.restaurantId === rid());
    if (!t) throw new BookingError("not_found");
    s.tags = s.tags.filter((x) => x.id !== id);
    for (const guest of s.guests.filter((g) => g.restaurantId === rid())) guest.tagIds = guest.tagIds.filter((x) => x !== id);
    persist();
  },
  async importGuests(fileName, plan) {
    const s = load();
    const id = rid();
    const tags = s.tags.filter((t) => t.restaurantId === id);
    const tagIdsFor = (names: string[]) =>
      names.map((n) => tags.find((t) => !t.guestId && Object.values(t.name).some((v) => v.toLowerCase() === n.toLowerCase()))?.id).filter((x): x is string => !!x);
    for (const g of plan.create) {
      const guest: Guest = {
        id: uid("g"), restaurantId: id, phone: g.phone, firstName: g.firstName || "—", lastName: g.lastName, email: g.email,
        language: "am", birthday: g.birthday, anniversary: null, marketingConsent: false, preferredChannel: "whatsapp",
        source: "import", tagIds: tagIdsFor(g.tags), createdAt: new Date().toISOString(),
      };
      s.guests.push(guest);
      if (g.notes) s.notes.push({ id: uid("n"), guestId: guest.id, body: g.notes, pinned: false, author: fileName, createdAt: guest.createdAt });
    }
    for (const m of plan.merge) {
      const guest = s.guests.find((x) => x.id === m.guestId);
      if (!guest) continue;
      if (!guest.email && m.data.email) guest.email = m.data.email;
      if (!guest.birthday && m.data.birthday) guest.birthday = m.data.birthday;
      if (!guest.lastName && m.data.lastName) guest.lastName = m.data.lastName;
      guest.tagIds = [...new Set([...guest.tagIds, ...tagIdsFor(m.data.tags)])];
      if (m.data.notes) s.notes.push({ id: uid("n"), guestId: guest.id, body: m.data.notes, pinned: false, author: fileName, createdAt: new Date().toISOString() });
    }
    const record = { id: uid("imp"), fileName, created: plan.create.length, merged: plan.merge.length, skipped: plan.skipped.length, at: new Date().toISOString() };
    settingsOf(id).imports.unshift(record);
    persist();
    return record;
  },

  async listWaitlist() {
    const id = rid();
    return waitlistOrder(load().waitlist.filter((w) => w.restaurantId === id && w.status === "waiting"));
  },
  async addToWaitlist(input) {
    const id = rid();
    checkWaitlistInput(id, input);
    const guest = waitlistGuest(id, input);
    const entry: DemoWaitlistEntry = {
      restaurantId: id,
      id: uid("w"),
      name: input.name.trim(),
      phone: guest?.phone || null,
      guestId: guest?.id ?? null,
      partySize: input.partySize,
      quotedMinutes: input.quotedMinutes,
      addedAt: new Date().toISOString(),
      status: "waiting",
      zoneId: input.zoneId,
      tableId: input.tableId,
      notes: input.notes?.trim() || null,
      autoNotify: input.autoNotify,
      notifyChannel: input.notifyChannel,
      notifiedAt: null,
      reservationId: null,
    };
    load().waitlist.push(entry);
    persist();
    const { restaurantId: _r, ...plain } = entry;
    return plain satisfies WaitlistEntry;
  },
  async updateWaitlistEntry(id, input) {
    const w = waitlistEntry(id);
    if (w.status !== "waiting") throw new BookingError("not_found");
    checkWaitlistInput(w.restaurantId, input);
    const guest = waitlistGuest(w.restaurantId, input);
    Object.assign(w, {
      name: input.name.trim(),
      phone: guest?.phone || null,
      guestId: guest?.id ?? null,
      partySize: input.partySize,
      quotedMinutes: input.quotedMinutes,
      zoneId: input.zoneId,
      tableId: input.tableId,
      notes: input.notes?.trim() || null,
      autoNotify: input.autoNotify,
      notifyChannel: input.notifyChannel,
    });
    persist();
  },
  async updateWaitlist(id, status) {
    waitlistEntry(id).status = status;
    persist();
  },
  async notifyWaitlist(id) {
    const w = waitlistEntry(id);
    if (w.status !== "waiting") throw new BookingError("not_found");
    sendWaitlistMessage(w);
    persist();
  },
  async seatWaitlist(id, tableIds) {
    const w = waitlistEntry(id);
    if (w.status !== "waiting") throw new BookingError("not_found");
    const r = insertReservation(
      w.restaurantId,
      {
        guest: { ...(w.guestId ? { guestId: w.guestId } : {}), phone: w.phone ?? "", ...splitName(w.name) },
        partySize: w.partySize,
        start: new Date().toISOString(),
        tableIds,
        source: "walk_in",
        notifyChannel: w.notifyChannel,
        requests: w.notes,
        status: "seated",
      },
      session().name,
    );
    w.status = "seated";
    w.reservationId = r.id;
    w.guestId = r.guestId;
    persist();
    return r;
  },

  async listMessages() {
    const id = rid();
    return load()
      .outbox.filter((m) => m.restaurantId === id)
      .sort((a, b) => b.sendAt.localeCompare(a.sendAt));
  },

  async getPublicRestaurant(slug) {
    const r = load().restaurants.find((x) => x.slug === slug && !x.suspended);
    if (!r) return null;
    const st = settingsOf(r.id);
    return { zones:load().zones.filter(z=>z.restaurantId===r.id).map(z=>({id:z.id,name:z.name})),restaurant: r, shifts: st.shifts, specialDays: st.specialDays, booking: st.booking, channels: st.notifications.channels };
  },
  async getPublicSlots(slug, day, partySize) {
    const s = load();
    const r = s.restaurants.find((x) => x.slug === slug && !x.suspended);
    if (!r) return [];
    const st = settingsOf(r.id);
    const from = restaurantAt(day, 0, r.timezone).toISOString();
    const to = addMinutes(restaurantAt(day, 0, r.timezone),36*60).toISOString();
    return availableSlots({
      day,
      partySize,
      now: new Date(),
      shifts: st.shifts,
      specialDays: st.specialDays,
      booking: st.booking,
      tables: s.tables.filter((t) => t.restaurantId === r.id),
      combinations: s.combinations.filter((c) => c.restaurantId === r.id),
      reservations: inventory(r.id).filter((x) => x.end > from && x.start < to),
      timezone: r.timezone,
      onlineOnly: true,
    });
  },
  async createPublicReservation(slug, input) {
    const s = load();
    const r = s.restaurants.find((x) => x.slug === slug && !x.suspended);
    if (!r) throw new BookingError("not_found");
    const st = settingsOf(r.id);
    if (input.partySize > st.booking.maxPartyOnline) throw new BookingError("too_large");
    if (Date.parse(input.start) < Date.now()) throw new BookingError("past");
    if (!normalizePhone(input.phone)) throw new BookingError("invalid_phone");
    if (input.firstName.trim().length < 2) throw new BookingError("invalid_name");
    const local = restaurantParts(input.start,r.timezone);
    const day = local.day;
    const slots = await demoRepository.getPublicSlots(slug, day, input.partySize);
    const minutes = local.minutes;
    if (!slots.some((x) => x.minutes === minutes)) throw new BookingError(usesTables(seatingOf(st.booking)) ? "no_table" : "full");
    const chosen=slots.find(x=>x.minutes===minutes);
    if(chosen?.short && (!input.shortVisitAccepted || input.acceptedDurationMinutes!==chosen.durationMinutes))throw new BookingError("conflict");
    const res = insertReservation(
      r.id,
      {
        guest: { phone: input.phone, firstName: input.firstName, lastName: input.lastName, email: input.email, language: input.language, marketingConsent: input.marketingConsent },
        partySize: input.partySize,
        start: input.start,
        source: "online",
        ...(chosen?.durationMinutes ? {durationMinutes: chosen.durationMinutes} : {}),
        notifyChannel: input.notifyChannel,
        occasion: input.occasion,
        requests: input.requests,
      },
      "guest",
    );
    res.entryChannel=["instagram","google_maps","facebook","website"].includes(input.entryChannel??"")?entryChannel(input.entryChannel):"other";persist();
    if(chosen?.short) {res.acceptedDurationMinutes=chosen.durationMinutes??null;res.shortVisitAcceptedAt=new Date().toISOString();persist();}
    return { manageToken: res.manageToken };
  },
  async getReservationByToken(token) {
    const s = load();
    const r = s.reservations.find((x) => x.manageToken === token);
    if (!r) return null;
    const rest = s.restaurants.find((x) => x.id === r.restaurantId);
    const g = s.guests.find((x) => x.id === r.guestId);
    if (!rest) return null;
    return {
      reservation: { riskReconfirmRequested:r.riskReconfirmRequested??false,id: r.id, partySize: r.partySize, start: r.start, end:r.end, acceptedDurationMinutes:r.acceptedDurationMinutes??null, status: r.status, guestConfirmed: r.guestConfirmed, notifyChannel: r.notifyChannel },
      restaurant: { name: rest.name, address: rest.address, phone: rest.phone, slug: rest.slug, logoUrl: rest.logoUrl },
      guestFirstName: g?.firstName ?? "",
    };
  },
  async respondByToken(token, action) {
    const s = load();
    const r = s.reservations.find((x) => x.manageToken === token);
    if (!r || r.status !== "confirmed") throw new BookingError("not_found");
    if (action === "confirm") r.guestConfirmed = true;
    else {
      r.status = "cancelled"; r.cancelledAt = new Date().toISOString();
      s.outbox.forEach((m) => {
        if (m.reservationId === r.id && m.status === "scheduled") m.status = "skipped";
      });
      const g = s.guests.find((x) => x.id === r.guestId);
      if (g) queueMessage(r, g, "cancellation", new Date());
    }
    const last = [...s.outbox].reverse().find((m) => m.reservationId === r.id && m.kind === "reminder" && m.status !== "scheduled");
    if (last) last.reply = action === "confirm" ? "confirmed" : "cancelled";
    persist();
  },

  async listReviews() {
    const id = rid();
    return (load().reviews ?? []).filter((x) => x.restaurantId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async listGoogleReviews() {
    return rid() === DEMO_RESTAURANT_ID ? sampleGoogleReviews(new Date()) : [];
  },
  async getReviewByToken(token) {
    const s = load();
    const link = (s.reviewLinks ?? []).find((x) => x.token === token);
    const r = link && s.reservations.find((x) => x.id === link.reservationId);
    const rest = r && s.restaurants.find((x) => x.id === r.restaurantId);
    if (!r || !rest) return null;
    const review = (s.reviews ?? []).find((x) => x.reservationId === r.id) ?? null;
    const state = reviewState(r, !!review, new Date());
    return {
      restaurant: { name: rest.name, slug: rest.slug, logoUrl: rest.logoUrl, phone: rest.phone, publicReviewLinks: rest.publicReviewLinks ?? {google:"",tripadvisor:""} },
      visit: { start: r.start, partySize: r.partySize },
      guestFirstName: s.guests.find((g) => g.id === r.guestId)?.firstName ?? "",
      state: state === "none" ? "expired" : state,
      review: review ? { rating: review.rating, food: review.food, service: review.service, ambience: review.ambience, comment: review.comment } : null,
    };
  },
  async submitReviewByToken(token, input) {
    const s = load();
    const link = (s.reviewLinks ?? []).find((x) => x.token === token);
    const r = link && s.reservations.find((x) => x.id === link.reservationId);
    if (!r) throw new BookingError("not_found");
    saveReview(r, input, "link");
  },

  async getGuestAccount() {
    return guestAccount();
  },
  async requestGuestCode(phone) {
    const e164 = normalizePhone(phone);
    if (!e164) throw new BookingError("invalid_phone");
    const s = load();
    const code = String(Math.floor(100000 + Math.random() * 900000));
    s.guestCodes = [...(s.guestCodes ?? []).filter((c) => c.phone !== e164), { phone: e164, code, expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() }];
    persist();
    // Nothing is sent in the demo; the screen shows the code instead.
    return { demoCode: code };
  },
  async requestOwnerPhoneCode(phone) {
    return demoRepository.requestGuestCode(phone, "whatsapp");
  },
  async verifyOwnerPhoneCode(phone, code) {
    const s = load();
    const e164 = normalizePhone(phone);
    const pending = (s.guestCodes ?? []).find((c) => c.phone === e164);
    if (!pending || pending.code !== code.trim() || Date.parse(pending.expiresAt) < Date.now()) throw new BookingError("invalid_code");
    s.guestCodes = (s.guestCodes ?? []).filter((c) => c.phone !== e164);
    persist();
  },
  async verifyGuestCode(phone, code) {
    const e164 = normalizePhone(phone);
    if (!e164) throw new BookingError("invalid_phone");
    const s = load();
    const pending = (s.guestCodes ?? []).find((c) => c.phone === e164);
    if (!pending || pending.code !== code.trim() || Date.parse(pending.expiresAt) < Date.now()) throw new BookingError("invalid_code");
    s.guestCodes = (s.guestCodes ?? []).filter((c) => c.phone !== e164);
    const accounts = s.guestAccounts ?? (s.guestAccounts = []);
    let account = accounts.find((a) => a.phone === e164);
    if (!account) {
      // Start from the name restaurants already know for this number.
      const known = s.guests.filter((g) => g.phone === e164).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      account = { id: uid("ga"), phone: e164, firstName: known?.firstName ?? "", lastName: known?.lastName ?? "", email: known?.email ?? null, language: known?.language ?? "am", createdAt: new Date().toISOString() };
      accounts.push(account);
    }
    s.guestSession = { accountId: account.id };
    persist();
    return account;
  },
  async updateGuestAccount(patch) {
    const a = requireGuest();
    if (patch.firstName.trim().length < 1) throw new BookingError("invalid_name");
    Object.assign(a, { firstName: patch.firstName.trim(), lastName: patch.lastName.trim(), email: patch.email?.trim() || null, language: patch.language });
    persist();
    return a;
  },
  async signOutGuest() {
    load().guestSession = null;
    persist();
  },
  async deleteGuestAccount() {
    const s = load();
    const a = requireGuest();
    s.guestAccounts = (s.guestAccounts ?? []).filter((x) => x.id !== a.id);
    s.guestSession = null;
    persist();
  },
  async listMyBookings() {
    const s = load();
    const a = requireGuest();
    const now = new Date();
    return myReservations(a.phone)
      .flatMap((r) => {
        const rest = s.restaurants.find((x) => x.id === r.restaurantId);
        if (!rest) return [];
        const review = (s.reviews ?? []).find((x) => x.reservationId === r.id) ?? null;
        return [{
          id: r.id, start: r.start, end: r.end, partySize: r.partySize, status: r.status, guestConfirmed: r.guestConfirmed,
          restaurant: { name: rest.name, slug: rest.slug, address: rest.address, phone: rest.phone, logoUrl: rest.logoUrl, publicReviewLinks: rest.publicReviewLinks ?? { google: "", tripadvisor: "" } },
          manageToken: r.status === "confirmed" && Date.parse(r.start) > now.getTime() ? r.manageToken : null,
          review: review ? { rating: review.rating, food: review.food, service: review.service, ambience: review.ambience, comment: review.comment } : null,
          reviewState: reviewState(r, !!review, now),
        }];
      })
      .sort((x, y) => y.start.localeCompare(x.start));
  },
  async submitMyReview(reservationId, input) {
    const a = requireGuest();
    const r = myReservations(a.phone).find((x) => x.id === reservationId);
    if (!r) throw new BookingError("not_found");
    saveReview(r, input, "account");
  },

  async openDemoHq() {
    const s = load();
    s.session = { userId: "u-tabla-admin", name: "Tabla demo admin", email: "", role: "owner", restaurantId: "", platformAdmin: true };
    persist();
    return s.session;
  },
  async getHqBilling() { requireTablaAdmin(load().session); return load().hqBilling ?? { plans: [], subscriptions: [] }; },
  async saveHqPlan(plan) {
    requireTablaAdmin(load().session);
    if (!plan.name.trim() || (plan.priceAmd !== null && (!Number.isFinite(plan.priceAmd) || plan.priceAmd < 0))) throw new Error("Invalid plan");
    const b = load().hqBilling ?? { plans: [], subscriptions: [] };
    b.plans = [...b.plans.filter((p) => p.id !== plan.id), plan]; load().hqBilling = b; logHq("plan_saved", null); persist();
  },
  async saveHqSubscription(subscription) {
    requireTablaAdmin(load().session); restaurantOf(subscription.restaurantId);
    const b = load().hqBilling ?? { plans: [], subscriptions: [] };
    if (subscription.planId && !b.plans.some((p) => p.id === subscription.planId)) throw new Error("Plan not found");
    b.subscriptions = [...b.subscriptions.filter((s) => s.restaurantId !== subscription.restaurantId), subscription]; load().hqBilling = b; logHq("subscription_updated", subscription.restaurantId); persist();
  },
  async listHqUsers() {
    requireTablaAdmin(load().session);
    return load().restaurants.flatMap((r) => settingsOf(r.id).team.map((m) => ({ id: m.id, name: m.name, email: m.email, restaurantId: r.id, restaurantName: r.name, role: m.role })));
  },
  async listHqActivity() { requireTablaAdmin(load().session); return [...(load().hqActivity ?? [])].reverse(); },
  async getHqSettings() { requireTablaAdmin(load().session); return load().hqSettings ?? { supportEmail: "", supportPhone: "" }; },
  async saveHqSettings(settings) { requireTablaAdmin(load().session); load().hqSettings = settings; logHq("settings_updated", null); persist(); },
  async updateHqRestaurant(id, input) {
    requireTablaAdmin(load().session); validateHqRestaurant(input);
    if (load().restaurants.some((r) => r.slug === input.slug && r.id !== id)) throw new BookingError("slug_taken");
    Object.assign(restaurantOf(id), input);
    logHq("restaurant_updated", id); persist();
  },
  async listRestaurants() {
    requireTablaAdmin(load().session);
    const s = load();
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    return s.restaurants.map((r) => ({
      ...r,
      reservations30d: s.reservations.filter((x) => x.restaurantId === r.id && x.start >= since && x.start <= new Date().toISOString()).length,
      guests: s.guests.filter((g) => g.restaurantId === r.id).length,
      tables: s.tables.filter((t) => t.restaurantId === r.id).length,
    }));
  },
  async createRestaurant(input) {
    requireTablaAdmin(load().session);
    const s = load();
    if (!isBookingSlug(input.slug)) throw new BookingError("invalid_slug");
    if (s.restaurants.some((r) => r.slug === input.slug)) throw new BookingError("slug_taken");
    const r: Restaurant = {
      id: uid("rest"), slug: input.slug, name: input.name, description: { am: "", en: "", ru: "" }, address: { am: "", en: "", ru: "" },
      phone: input.phone, email: input.email, timezone: "Asia/Yerevan", defaultLang: "am", logoUrl: null, photoUrls: [], menu: [],
      suspended: false, createdAt: new Date().toISOString(),
    };
    s.restaurants.push(r);
    s.settings[r.id] = defaultSettings(r.id);
    logHq("restaurant_created", r.id);
    persist();
    return r;
  },
  async setRestaurantSuspended(id, suspended) {
    requireTablaAdmin(load().session);
    restaurantOf(id).suspended = suspended;
    logHq(suspended ? "restaurant_suspended" : "restaurant_activated", id);
    persist();
  },

  async resetDemo() {
    const prev = load();
    const keep = prev.session;
    const guestKeep = { accounts: prev.guestAccounts ?? [], session: prev.guestSession ?? null };
    state = buildDemoState(new Date());
    // Only the sample restaurant is rebuilt; restaurants registered in this browser stay.
    const own = <T extends { restaurantId: string }>(items: T[] | undefined) => (items ?? []).filter((x) => x.restaurantId !== DEMO_RESTAURANT_ID && x.restaurantId!=="rest-areni-branch");
    const others = [...new Map(prev.restaurants.filter((r) => r.id !== DEMO_RESTAURANT_ID&&r.id!=="rest-areni-branch").map(r=>[r.id,r])).values()];
    state.restaurants=state.restaurants.filter(r=>r.id===DEMO_RESTAURANT_ID);state.restaurants.push(...others);
    state.groups=(prev.groups??[]).filter(g=>g.id!=="group-areni");state.menuItems=own(prev.menuItems);state.offers=own(prev.offers);state.paymentRequests=own(prev.paymentRequests);
    for (const r of others) { const st = prev.settings[r.id]; if (st) state.settings[r.id] = st; }
    state.zones.push(...own(prev.zones));
    state.tables.push(...own(prev.tables));
    state.combinations.push(...own(prev.combinations));
    state.elements = [...(state.elements ?? []), ...own(prev.elements)];
    state.guests.push(...own(prev.guests));
    state.tags.push(...own(prev.tags));
    state.reservations.push(...own(prev.reservations));
    // Keep the rest of every other restaurant's history too (notes follow their guests).
    const keptGuests = new Set(own(prev.guests).map((g) => g.id));
    state.notes.push(...prev.notes.filter((n) => keptGuests.has(n.guestId)));
    state.live.push(...own(prev.live));
    state.waitlist.push(...own(prev.waitlist));
    state.outbox.push(...own(prev.outbox));
    state.reviews = [...(state.reviews ?? []), ...own(prev.reviews)];
    state.guestNotifications = [...(state.guestNotifications ?? []), ...own(prev.guestNotifications)];
    state.incidents = [...(state.incidents ?? []), ...own(prev.incidents)];
    state.reviewActions = [...(state.reviewActions ?? []), ...own(prev.reviewActions)];
    state.campaigns = [...(state.campaigns ?? []), ...own(prev.campaigns)];
    const keptReservations = new Set(own(prev.reservations).map((r) => r.id));
    state.reviewLinks = [...(state.reviewLinks ?? []), ...(prev.reviewLinks ?? []).filter((l) => keptReservations.has(l.reservationId))];
    state.crmDefaults = (prev.crmDefaults ?? []).filter((id) => id !== DEMO_RESTAURANT_ID);
    state.session = keep;
    state.guestAccounts = guestKeep.accounts;
    state.guestSession = guestKeep.session;
    persist();
  },
};
