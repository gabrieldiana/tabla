import { eventReservations, type EventInput, type RestaurantEvent } from "@/lib/domain/events";
import { validateIncident, type Incident } from "@/lib/domain/incidents";
import type { ReviewAction } from "@/lib/domain/review-actions";
import { validateCampaign, type Campaign } from "@/lib/domain/campaigns";
import { normalizeAutoLabelRules } from "@/lib/domain/auto-labels";
import { requireTablaAdmin } from "@/lib/domain/hq";
import type { HqSettings, HqBilling } from "@/lib/domain/hq";
// Supabase backend for your own project: same contract as the demo adapter.
// Tables and functions come from database/migrations. Not exercised until you connect a project —
// run database/tests/booking_rules.sql first, then click through the app.
import type { PostgrestError } from "@supabase/supabase-js";
import type {
  Channel,
  ClosedPeriod,
  DiningTable,
  FloorElement,
  Guest,
  GuestNote,
  GuestTag,
  GuestNotification,
  GuestAccount,
  GoogleReview,
  Lang,
  Review,
  ReviewInput,
  ReviewState,
  OutboxMessage,
  Reservation,
  Restaurant,
  RestaurantSettings,
  SeatingSettings,
  Session,
  Shift,
  TableCombination,
  TemplateKind,
  WaitlistEntry,
  Zone,
} from "@/lib/domain/types";
import { availableSlots } from "@/lib/domain/slots";
import { seatingOf } from "@/lib/domain/seating";
import { isBookingSlug } from "@/lib/domain/booking-link";
import { registrationProblems, slugFromName } from "@/lib/domain/registration";
import { startSetupGuide } from "@/lib/setup-guide-store";
import { normalizeGuestNotification } from "@/lib/domain/guest-notifications";
import { normalizeReview } from "@/lib/domain/reviews";
import { normalizePhone } from "@/lib/domain/phone";
import { BookingError, type BookingErrorCode, type MyBooking, type Repository, type WaitlistInput } from "./repository";
import { getSupabase } from "./supabase-client";

type Row = Record<string, unknown>;
const KNOWN: BookingErrorCode[] = ["no_table", "full", "conflict", "invalid_phone", "invalid_name", "closed", "not_found", "too_large", "past", "invalid_review", "review_closed", "phone_required", "forbidden", "email_taken"];

function fail(error: PostgrestError | null): void {
  if (!error) return;
  if (error.code === "23P01" || error.code === "23505") throw new BookingError("conflict");
  const code = KNOWN.find((c) => error.message === c);
  if (code) throw new BookingError(code);
  throw new Error(error.message);
}
function must<T = Row>(res: { data: unknown; error: PostgrestError | null }): T {
  fail(res.error);
  if (res.data === null || res.data === undefined) throw new BookingError("not_found");
  return res.data as T;
}
const s = (v: unknown) => (typeof v === "string" ? v : "");
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
const l10n = (r: Row, f: string) => ({ am: s(r[`${f}_am`]), en: s(r[`${f}_en`]), ru: s(r[`${f}_ru`]) });
const hm = (v: unknown) => s(v).slice(0, 5);

const closedPeriods = (v: unknown): ClosedPeriod[] => Array.isArray(v) ? v.filter((p): p is ClosedPeriod => typeof p === "object" && p !== null && typeof p.start === "string" && typeof p.end === "string") : [];
const nullable = (v: unknown) => (typeof v === "string" ? v : null);
function mapWaitlist(r: Row): WaitlistEntry {
  return {
    id: s(r["id"]), name: s(r["name"]), phone: nullable(r["phone"]), guestId: nullable(r["guest_id"]), partySize: n(r["party_size"]),
    quotedMinutes: n(r["quoted_minutes"]), addedAt: s(r["added_at"]), status: s(r["status"]) as WaitlistEntry["status"],
    zoneId: nullable(r["zone_id"]), tableId: nullable(r["table_id"]), notes: nullable(r["notes"]), autoNotify: r["auto_notify"] === true,
    notifyChannel: r["notify_channel"] === "sms" ? "sms" : "whatsapp", notifiedAt: nullable(r["notified_at"]), reservationId: nullable(r["reservation_id"]),
  };
}
function waitlistArgs(e: WaitlistInput) {
  return {
    _guest_id: e.guestId ?? null, _name: e.name, _phone: e.phone.trim() || null, _party: e.partySize, _quoted: e.quotedMinutes,
    _zone_id: e.zoneId, _table_id: e.tableId, _notes: e.notes, _auto_notify: e.autoNotify, _channel: e.notifyChannel,
  };
}

const stars = (v: unknown) => (v === null || v === undefined ? null : n(v));
const mapReviewInput = (r: Row): ReviewInput => ({
  rating: n(r["rating"]), food: stars(r["food_rating"]), service: stars(r["service_rating"]), ambience: stars(r["ambience_rating"]),
  comment: (r["comment"] as string | null) ?? null,
});
const mapReview = (r: Row): Review => ({
  ...mapReviewInput(r), id: s(r["id"]), restaurantId: s(r["restaurant_id"]), reservationId: s(r["reservation_id"]), guestId: s(r["guest_id"]),
  language: (s(r["language"]) || "am") as Lang, via: s(r["submitted_via"]) === "account" ? "account" : "link", createdAt: s(r["created_at"]),
});
const mapAccount = (r: Row): GuestAccount => ({
  id: s(r["user_id"]), phone: s(r["phone_e164"]), firstName: s(r["first_name"]), lastName: s(r["last_name"]),
  email: (r["email"] as string | null) ?? null, language: (s(r["language"]) || "am") as Lang, createdAt: s(r["created_at"]),
});
const reviewArgs = (input: ReviewInput) => {
  const clean = normalizeReview(input);
  if (!clean) throw new BookingError("invalid_review");
  return { _rating: clean.rating, _food: clean.food, _service: clean.service, _ambience: clean.ambience, _comment: clean.comment };
};

let currentRestaurantId: string | null = null;
const rid = () => {
  if (!currentRestaurantId) throw new Error("Not signed in");
  return currentRestaurantId;
};

const mapRestaurant = (r: Row): Restaurant => ({
  id: s(r["id"]),
  groupId:nullable(r["group_id"]),latitude:r["latitude"]==null?null:n(r["latitude"]),longitude:r["longitude"]==null?null:n(r["longitude"]),
  slug: s(r["slug"]),
  name: l10n(r, "name"),
  description: l10n(r, "description"),
  address: l10n(r, "address"),
  phone: s(r["phone"]),
  email: s(r["email"]),
  timezone: s(r["timezone"]) || "Asia/Yerevan",
  defaultLang: (s(r["default_lang"]) || "am") as Lang,
  logoUrl: (r["logo_url"] as string | null) ?? null,
  photoUrls: (r["photo_urls"] as string[] | null) ?? [],
  menu: (r["menu"] as Restaurant["menu"] | null) ?? [],
  publicReviewLinks: (r["public_review_links"] as Restaurant["publicReviewLinks"]) ?? {google:"",tripadvisor:""},
  suspended: Boolean(r["suspended"]),
  createdAt: s(r["created_at"]),
});
const mapZone = (r: Row): Zone => ({ id: s(r["id"]), restaurantId: s(r["restaurant_id"]), name: l10n(r, "name"), sort: n(r["sort"]), backgroundUrl: (r["background_url"] as string | null) ?? null, canvasWidth: n(r["canvas_width"]) || 1000, canvasHeight: n(r["canvas_height"]) || 620 });
const mapTable = (r: Row): DiningTable => ({
  id: s(r["id"]), restaurantId: s(r["restaurant_id"]), zoneId: s(r["zone_id"]), label: s(r["label"]), shape: s(r["shape"]) as DiningTable["shape"],
  minSeats: n(r["min_seats"]), maxSeats: n(r["max_seats"]), x: n(r["x"]), y: n(r["y"]), w: n(r["w"]), h: n(r["h"]), rotation: n(r["rotation"]),
  attributes: (r["attributes"] as string[] | null) ?? [], onlineBookable: Boolean(r["online_bookable"]),
});
const mapShift = (r: Row): Shift => ({
  id: s(r["id"]), restaurantId: s(r["restaurant_id"]), name: l10n(r, "name"), weekdays: (r["weekdays"] as number[] | null) ?? [],
  start: hm(r["start_time"]), end: hm(r["end_time"]), lastSeating: hm(r["last_seating"]), intervalMinutes: n(r["interval_minutes"]),
  maxCoversPerSlot: (r["max_covers_per_slot"] as number | null) ?? null,
});
const mapSeating = (b: Row): SeatingSettings => seatingOf({ seating: {
  mode: (s(b["seating_mode"]) || "floor") as SeatingSettings["mode"], totalSeats: n(b["total_seats"]) || 60,
  maxNewCovers: (b["max_new_covers"] as number | null) ?? null, pacingMinutes: n(b["pacing_minutes"]) || 30,
} });
const mapElement = (r: Row): FloorElement => ({
  id: s(r["id"]), restaurantId: s(r["restaurant_id"]), zoneId: s(r["zone_id"]), kind: s(r["kind"]) as FloorElement["kind"], label: s(r["label"]),
  x: n(r["x"]), y: n(r["y"]), w: n(r["w"]), h: n(r["h"]), rotation: n(r["rotation"]),
});
const RES_SELECT = "*, reservation_tables(table_id)";
const mapReservation = (r: Row): Reservation => ({
  riskReconfirmRequested:r["risk_reconfirm_requested"]===true,
  entryChannel: (s(r["entry_channel"])|| (r["source"]=== "online"?"other":s(r["source"]))) as import("@/lib/domain/growth-analytics").EntryChannel,
  id: s(r["id"]), restaurantId: s(r["restaurant_id"]), guestId: nullable(r["guest_id"]), partySize: n(r["party_size"]),
  start: new Date(s(r["starts_at"])).toISOString(), end: new Date(s(r["ends_at"])).toISOString(),
  seatedAt: nullable(r["seated_at"]), leftAt: nullable(r["left_at"]), expectedEnd: nullable(r["expected_end"]),
  acceptedDurationMinutes:r["accepted_duration_minutes"]==null?null:n(r["accepted_duration_minutes"]),shortVisitAcceptedAt:nullable(r["short_visit_accepted_at"]),
  cancelledAt: (r["cancelled_at"] as string | null) ?? null,
  status: s(r["status"]) as Reservation["status"], source: s(r["source"]) as Reservation["source"],
  notifyChannel: s(r["notify_channel"]) as Channel,
  tableIds: ((r["reservation_tables"] as { table_id: string }[] | null) ?? []).map((t) => t.table_id),
  occasion: (r["occasion"] as string | null) ?? null, requests: (r["requests"] as string | null) ?? null,
  manageToken: s(r["manage_token"]), guestConfirmed: Boolean(r["guest_confirmed"]), spendAmd: (r["spend_amd"] as number | null) ?? null,
  createdAt: s(r["created_at"]), createdBy: s(r["created_by_name"]),
});
const GUEST_SELECT = "*, guest_tag_links(tag_id)";
const mapGuest = (r: Row): Guest => ({
  id: s(r["id"]), restaurantId: s(r["restaurant_id"]), phone: s(r["phone_e164"]), firstName: s(r["first_name"]), lastName: s(r["last_name"]),
  email: (r["email"] as string | null) ?? null, language: (s(r["language"]) || "am") as Lang, birthday: (r["birthday"] as string | null) ?? null,
  anniversary: (r["anniversary"] as string | null) ?? null, marketingConsent: Boolean(r["marketing_consent"]),
  preferredChannel: (s(r["preferred_channel"]) || "whatsapp") as Channel, source: s(r["source"]) as Guest["source"],
  tagIds: ((r["guest_tag_links"] as { tag_id: string }[] | null) ?? []).map((t) => t.tag_id), createdAt: s(r["created_at"]),
});
const mapStats = (r: Row | undefined) => ({
  lateCancellations: n(r?.["late_cancellations"]), typicalPartySize: n(r?.["typical_party_size"]), averageCheck: n(r?.["average_check"]),
  visits: n(r?.["visits"]), noShows: n(r?.["no_shows"]), cancellations: n(r?.["cancellations"]), upcoming: n(r?.["upcoming"]),
  lastVisit: (r?.["last_visit"] as string | null) ?? null, totalSpendAmd: n(r?.["total_spend_amd"]),
  loyalVisits: n(r?.["loyal_visits"]), largeGroupVisits: n(r?.["large_group_visits"]),
  spendTopShare: r?.["spend_top_share"] === null || r?.["spend_top_share"] === undefined ? null : n(r["spend_top_share"]),
});
const mapTag = (r: Row): GuestTag => ({ id: s(r["id"]), restaurantId: s(r["restaurant_id"]), name: l10n(r, "name"), guestId: r["guest_id"] ? s(r["guest_id"]) : null, custom: Boolean(r["custom_label"]), category: s(r["category"]) as GuestTag["category"], color: s(r["color"]) as GuestTag["color"] });
const mapGuestNotification = (r: Row): GuestNotification => ({ id: s(r["id"]), restaurantId: s(r["restaurant_id"]), name: s(r["name"]), trigger: s(r["trigger"]) as GuestNotification["trigger"], offset: n(r["offset"]), sendTime: hm(r["send_time"]), channel: s(r["channel"]) as GuestNotification["channel"], body: l10n(r, "body"), enabled: Boolean(r["enabled"]), requireConsent: Boolean(r["require_consent"]) });

const db = () => getSupabase();

export const supabaseRepository: Repository = {
  async createRestaurantGroup(name,restaurantIds) {fail((await db().rpc("hq_create_restaurant_group",{_name:name,_restaurant_ids:restaurantIds})).error);},
  async listBranches() {return must<import('@/lib/domain/restaurant-growth').Branch[]>(await db().rpc("list_my_branches"));},
  async switchBranch(id) {const branch=(await supabaseRepository.listBranches()).find(b=>b.id===id);if(!branch)throw new BookingError('forbidden');currentRestaurantId=id;const session=await supabaseRepository.getSession();if(!session)throw new BookingError('forbidden');return session;},
  async getGroup() {const result=await db().rpc("get_restaurant_group",{_restaurant_id:rid()});fail(result.error);return result.data as import('@/lib/domain/restaurant-growth').RestaurantGroup|null;},
  async saveGroupSetup(setup) {fail((await db().rpc("save_group_setup",{_restaurant_id:rid(),_setup:setup})).error);},
  async saveGroupSharing(sharing) {fail((await db().rpc("save_group_sharing",{_restaurant_id:rid(),_sharing:sharing})).error);},
  async listGroupGuests() {return must<import('@/lib/domain/restaurant-growth').GroupGuest[]>(await db().rpc("list_group_guests",{_restaurant_id:rid()}));},
  async listGroupReservations(from,to) {return must<Row[]>(await db().rpc("list_group_reservations",{_restaurant_id:rid(),_from:from,_to:to})).map(mapReservation);},
  async listMenuItems() {return must<import('@/lib/domain/restaurant-growth').MenuItem[]>(await db().rpc("list_preorder_menu",{_restaurant_id:rid()}));},
  async saveMenuItem(item) {fail((await db().rpc("save_preorder_menu_item",{_restaurant_id:rid(),_item:item})).error);},
  async listEventOffers() {return must<import('@/lib/domain/restaurant-growth').EventOffer[]>(await db().rpc("list_event_offers",{_restaurant_id:rid()}));},
  async saveEventOffer(offer) {fail((await db().rpc("save_event_offer",{_restaurant_id:rid(),_offer:offer})).error);},
  async listPayments() {return must<import('@/lib/domain/restaurant-growth').PaymentRequest[]>(await db().rpc("list_payment_requests",{_restaurant_id:rid()}));},
  async createPayment(input) {return must<import('@/lib/domain/restaurant-growth').PaymentRequest>(await db().rpc("create_payment_request",{_restaurant_id:rid(),_input:input}));},
  async getPublicPayment(token) {const result=await db().rpc("get_public_payment_request",{_token:token});fail(result.error);return result.data as import('@/lib/domain/restaurant-growth').PublicPayment|null;},
  async savePublicPreorder(token,items) {fail((await db().rpc("save_public_preorder",{_token:token,_items:items})).error);},
  async getPublicOffers(slug) {return must<import('@/lib/domain/restaurant-growth').EventOffer[]>(await db().rpc("get_public_event_offers",{_slug:slug}));},
  async reservePublicOffer(slug,offerId,party,name,phone) {return must<{token:string}>(await db().rpc("reserve_public_event_offer",{_slug:slug,_offer_id:offerId,_party:party,_name:name,_phone:phone}));},
  async joinPublicWaitlist(slug,input) {return must<{token:string}>(await db().rpc("join_public_waitlist",{_slug:slug,_input:input}));},
  async getPublicWaitlist(token) {const result=await db().rpc("get_public_waitlist_entry",{_token:token});fail(result.error);return result.data as import('@/lib/domain/restaurant-growth').PublicWaitlist|null;},
  async leavePublicWaitlist(token) {fail((await db().rpc("leave_public_waitlist",{_token:token})).error);},
  async sendLapsedMessage(guestId,body) {fail((await db().rpc("queue_lapsed_message",{_restaurant_id:rid(),_guest_id:guestId,_body:body})).error);},
  async requestRiskAction(id) {fail((await db().rpc("request_high_risk_action",{_id:id})).error);},

  async listEvents() {return must<RestaurantEvent[]>(await db().rpc("list_restaurant_events",{_restaurant_id:await rid()}));},
  async saveEvent(input,id) {return must<RestaurantEvent>(await db().rpc("save_restaurant_event",{_restaurant_id:await rid(),_input:input,_id:id??null}));},
  async createPublicEvent(slug,input) {return must<{status:RestaurantEvent['status']}>(await db().rpc("create_public_event",{_slug:slug,_input:input}));},
  async extendVisit(id,expectedEnd) {fail((await db().rpc("extend_visit",{_id:id,_expected_end:expectedEnd})).error);},
  mode: "supabase",

  async listIncidents() { return must<Row[]>(await db().from('incidents').select('*').eq('restaurant_id',rid()).order('created_at',{ascending:false})).map(r=>({...r['payload'] as Incident,id:s(r['id']),restaurantId:s(r['restaurant_id'])})); },
  async saveIncident(input,id) { const clean=validateIncident(input);return must<Incident>(await db().rpc('save_incident',{_id:id??null,_restaurant_id:rid(),_payload:clean})); },
  async resolveIncident(id,resolution) { if(!resolution.trim())throw new Error('Resolution required');must(await db().rpc('resolve_incident',{_id:id,_resolution:resolution})); },
  async listReviewActions() { return must<Row[]>(await db().from('review_actions').select('*').eq('restaurant_id',rid()).order('created_at',{ascending:false})).map(r=>({...r['payload'] as ReviewAction,id:s(r['id']),restaurantId:s(r['restaurant_id'])})); },
  async updateReviewAction(id,patch) { must(await db().rpc('update_review_action',{_id:id,_patch:patch})); },
  async listCampaigns() { const rows=must<Row[]>(await db().from('campaigns').select('*').eq('restaurant_id',rid()));return rows.map(r=>({...r['payload'] as Campaign,id:s(r['id']),restaurantId:s(r['restaurant_id'])})); },
  async saveCampaign(c) {validateCampaign(c);must(await db().rpc('save_campaign',{_restaurant_id:rid(),_payload:c})); },
  async mergeGuests(targetId,sourceId) { must(await db().rpc('merge_guests',{_target:targetId,_source:sourceId})); },
  async getSession() {
    const { data } = await db().auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    const [member, profile, role] = await Promise.all([
      db().from("restaurant_members").select("restaurant_id, role").eq("user_id", user.id).order("created_at").limit(1).maybeSingle(),
      db().from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
      db().from("user_roles").select("role").eq("user_id", user.id).eq("role", "platform_admin").maybeSingle(),
    ]);
    let m = member.data as Row | null;
    if(currentRestaurantId){const selected=await db().from("restaurant_members").select("restaurant_id, role").eq("user_id",user.id).eq("restaurant_id",currentRestaurantId).maybeSingle();if(selected.data)m=selected.data as Row;}
    // A restaurant registered from the business page is created on the first signed-in visit
    // (straight after sign-up, or after the owner confirms their email).
    if (!m && !role.data && typeof user.user_metadata?.["restaurant_name"] === "string") {
      const created = await db().rpc("register_restaurant");
      fail(created.error);
      const result = created.data as Row | null;
      if (result?.["created"]) startSetupGuide(user.id);
      m = (await db().from("restaurant_members").select("restaurant_id, role").eq("user_id", user.id).order("created_at").limit(1).maybeSingle()).data as Row | null;
    }
    if (!m && !role.data) return null;
    currentRestaurantId = m ? s(m["restaurant_id"]) : null;
    const session: Session = {
      userId: user.id,
      name: s((profile.data as Row | null)?.["full_name"]) || user.email || "",
      email: user.email ?? "",
      role: (m ? s(m["role"]) : "owner") as Session["role"],
      restaurantId: currentRestaurantId ?? "",
      platformAdmin: Boolean(role.data),
    };
    return session;
  },
  async signIn(email, password) {
    const { error } = await db().auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    const session = await supabaseRepository.getSession();
    if (!session) throw new Error("This account is not part of a restaurant team yet.");
    return session;
  },
  async registerRestaurant(input) {
    if (Object.keys(registrationProblems({ ...input, password2: input.password })).length) throw new BookingError("invalid_name");
    const email = input.email.trim().toLowerCase();
    const { data, error } = await db().auth.signUp({
      email,
      password: input.password,
      options: {
        emailRedirectTo: `${window.location.origin}/settings`,
        // Read once by the register_restaurant() database function; the restaurant can change all of it later.
        data: {
          full_name: input.ownerName.trim(),
          restaurant_name: input.restaurantName.trim(),
          restaurant_phone: normalizePhone(input.phone) ?? input.phone.trim(),
          restaurant_slug: slugFromName(input.restaurantName),
          language: input.lang,
        },
      },
    });
    if (error?.code === "email_address_invalid") throw new BookingError("email_rejected");
    if (error) throw /already|registered|exists/i.test(error.message) ? new BookingError("email_taken") : new Error(error.message);
    // With email confirmation on, Supabase returns no session (and no identities for an existing address).
    if (data.user && data.user.identities?.length === 0) throw new BookingError("email_taken");
    if (!data.session) return { confirmEmail: email };
    const session = await supabaseRepository.getSession();
    if (!session) throw new Error("Restaurant registration did not complete.");
    return { session };
  },
  async signOut() {
    currentRestaurantId = null;
    await db().auth.signOut();
  },
  async changePassword(password) {
    const { error } = await db().auth.updateUser({ password });
    if (error) throw new Error(error.message);
  },
  async addTeamMember(input) {
    fail((await db().rpc("add_team_member", {
      _restaurant_id: rid(), _name: input.name, _email: input.email, _password: input.password, _role: input.role,
      _lang: (await supabaseRepository.getRestaurant()).defaultLang,
    })).error);
  },
  async setTeamRole(id, role) {
    // RLS silently skips rows the caller may not change, so ask for the changed row back.
    must(await db().from("restaurant_members").update({ role }).eq("restaurant_id", rid()).eq("user_id", id).neq("role", "owner").select("id").maybeSingle());
  },
  async removeTeamMember(id) {
    must(await db().from("restaurant_members").delete().eq("restaurant_id", rid()).eq("user_id", id).neq("role", "owner").select("id").maybeSingle());
  },

  async getRestaurant() {
    return mapRestaurant(must(await db().from("restaurants").select("*").eq("id", rid()).single()));
  },
  async updateRestaurant(patch) {
    if (patch.slug !== undefined && !isBookingSlug(patch.slug)) throw new BookingError("invalid_slug");
    const row: Row = {};
    if (patch.name) Object.assign(row, { name_am: patch.name.am, name_en: patch.name.en, name_ru: patch.name.ru });
    if (patch.description) Object.assign(row, { description_am: patch.description.am, description_en: patch.description.en, description_ru: patch.description.ru });
    if (patch.address) Object.assign(row, { address_am: patch.address.am, address_en: patch.address.en, address_ru: patch.address.ru });
    if(patch.latitude!==undefined)row["latitude"]=patch.latitude;if(patch.longitude!==undefined)row["longitude"]=patch.longitude;
    if (patch.phone !== undefined) row["phone"] = patch.phone;
    if (patch.email !== undefined) row["email"] = patch.email;
    if (patch.slug !== undefined) row["slug"] = patch.slug;
    if (patch.defaultLang !== undefined) row["default_lang"] = patch.defaultLang;
    if (patch.logoUrl !== undefined) row["logo_url"] = patch.logoUrl;
    if (patch.photoUrls !== undefined) row["photo_urls"] = patch.photoUrls;
    if (patch.publicReviewLinks !== undefined) row["public_review_links"] = patch.publicReviewLinks;
    if (patch.menu !== undefined) row["menu"] = patch.menu;
    const result = await db().from("restaurants").update(row).eq("id", rid()).select("*").single();
    if (patch.slug !== undefined && result.error?.code === "23505") throw new BookingError("slug_taken");
    return mapRestaurant(must(result));
  },
  async uploadFile(kind, file) {
    const bucket = kind === "guest_import" ? "guest-imports" : "restaurant-media";
    const path = `${rid()}/${kind}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
    const up = await db().storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type });
    if (up.error) throw new Error(up.error.message);
    await db().from("media_uploads").insert({ restaurant_id: rid(), kind, storage_path: path, file_name: file.name, mime_type: file.type });
    return db().storage.from(bucket).getPublicUrl(path).data.publicUrl;
  },

  async getFloor() {
    const [z, t, c, el] = await Promise.all([
      db().from("zones").select("*").eq("restaurant_id", rid()).order("sort"),
      db().from("dining_tables").select("*").eq("restaurant_id", rid()).eq("active", true),
      db().from("table_combinations").select("*, table_combination_members(table_id)").eq("restaurant_id", rid()),
      db().from("floor_elements").select("*").eq("restaurant_id", rid()),
    ]);
    fail(z.error); fail(t.error); fail(c.error); fail(el.error);
    return {
      zones: ((z.data ?? []) as Row[]).map(mapZone),
      tables: ((t.data ?? []) as Row[]).map(mapTable),
      combinations: ((c.data ?? []) as Row[]).map((r): TableCombination => ({
        id: s(r["id"]), restaurantId: s(r["restaurant_id"]), name: s(r["name"]), minSeats: n(r["min_seats"]), maxSeats: n(r["max_seats"]),
        tableIds: ((r["table_combination_members"] as { table_id: string }[] | null) ?? []).map((m) => m.table_id),
      })),
      elements: ((el.data ?? []) as Row[]).map(mapElement),
    };
  },
  async saveFloor(floor) {
    fail((await db().rpc("save_floor", {
      _restaurant_id: rid(),
      _zones: floor.zones.map((z) => ({ id: z.id, name_am: z.name.am, name_en: z.name.en, name_ru: z.name.ru, sort: z.sort, background_url: z.backgroundUrl, canvas_width: z.canvasWidth ?? 1000, canvas_height: z.canvasHeight ?? 620 })),
      _tables: floor.tables.map((t) => ({ id: t.id, zone_id: t.zoneId, label: t.label, shape: t.shape, min_seats: t.minSeats, max_seats: t.maxSeats, x: t.x, y: t.y, w: t.w, h: t.h, rotation: t.rotation, attributes: t.attributes, online_bookable: t.onlineBookable })),
      _combinations: floor.combinations.map((c) => ({ id: c.id, name: c.name, min_seats: c.minSeats, max_seats: c.maxSeats, table_ids: c.tableIds })),
      _elements: floor.elements.map((e) => ({ id: e.id, zone_id: e.zoneId, kind: e.kind, label: e.label, x: e.x, y: e.y, w: e.w, h: e.h, rotation: e.rotation })),
    })).error);
  },
  async getLiveStatuses() {
    const res = await db().from("table_live_status").select("*").eq("restaurant_id", rid());
    fail(res.error);
    return ((res.data ?? []) as Row[]).map((r) => ({ tableId: s(r["table_id"]), status: s(r["status"]) as never, since: s(r["since"]) }));
  },
  async setTableStatus(tableId, status) {
    fail((await db().rpc("set_table_status", { _table_id: tableId, _status: status })).error);
  },

  async getSettings() {
    const id = rid();
    const [sh, sd, b, tt, ns, mt, au, mem, imp] = await Promise.all([
      db().from("shifts").select("*").eq("restaurant_id", id).order("sort"),
      db().from("special_days").select("*").eq("restaurant_id", id).order("day"),
      db().from("booking_settings").select("*").eq("restaurant_id", id).single(),
      db().from("turn_time_rules").select("*").eq("restaurant_id", id).order("min_party"),
      db().from("notification_settings").select("*").eq("restaurant_id", id).single(),
      db().from("message_templates").select("*").eq("restaurant_id", id).is("channel", null),
      db().from("automations").select("*").eq("restaurant_id", id),
      db().from("restaurant_members").select("*").eq("restaurant_id", id),
      db().from("guest_imports").select("*").eq("restaurant_id", id).order("created_at", { ascending: false }).limit(20),
    ]);
    fail(sh.error);
    fail(sd.error);
    const bk = must(b);
    const nt = must(ns);
    const templates = new Map<TemplateKind, { am: string; en: string; ru: string }>();
    for (const r of (mt.data ?? []) as Row[]) {
      const k = s(r["kind"]) as TemplateKind;
      const cur = templates.get(k) ?? { am: "", en: "", ru: "" };
      cur[s(r["lang"]) as Lang] = s(r["body"]);
      templates.set(k, cur);
    }
    const out: RestaurantSettings = {
      reviewAlerts: (bk["review_alerts"] as RestaurantSettings["reviewAlerts"]) ?? {threshold:3,roles:["owner","manager","host"],email:false,whatsapp:false},
      automaticGuestLabels: bk["automatic_guest_labels"] !== false,
      autoLabels: normalizeAutoLabelRules(bk["auto_label_rules"]),
      shifts: ((sh.data ?? []) as Row[]).map(mapShift),
      specialDays: ((sd.data ?? []) as Row[]).map((r) => ({ id: s(r["id"]), date: s(r["day"]), closed: Boolean(r["closed"]), note: s(r["note"]), closedPeriods: closedPeriods(r["closed_periods"]) })),
      booking: {
        highRiskAction:(s(bk["high_risk_action"])||"off") as import("@/lib/domain/growth-analytics").HighRiskAction,guestsPerWaiter:n(bk["guests_per_waiter"])||20,
        eventConfirmation: (s(bk["event_confirmation"])||"manual") as "manual"|"auto"|"party_size",eventAutoConfirmMax:n(bk["event_auto_confirm_max"]),shortVisitsEnabled:bk["short_visits_enabled"]===true,minimumVisitMinutes:n(bk["minimum_visit_minutes"]),clearingMinutes:n(bk["clearing_minutes"]),
        maxPartyOnline: n(bk["max_party_online"]), bookingWindowDays: n(bk["booking_window_days"]), minNoticeMinutes: n(bk["min_notice_minutes"]),
        defaultTurnMinutes: n(bk["default_turn_minutes"]),
        turnTimes: ((tt.data ?? []) as Row[]).map((r) => ({ minParty: n(r["min_party"]), maxParty: n(r["max_party"]), minutes: n(r["minutes"]) })),
        depositEnabled: Boolean(bk["deposit_enabled"]), depositFromParty: n(bk["deposit_from_party"]), depositPerGuestAmd: n(bk["deposit_per_guest_amd"]),
        depositProvider: s(bk["deposit_provider"]) as RestaurantSettings["booking"]["depositProvider"],
        seating: mapSeating(bk),
      },
      notifications: {
        reminderLeadMinutes: n(nt["reminder_lead_minutes"]),
        secondReminderLeadMinutes: (nt["second_reminder_lead_minutes"] as number | null) ?? null,
        channels: { whatsapp: Boolean(nt["whatsapp_enabled"]), sms: Boolean(nt["sms_enabled"]), email: Boolean(nt["email_enabled"]) },
        sendConfirmation: Boolean(nt["send_confirmation"]), askToConfirm: Boolean(nt["ask_to_confirm"]),
      },
      templates: [...templates.entries()].map(([kind, body]) => ({ kind, body })),
      automations: ((au.data ?? []) as Row[]).map((r) => ({ kind: s(r["kind"]) as never, enabled: Boolean(r["enabled"]), days: n(r["days"]) })),
      team: ((mem.data ?? []) as Row[]).map((r) => ({ id: s(r["user_id"]), name: s(r["display_name"]), email: s(r["email"]), role: s(r["role"]) as never })),
      imports: ((imp.data ?? []) as Row[]).map((r) => ({ id: s(r["id"]), fileName: s(r["file_name"]), created: n(r["created_count"]), merged: n(r["merged_count"]), skipped: n(r["skipped_count"]), at: s(r["created_at"]) })),
    };
    return out;
  },
  async listGuestNotifications() {
    const result = await db().from("guest_notifications").select("*").eq("restaurant_id", rid()).order("created_at");
    fail(result.error);
    return ((result.data ?? []) as Row[]).map(mapGuestNotification);
  },
  async saveGuestNotification(input, id) {
    const n = normalizeGuestNotification(input);
    const values = { name: n.name, trigger: n.trigger, offset: n.offset, send_time: n.sendTime, channel: n.channel, body_am: n.body.am, body_en: n.body.en, body_ru: n.body.ru, enabled: n.enabled, require_consent: n.requireConsent };
    const result = id ? await db().from("guest_notifications").update(values).eq("restaurant_id", rid()).eq("id", id).select("*").single() : await db().from("guest_notifications").insert({ ...values, restaurant_id: rid() }).select("*").single();
    return mapGuestNotification(must(result) as Row);
  },
  async deleteGuestNotification(id) {
    fail((await db().from("guest_notifications").delete().eq("restaurant_id", rid()).eq("id", id)).error);
  },
  async updateSettings(patch) {
    const id = rid();
    if (patch.reviewAlerts) fail((await db().from("booking_settings").update({review_alerts:patch.reviewAlerts}).eq("restaurant_id",id)).error);
    if (patch.autoLabels) fail((await db().from("booking_settings").update({ auto_label_rules: normalizeAutoLabelRules(patch.autoLabels) }).eq("restaurant_id", id)).error);
    if (patch.automaticGuestLabels !== undefined) fail((await db().from("booking_settings").update({ automatic_guest_labels: patch.automaticGuestLabels }).eq("restaurant_id", id)).error);
    if (patch.booking) {
      const b = patch.booking;
      fail((await db().from("booking_settings").update({
        high_risk_action:b.highRiskAction??"off",guests_per_waiter:b.guestsPerWaiter??20,
        event_confirmation:b.eventConfirmation??"manual",event_auto_confirm_max:b.eventAutoConfirmMax??12,short_visits_enabled:b.shortVisitsEnabled??false,minimum_visit_minutes:b.minimumVisitMinutes??60,clearing_minutes:b.clearingMinutes??15,
        max_party_online: b.maxPartyOnline, booking_window_days: b.bookingWindowDays, min_notice_minutes: b.minNoticeMinutes,
        default_turn_minutes: b.defaultTurnMinutes, deposit_enabled: b.depositEnabled, deposit_from_party: b.depositFromParty,
        deposit_per_guest_amd: b.depositPerGuestAmd, deposit_provider: b.depositProvider,
        ...(b.seating ? { seating_mode: b.seating.mode, total_seats: b.seating.totalSeats, max_new_covers: b.seating.maxNewCovers, pacing_minutes: b.seating.pacingMinutes } : {}),
      }).eq("restaurant_id", id)).error);
      fail((await db().from("turn_time_rules").delete().eq("restaurant_id", id)).error);
      if (b.turnTimes.length) fail((await db().from("turn_time_rules").insert(b.turnTimes.map((t) => ({ restaurant_id: id, min_party: t.minParty, max_party: t.maxParty, minutes: t.minutes })))).error);
    }
    if (patch.notifications) {
      const x = patch.notifications;
      fail((await db().from("notification_settings").update({
        reminder_lead_minutes: x.reminderLeadMinutes, second_reminder_lead_minutes: x.secondReminderLeadMinutes,
        whatsapp_enabled: x.channels.whatsapp, sms_enabled: x.channels.sms, email_enabled: x.channels.email,
        send_confirmation: x.sendConfirmation, ask_to_confirm: x.askToConfirm,
      }).eq("restaurant_id", id)).error);
    }
    if (patch.shifts !== undefined || patch.specialDays !== undefined) {
      fail((await db().rpc("save_opening_hours", {
        _restaurant_id: id,
        _shifts: patch.shifts?.map((x, i) => ({
        id: x.id, restaurant_id: id, name_am: x.name.am, name_en: x.name.en, name_ru: x.name.ru, weekdays: x.weekdays, start_time: x.start,
        end_time: x.end, last_seating: x.lastSeating, interval_minutes: x.intervalMinutes, max_covers_per_slot: x.maxCoversPerSlot, sort: i,
        })) ?? null,
        _special_days: patch.specialDays?.map((d) => ({ day: d.date, closed: d.closed, note: d.note, closed_periods: d.closedPeriods ?? [] })) ?? null,
      })).error);
    }
    if (patch.templates) {
      fail((await db().from("message_templates").upsert(
        patch.templates.flatMap((t) => (["am", "en", "ru"] as const).map((lang) => ({ restaurant_id: id, kind: t.kind, lang, channel: null, body: t.body[lang] || t.body.en }))),
        { onConflict: "restaurant_id,kind,lang,channel" },
      )).error);
    }
    if (patch.automations) {
      fail((await db().from("automations").upsert(patch.automations.map((a) => ({ restaurant_id: id, kind: a.kind, enabled: a.enabled, days: a.days })), { onConflict: "restaurant_id,kind" })).error);
    }
  },

  async listReservations({ from, to }) {
    const res = await db().from("reservations").select(RES_SELECT).eq("restaurant_id", rid()).gte("starts_at", from).lt("starts_at", to).order("starts_at");
    fail(res.error);
    const [events,floor,settings]=await Promise.all([supabaseRepository.listEvents(),supabaseRepository.getFloor(),supabaseRepository.getSettings()]);
    return [...((res.data ?? []) as Row[]).map(mapReservation),...eventReservations(events,floor.tables,seatingOf(settings.booking).totalSeats).filter(e=>e.start>=from && e.start<to)];
  },
  async createReservation(input) {
    const r = must(await db().rpc("host_create_reservation", {
      _restaurant_id: rid(), _guest_id: input.guest.guestId ?? null, _phone: input.guest.phone, _first_name: input.guest.firstName,
      _last_name: input.guest.lastName, _email: input.guest.email ?? null, _party: input.partySize, _starts_at: input.start,
      _duration: input.durationMinutes ?? null, _table_ids: input.tableIds?.length ? input.tableIds : null, _source: input.source,
      _channel: input.notifyChannel, _occasion: input.occasion ?? null, _requests: input.requests ?? null, _status: input.status ?? "confirmed",
      _lang: input.guest.language ?? "am",
    })) as Row;
    return mapReservation(must(await db().from("reservations").select(RES_SELECT).eq("id", s(r["id"])).single()));
  },
  async updateReservation(id, patch) {
    if (patch.start !== undefined || patch.tableIds !== undefined || patch.durationMinutes !== undefined || patch.partySize !== undefined) {
      fail((await db().rpc("move_reservation", { _id: id, _starts_at: patch.start ?? null, _duration: patch.durationMinutes ?? null, _table_ids: patch.tableIds ?? null, _party: patch.partySize ?? null })).error);
    }
    if (patch.status) fail((await db().rpc("set_reservation_status", { _id: id, _status: patch.status })).error);
    if (patch.requests !== undefined || patch.occasion !== undefined || patch.notifyChannel !== undefined || patch.guestConfirmed !== undefined) {
      fail((await db().rpc("update_reservation_details", {
        // null keeps the stored value; an empty string clears it.
        _id: id, _requests: patch.requests === undefined ? null : patch.requests ?? "", _occasion: patch.occasion === undefined ? null : patch.occasion ?? "",
        _channel: patch.notifyChannel ?? null, _guest_confirmed: patch.guestConfirmed ?? null,
      })).error);
    }
    return mapReservation(must(await db().from("reservations").select(RES_SELECT).eq("id", id).single()));
  },

  async listGuests() {
    const [g, st] = await Promise.all([
      db().from("guests").select(GUEST_SELECT).eq("restaurant_id", rid()).order("updated_at", { ascending: false }).limit(5000),
      db().from("guest_stats").select("*").eq("restaurant_id", rid()).limit(5000),
    ]);
    fail(g.error); fail(st.error);
    const stats = new Map(((st.data ?? []) as Row[]).map((r) => [s(r["guest_id"]), r]));
    return ((g.data ?? []) as Row[]).map((r) => ({ ...mapGuest(r), stats: mapStats(stats.get(s(r["id"]))) }));
  },
  async getGuest(id) {
    const [g, st, notes, res, reviews] = await Promise.all([
      db().from("guests").select(GUEST_SELECT).eq("id", id).single(),
      db().from("guest_stats").select("*").eq("guest_id", id).maybeSingle(),
      db().from("guest_notes").select("*").eq("guest_id", id).order("pinned", { ascending: false }).order("created_at", { ascending: false }),
      db().from("reservations").select(RES_SELECT).eq("guest_id", id).order("starts_at", { ascending: false }),
      db().from("reviews").select("*").eq("guest_id", id).order("created_at", { ascending: false }),
    ]);
    return {
      guest: mapGuest(must(g) as Row),
      stats: mapStats((st.data as Row | null) ?? undefined),
      notes: ((notes.data ?? []) as Row[]).map((r): GuestNote => ({ id: s(r["id"]), guestId: s(r["guest_id"]), body: s(r["body"]), pinned: Boolean(r["pinned"]), author: s(r["author_name"]), createdAt: s(r["created_at"]) })),
      reservations: ((res.data ?? []) as Row[]).map(mapReservation),
      reviews: ((reviews.data ?? []) as Row[]).map(mapReview),
    };
  },
  async saveGuest(input) {
    const row = {
      restaurant_id: rid(), phone_e164: input.phone || null, first_name: input.firstName, last_name: input.lastName, email: input.email,
      language: input.language, birthday: input.birthday, anniversary: input.anniversary, marketing_consent: input.marketingConsent,
      preferred_channel: input.preferredChannel, ...(input.source ? { source: input.source } : {}),
    };
    const saved = input.id
      ? must(await db().from("guests").update(row).eq("id", input.id).select("*").single())
      : must(await db().from("guests").insert(row).select("*").single());
    const id = s((saved as Row)["id"]);
    fail((await db().from("guest_tag_links").delete().eq("guest_id", id)).error);
    if (input.tagIds.length) fail((await db().from("guest_tag_links").insert(input.tagIds.map((tag_id) => ({ guest_id: id, tag_id })))).error);
    return { ...mapGuest(saved as Row), tagIds: input.tagIds };
  },
  async addNote(guestId, body, pinned) {
    const { data } = await db().auth.getUser();
    fail((await db().from("guest_notes").insert({ restaurant_id: rid(), guest_id: guestId, body, pinned, author_id: data.user?.id ?? null, author_name: data.user?.email ?? "" })).error);
  },
  async addNoteWithLabels(guestId, body, labels) {
    fail((await db().rpc("save_guest_note_labels", { _restaurant_id: rid(), _guest_id: guestId, _body: body, _labels: labels })).error);
  },
  async setNotePinned(noteId, pinned) {
    fail((await db().from("guest_notes").update({ pinned }).eq("id", noteId)).error);
  },
  async deleteNote(noteId) {
    fail((await db().from("guest_notes").delete().eq("id", noteId)).error);
  },
  async listTags() {
    const res = await db().from("guest_tags").select("*").eq("restaurant_id", rid());
    fail(res.error);
    return ((res.data ?? []) as Row[]).map(mapTag);
  },
  async createTag(tag) {
    if (!tag.name.en.trim() && !tag.name.am.trim() && !tag.name.ru.trim()) throw new BookingError("invalid_name");
    return mapTag(must(await db().from("guest_tags").insert({ restaurant_id: rid(), name_am: tag.name.am, name_en: tag.name.en, name_ru: tag.name.ru, category: tag.category, color: tag.color, guest_id: tag.guestId ?? null }).select("*").single()) as Row);
  },
  async updateTag(id, tag) {
    if (!tag.name.en.trim() && !tag.name.am.trim() && !tag.name.ru.trim()) throw new BookingError("invalid_name");
    return mapTag(must(await db().from("guest_tags").update({ name_am: tag.name.am, name_en: tag.name.en, name_ru: tag.name.ru, category: tag.category, color: tag.color, guest_id: tag.guestId ?? null }).eq("restaurant_id", rid()).eq("id", id).select("*").single()) as Row);
  },
  async deleteTag(id) {
    fail((await db().from("guest_tags").delete().eq("restaurant_id", rid()).eq("id", id)).error);
  },
  async importGuests(fileName, plan) {
    const rows = [...plan.create, ...plan.merge.map((m) => m.data)].map((g) => ({ phone: g.phone, first_name: g.firstName, last_name: g.lastName, email: g.email, birthday: g.birthday, notes: g.notes, tags: g.tags }));
    const r = must(await db().rpc("import_guests", { _restaurant_id: rid(), _file_name: fileName, _rows: rows })) as Row;
    return { id: s(r["id"]), fileName, created: n(r["created_count"]), merged: n(r["merged_count"]), skipped: n(r["skipped_count"]) + plan.skipped.length, at: s(r["created_at"]) };
  },

  async listWaitlist() {
    const res = await db().from("waitlist_entries").select("*").eq("restaurant_id", rid()).eq("status", "waiting").order("added_at");
    fail(res.error);
    return ((res.data ?? []) as Row[]).map(mapWaitlist);
  },
  async addToWaitlist(e) {
    return mapWaitlist(must(await db().rpc("add_waitlist_entry", { _restaurant_id: rid(), ...waitlistArgs(e) })));
  },
  async updateWaitlistEntry(id, e) {
    fail((await db().rpc("update_waitlist_entry", { _id: id, ...waitlistArgs(e) })).error);
  },
  async updateWaitlist(id, status) {
    fail((await db().from("waitlist_entries").update({ status }).eq("restaurant_id", rid()).eq("id", id)).error);
  },
  async notifyWaitlist(id) {
    fail((await db().rpc("notify_waitlist_entry", { _id: id })).error);
  },
  async seatWaitlist(id, tableIds) {
    const reservationId = must<string>(await db().rpc("seat_waitlist_entry", { _id: id, _table_ids: tableIds.length ? tableIds : null }));
    return mapReservation(must(await db().from("reservations").select(RES_SELECT).eq("id", reservationId).single()));
  },

  async listMessages() {
    const res = await db().from("notification_outbox").select("*").eq("restaurant_id", rid()).order("send_at", { ascending: false }).limit(500);
    fail(res.error);
    return ((res.data ?? []) as Row[]).map((r): OutboxMessage => ({
      id: s(r["id"]), reservationId: (r["reservation_id"] as string | null) ?? null, guestId: s(r["guest_id"]), channel: s(r["channel"]) as Channel,
      kind: s(r["kind"]) as TemplateKind, sendAt: s(r["send_at"]), status: s(r["status"]) as OutboxMessage["status"], body: s(r["body"]),
      reply: (r["reply"] as OutboxMessage["reply"]) ?? null,
    }));
  },

  async getPublicRestaurant(slug) {
    const ctx = (await db().rpc("get_public_booking_context", { _slug: slug, _day: new Date().toISOString().slice(0, 10) })).data as Row | null;
    if (!ctx) return null;
    const b = (ctx["booking"] ?? {}) as Row;
    return {
      zones:(ctx["zones"]??[]) as {id:string;name:import("@/lib/domain/types").L10n}[],
      restaurant: mapRestaurant(ctx["restaurant"] as Row),
      shifts: ((ctx["shifts"] ?? []) as Row[]).map(mapShift),
      specialDays: ((ctx["special_days"] ?? []) as Row[]).map((r) => ({ id: s(r["id"]), date: s(r["day"]), closed: Boolean(r["closed"]), note: "", closedPeriods: closedPeriods(r["closed_periods"]) })),
      booking: {
        eventConfirmation: (s(b["event_confirmation"])||"manual") as "manual"|"auto"|"party_size",eventAutoConfirmMax:n(b["event_auto_confirm_max"]),shortVisitsEnabled:b["short_visits_enabled"]===true,minimumVisitMinutes:n(b["minimum_visit_minutes"]),clearingMinutes:n(b["clearing_minutes"]),
        maxPartyOnline: n(b["max_party_online"]), bookingWindowDays: n(b["booking_window_days"]), minNoticeMinutes: n(b["min_notice_minutes"]),
        defaultTurnMinutes: n(b["default_turn_minutes"]),
        turnTimes: ((ctx["turn_times"] ?? []) as Row[]).map((r) => ({ minParty: n(r["min_party"]), maxParty: n(r["max_party"]), minutes: n(r["minutes"]) })),
        depositEnabled: Boolean(b["deposit_enabled"]), depositFromParty: n(b["deposit_from_party"]), depositPerGuestAmd: n(b["deposit_per_guest_amd"]),
        depositProvider: (s(b["deposit_provider"]) || "idram") as "idram",
        seating: mapSeating(b),
      },
      channels: (ctx["channels"] as Record<Channel, boolean>) ?? { whatsapp: true, sms: true, email: true },
    };
  },
  async getPublicSlots(slug,day,partySize) {return must<import('@/lib/domain/slots').Slot[]>(await db().rpc("get_public_slots",{_slug:slug,_day:day,_party:partySize}));},
  async createPublicReservation(slug, input) {
    const token = must<string>(await db().rpc("create_public_reservation_attributed", {
      _entry_channel:input.entryChannel??"other",
      _slug: slug, _party: input.partySize, _starts_at: input.start, _first_name: input.firstName, _last_name: input.lastName,
      _phone: input.phone, _email: input.email, _channel: input.notifyChannel, _occasion: input.occasion, _requests: input.requests,
      _consent: input.marketingConsent, _lang: input.language, _accepted_duration:input.acceptedDurationMinutes??null,_short_accepted:input.shortVisitAccepted??false,
    }));
    return { manageToken: token };
  },
  async getReservationByToken(token) {
    const res = await db().rpc("get_reservation_by_token", { _token: token });
    fail(res.error);
    const d = res.data as Row | null;
    if (!d) return null;
    const r = d["reservation"] as Row;
    const rest = d["restaurant"] as Row;
    return {
      reservation: { riskReconfirmRequested:r["risk_reconfirm_requested"]===true,id: s(r["id"]), partySize: n(r["party_size"]), start: s(r["starts_at"]), end:s(r["ends_at"]), acceptedDurationMinutes:r["accepted_duration_minutes"]==null?null:n(r["accepted_duration_minutes"]), status: s(r["status"]) as Reservation["status"], guestConfirmed: Boolean(r["guest_confirmed"]), notifyChannel: s(r["notify_channel"]) as Channel },
      restaurant: { name: l10n(rest, "name"), address: l10n(rest, "address"), phone: s(rest["phone"]), slug: s(rest["slug"]), logoUrl: (rest["logo_url"] as string | null) ?? null },
      guestFirstName: s(d["guest_first_name"]),
    };
  },
  async respondByToken(token, action) {
    fail((await db().rpc("respond_by_token", { _token: token, _action: action })).error);
  },

  async listReviews() {
    const res = await db().from("reviews").select("*").eq("restaurant_id", rid()).order("created_at", { ascending: false }).limit(1000);
    fail(res.error);
    return ((res.data ?? []) as Row[]).map(mapReview);
  },
  async listGoogleReviews() {
    const res = await db().from("google_reviews").select("*").eq("restaurant_id", rid()).order("created_at", { ascending: false }).limit(1000);
    fail(res.error);
    return ((res.data ?? []) as Row[]).map((r): GoogleReview => ({
      id: s(r["id"]), authorName: s(r["author_name"]), rating: n(r["rating"]), comment: (r["comment"] as string | null) ?? null,
      language: (s(r["language"]) || "en") as Lang, reply: (r["reply"] as string | null) ?? null, createdAt: s(r["created_at"]),
      sample: s(r["external_id"]).startsWith("sample-"),
    }));
  },
  async getReviewByToken(token) {
    const res = await db().rpc("get_review_by_token", { _token: token });
    fail(res.error);
    const d = res.data as Row | null;
    if (!d) return null;
    const rest = d["restaurant"] as Row;
    const review = d["review"] as Row | null;
    return {
      restaurant: { name: l10n(rest, "name"), slug: s(rest["slug"]), logoUrl: (rest["logo_url"] as string | null) ?? null, phone: s(rest["phone"]), publicReviewLinks: (rest["public_review_links"] as Restaurant["publicReviewLinks"]) ?? {google:"",tripadvisor:""} },
      visit: { start: s(d["starts_at"]), partySize: n(d["party_size"]) },
      guestFirstName: s(d["guest_first_name"]),
      state: s(d["state"]) as Exclude<ReviewState, "none">,
      review: review ? mapReviewInput(review) : null,
    };
  },
  async submitReviewByToken(token, input) {
    fail((await db().rpc("submit_review_by_token", { _token: token, ...reviewArgs(input) })).error);
  },

  // Phone codes come from Supabase phone sign-in; its "Send SMS" hook points at the
  // whatsapp edge function, which delivers them by WhatsApp.
  async getGuestAccount() {
    const { data } = await db().auth.getSession();
    if (!data.session?.user) return null;
    const res = await db().from("guest_accounts").select("*").eq("user_id", data.session.user.id).maybeSingle();
    return res.data ? mapAccount(res.data as Row) : null;
  },
  async requestGuestCode(phone, _channel, language) {
    const e164 = normalizePhone(phone);
    if (!e164) throw new BookingError("invalid_phone");
    const { error } = await db().auth.signInWithOtp(language ? { phone: e164, options: { data: { language } } } : { phone: e164 });
    if (error) throw new Error(error.message);
    return { demoCode: null };
  },
  async requestOwnerPhoneCode(phone, language) {
    const e164 = normalizePhone(phone);
    if (!e164) throw new BookingError("invalid_phone");
    const { error } = await db().auth.updateUser({ phone: e164, data: { language } });
    if (error) throw new Error(error.message);
    return { demoCode: null };
  },
  async verifyOwnerPhoneCode(phone, code) {
    const e164 = normalizePhone(phone);
    if (!e164) throw new BookingError("invalid_phone");
    const { error } = await db().auth.verifyOtp({ phone: e164, token: code.trim(), type: "phone_change" });
    if (error) throw new BookingError("invalid_code");
  },
  async verifyGuestCode(phone, code) {
    const e164 = normalizePhone(phone);
    if (!e164) throw new BookingError("invalid_phone");
    const { error } = await db().auth.verifyOtp({ phone: e164, token: code.trim(), type: "sms" });
    if (error) throw new BookingError("invalid_code");
    const res = await db().rpc("ensure_guest_account");
    return mapAccount(must(res));
  },
  async updateGuestAccount(patch) {
    const { data } = await db().auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new BookingError("not_found");
    if (!patch.firstName.trim()) throw new BookingError("invalid_name");
    return mapAccount(must(await db().from("guest_accounts").update({ first_name: patch.firstName.trim(), last_name: patch.lastName.trim(), email: patch.email?.trim() || null, language: patch.language }).eq("user_id", id).select("*").single()));
  },
  async signOutGuest() {
    await db().auth.signOut();
  },
  async deleteGuestAccount() {
    fail((await db().rpc("delete_my_guest_account")).error);
    await db().auth.signOut();
  },
  async listMyBookings() {
    const res = await db().rpc("my_guest_bookings");
    fail(res.error);
    return ((res.data ?? []) as Row[]).map((r): MyBooking => {
      const rest = r["restaurant"] as Row;
      const review = r["review"] as Row | null;
      return {
        id: s(r["id"]), start: s(r["starts_at"]), end: s(r["ends_at"]), partySize: n(r["party_size"]), status: s(r["status"]) as Reservation["status"],
        guestConfirmed: Boolean(r["guest_confirmed"]),
        restaurant: { name: l10n(rest, "name"), slug: s(rest["slug"]), address: l10n(rest, "address"), phone: s(rest["phone"]), logoUrl: (rest["logo_url"] as string | null) ?? null, publicReviewLinks: (rest["public_review_links"] as Restaurant["publicReviewLinks"]) ?? { google: "", tripadvisor: "" } },
        manageToken: (r["manage_token"] as string | null) ?? null,
        review: review ? mapReviewInput(review) : null,
        reviewState: s(r["review_state"]) as ReviewState,
      };
    });
  },
  async submitMyReview(reservationId, input) {
    fail((await db().rpc("submit_my_review", { _reservation_id: reservationId, ...reviewArgs(input) })).error);
  },

  async getHqBilling() { requireTablaAdmin(await supabaseRepository.getSession()); return must<HqBilling>(await db().rpc("hq_billing")); },
  async saveHqPlan(plan) { requireTablaAdmin(await supabaseRepository.getSession()); fail((await db().rpc("hq_save_plan", { _plan: plan })).error); },
  async saveHqSubscription(subscription) { requireTablaAdmin(await supabaseRepository.getSession()); fail((await db().rpc("hq_save_subscription", { _subscription: subscription })).error); },
  async listHqUsers() {
    requireTablaAdmin(await supabaseRepository.getSession());
    return (must<Row[]>(await db().rpc("hq_users"))).map((r) => ({ id: s(r["id"]), name: s(r["name"]), email: s(r["email"]), restaurantId: s(r["restaurant_id"]), restaurantName: l10n(r, "restaurant_name"), role: s(r["role"]) }));
  },
  async listHqActivity() {
    requireTablaAdmin(await supabaseRepository.getSession());
    return (must<Row[]>(await db().rpc("hq_activity"))).map((r) => ({ id: s(r["id"]), actor: s(r["actor"]), action: s(r["action"]), restaurantId: r["restaurant_id"] ? s(r["restaurant_id"]) : null, createdAt: s(r["created_at"]) }));
  },
  async getHqSettings() {
    requireTablaAdmin(await supabaseRepository.getSession());
    const r = must<Row>(await db().rpc("hq_get_settings"));
    return { supportEmail: s(r["support_email"]), supportPhone: s(r["support_phone"]) };
  },
  async saveHqSettings(settings: HqSettings) {
    requireTablaAdmin(await supabaseRepository.getSession());
    fail((await db().rpc("hq_save_settings", { _email: settings.supportEmail, _phone: settings.supportPhone })).error);
  },
  async updateHqRestaurant(id, input) {
    requireTablaAdmin(await supabaseRepository.getSession());
    fail((await db().rpc("hq_update_restaurant", { _id: id, _name: input.name, _slug: input.slug, _email: input.email, _phone: input.phone })).error);
  },
  async listRestaurants() {
    requireTablaAdmin(await supabaseRepository.getSession());
    return (must<Row[]>(await db().rpc("hq_restaurants"))).map((r) => ({ ...mapRestaurant(r), reservations30d: n(r["reservations30d"]), guests: n(r["guests"]), tables: n(r["tables"]) }));
  },
  async createRestaurant(input) {
    requireTablaAdmin(await supabaseRepository.getSession());
    if (!isBookingSlug(input.slug)) throw new BookingError("invalid_slug");
    return mapRestaurant(must(await db().from("restaurants").insert({ slug: input.slug, name_am: input.name.am, name_en: input.name.en, name_ru: input.name.ru, email: input.email, phone: input.phone }).select("*").single()) as Row);
  },
  async setRestaurantSuspended(id, suspended) {
    requireTablaAdmin(await supabaseRepository.getSession());
    fail((await db().rpc("hq_set_suspended", { _id: id, _suspended: suspended })).error);
  },
};
