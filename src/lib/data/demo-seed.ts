import type { RestaurantEvent } from "@/lib/domain/events";
import type { Incident } from "@/lib/domain/incidents";
import type { ReviewAction } from "@/lib/domain/review-actions";
import type { Campaign } from "@/lib/domain/campaigns";
import type { HqSettings, HqActivity, HqBilling } from "@/lib/domain/hq";
// Builds the demo restaurant (Areni House, Yerevan) relative to "now".
// Deterministic: same seed → same guests and bookings, only dates move with today.
import type {
  DiningTable,
  FloorElement,
  Guest,
  GuestAccount,
  GoogleReview,
  Lang,
  Review,
  GuestNote,
  GuestTag,
  GuestNotification,
  L10n,
  OutboxMessage,
  Reservation,
  Restaurant,
  RestaurantSettings,
  Session,
  TableCombination,
  TableLiveStatus,
  TableShape,
  WaitlistEntry,
  Zone,
} from "@/lib/domain/types";
import { assignTables } from "@/lib/domain/table-assign";
import { turnTimeFor } from "@/lib/domain/turn-time";
import { addMinutes, atMinutes, dateKey, monthDay, addDays } from "@/lib/domain/time";
import { planReservationMessages } from "@/lib/domain/reminders";
import { renderTemplate, templateBody } from "@/lib/domain/templates";
import { defaultSettings } from "./defaults";
import { SHAPE_SIZE } from "@/lib/domain/shapes";
import { reviewRequestAt, REVIEW_WINDOW_DAYS } from "@/lib/domain/reviews";

export const DEMO_VERSION = 4;
export const DEMO_RESTAURANT_ID = "rest-areni";
export const DEMO_SLUG = "areni-house";

export type DemoState = {
  growthSeeded?: boolean;
  groups?: import('@/lib/domain/restaurant-growth').RestaurantGroup[];
  menuItems?: import('@/lib/domain/restaurant-growth').MenuItem[];
  offers?: import('@/lib/domain/restaurant-growth').EventOffer[];
  paymentRequests?: import('@/lib/domain/restaurant-growth').PaymentRequest[];
  offerBookings?: {offerId:string;party:number;name:string;phone:string;token:string;expiresAt?:string}[];
  events?: RestaurantEvent[];
  crmSeeded?: boolean;
  /** Restaurants that already received their starting workflows and incident labels. */
  crmDefaults?: string[];
  incidents?: Incident[];
  reviewActions?: ReviewAction[];
  campaigns?: Campaign[];
  version: number;
  seededAt: string;
  session: Session | null;
  restaurants: Restaurant[];
  zones: Zone[];
  tables: DiningTable[];
  combinations: TableCombination[];
  /** Room elements on the floor map; filled by demoFloorElements() for older saved demos too. */
  elements?: FloorElement[];
  settings: Record<string, RestaurantSettings>;
  guests: Guest[];
  tags: GuestTag[];
  guestNotifications?: GuestNotification[];
  notes: GuestNote[];
  reservations: Reservation[];
  live: (TableLiveStatus & { restaurantId: string })[];
  waitlist: (WaitlistEntry & { restaurantId: string })[];
  outbox: (OutboxMessage & { restaurantId: string })[];
  /** Added later; filled by seedReviews() for older saved demos too. */
  reviews?: Review[];
  reviewLinks?: { token: string; reservationId: string; createdAt: string }[];
  guestAccounts?: GuestAccount[];
  /** Labels hosts typed in notes (:oat milk:); added later, so older saved demos get them too. */
  noteLabelsSeeded?: boolean;
  seatedExampleSeeded?: boolean;
  guestSession?: { accountId: string } | null;
  hqBilling?: HqBilling;
  hqSettings?: HqSettings;
  hqActivity?: HqActivity[];
  guestCodes?: { phone: string; code: string; expiresAt: string }[];
};

const l = (en: string, am: string, ru: string): L10n => ({ en, am, ru });

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeToken(rand: () => number): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < 20; i++) s += chars[Math.floor(rand() * chars.length)] ?? "x";
  return s;
}

export function buildDemoState(now: Date): DemoState {
  const rand = rng(20261225);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)] as T;
  const R = DEMO_RESTAURANT_ID;
  const today = dateKey(now);
  const createdAt = addMinutes(now, -200 * 1440).toISOString();

  const restaurants: Restaurant[] = [
    {
      id: R,
      slug: DEMO_SLUG,
      name: l("Areni House", "Արենի Հաուս", "Арени Хаус"),
      description: l(
        "Modern Armenian cuisine, wines from Areni and a terrace over Saryan street.",
        "Ժամանակակից հայկական խոհանոց, Արենիի գինիներ և տեռաս Սարյան փողոցի վրա։",
        "Современная армянская кухня, вина из Арени и терраса на улице Сарьяна.",
      ),
      address: l("12 Saryan St, Yerevan", "Սարյան 12, Երևան", "ул. Сарьяна 12, Ереван"),
      phone: "+37410555123",
      email: "hello@arenihouse.am",
      timezone: "Asia/Yerevan",
      defaultLang: "am",
      logoUrl: null,
      photoUrls: [],
      menu: [],
      suspended: false,
      createdAt,
    },
    {
      id: "rest-lavash",
      slug: "lavash-lounge",
      name: l("Lavash Lounge", "Լավաշ Լաունջ", "Лаваш Лаунж"),
      description: l("", "", ""),
      address: l("3 Abovyan St, Yerevan", "Աբովյան 3, Երևան", "ул. Абовяна 3, Ереван"),
      phone: "+37410222333",
      email: "team@lavashlounge.am",
      timezone: "Asia/Yerevan",
      defaultLang: "am",
      logoUrl: null,
      photoUrls: [],
      menu: [],
      suspended: false,
      createdAt: addMinutes(now, -90 * 1440).toISOString(),
    },
    {
      id: "rest-dolma",
      slug: "dolma-garden",
      name: l("Dolma Garden", "Տոլմա Գարդեն", "Долма Гарден"),
      description: l("", "", ""),
      address: l("Dilijan, Getapnya 8", "Դիլիջան, Գետափնյա 8", "Дилижан, Гетапня 8"),
      phone: "+37426822444",
      email: "info@dolmagarden.am",
      timezone: "Asia/Yerevan",
      defaultLang: "am",
      logoUrl: null,
      photoUrls: [],
      menu: [],
      suspended: true,
      createdAt: addMinutes(now, -30 * 1440).toISOString(),
    },
  ];

  const zones: Zone[] = [
    { id: "z-main", restaurantId: R, name: l("Main hall", "Գլխավոր սրահ", "Основной зал"), sort: 0, backgroundUrl: null },
    { id: "z-terrace", restaurantId: R, name: l("Terrace", "Տեռաս", "Терраса"), sort: 1, backgroundUrl: null },
    { id: "z-vip", restaurantId: R, name: l("VIP room", "VIP սրահ", "VIP-зал"), sort: 2, backgroundUrl: null },
    { id: "z-bar", restaurantId: R, name: l("Bar", "Բար", "Бар"), sort: 3, backgroundUrl: null },
  ];

  const t = (
    id: string,
    zoneId: string,
    label: string,
    shape: TableShape,
    min: number,
    max: number,
    x: number,
    y: number,
    attributes: string[] = [],
    onlineBookable = true,
  ): DiningTable => ({ id, restaurantId: R, zoneId, label, shape, minSeats: min, maxSeats: max, x, y, ...SHAPE_SIZE[shape], rotation: 0, attributes, onlineBookable });

  const tables: DiningTable[] = [
    t("t1", "z-main", "1", "round2", 1, 2, 40, 40, ["window"]),
    t("t2", "z-main", "2", "round2", 1, 2, 200, 40, ["window"]),
    t("t3", "z-main", "3", "square4", 2, 4, 370, 25, ["window"]),
    t("t4", "z-main", "4", "square4", 2, 4, 550, 25),
    t("t7", "z-main", "7", "round6", 4, 6, 780, 20, ["view"]),
    t("t9", "z-main", "9", "booth", 2, 4, 30, 225, ["booth", "quiet"]),
    t("t5", "z-main", "5", "square4", 2, 4, 370, 245),
    t("t6", "z-main", "6", "square4", 2, 4, 550, 245),
    t("t8", "z-main", "8", "long8", 6, 10, 700, 290),
    t("t10", "z-main", "10", "booth", 2, 4, 30, 430, ["booth", "wheelchair"]),
    t("t11", "z-terrace", "11", "round2", 1, 2, 60, 50, ["view"]),
    t("t12", "z-terrace", "12", "round2", 1, 2, 240, 50, ["view"]),
    t("t13", "z-terrace", "13", "square4", 2, 4, 450, 40),
    t("t14", "z-terrace", "14", "square4", 2, 4, 640, 40),
    t("t15", "z-terrace", "15", "round6", 4, 6, 470, 320),
    t("t16", "z-terrace", "16", "lounge", 2, 5, 90, 300, ["quiet"]),
    t("v1", "z-vip", "V1", "long8", 6, 12, 120, 180, ["quiet"], false),
    t("v2", "z-vip", "V2", "lounge", 2, 6, 560, 170, ["quiet"], false),
    t("b1", "z-bar", "B1", "hightop", 1, 2, 120, 160, ["high_top"]),
    t("b2", "z-bar", "B2", "hightop", 1, 2, 300, 160, ["high_top"]),
    t("b3", "z-bar", "B3", "hightop", 1, 2, 480, 160, ["high_top"]),
  ];

  const combinations: TableCombination[] = [
    { id: "c-5-6", restaurantId: R, name: "5 + 6", tableIds: ["t5", "t6"], minSeats: 6, maxSeats: 8 },
    { id: "c-3-4", restaurantId: R, name: "3 + 4", tableIds: ["t3", "t4"], minSeats: 6, maxSeats: 8 },
    { id: "c-13-14", restaurantId: R, name: "13 + 14", tableIds: ["t13", "t14"], minSeats: 6, maxSeats: 8 },
  ];

  const settings: Record<string, RestaurantSettings> = {
    [R]: {
      ...defaultSettings(R),
      specialDays: [{ id: "sd-1", date: addDays(today, 9), closed: true, note: "Private event" }],
      team: [
        { id: "u-lilit", name: "Lilit Avetisyan", email: "lilit@arenihouse.am", role: "owner" },
        { id: "u-narek", name: "Narek Hovhannisyan", email: "narek@arenihouse.am", role: "manager" },
        { id: "u-ani", name: "Ani Grigoryan", email: "ani@arenihouse.am", role: "host" },
        { id: "u-davit", name: "Davit Karapetyan", email: "davit@arenihouse.am", role: "host" },
      ],
    },
    "rest-lavash": defaultSettings("rest-lavash"),
    "rest-dolma": defaultSettings("rest-dolma"),
  };

  const tag = (id: string, en: string, am: string, ru: string, category: GuestTag["category"], color: GuestTag["color"]): GuestTag => ({
    id, restaurantId: R, name: l(en, am, ru), category, color,
  });
  const tags: GuestTag[] = [
    tag("tag-vip", "VIP", "VIP", "VIP", "status", "green"),
    tag("tag-influencer", "Influencer", "Ինֆլյուենսեր", "Инфлюенсер", "status", "blue"),
    tag("tag-spender", "High spender", "Մեծ ծախսեր", "Крупный чек", "status", "green"),
    tag("tag-gluten", "Gluten-free", "Առանց սնձանի", "Без глютена", "dietary", "amber"),
    tag("tag-nuts", "Allergic to nuts", "Ալերգիա ընկույզից", "Аллергия на орехи", "dietary", "red"),
    tag("tag-veg", "Vegetarian", "Բուսակեր", "Вегетарианец", "dietary", "amber"),
    tag("tag-terrace", "Prefers terrace", "Նախընտրում է տեռասը", "Предпочитает террасу", "preference", "neutral"),
    tag("tag-window", "Window seat", "Պատուհանի մոտ", "У окна", "preference", "neutral"),
    tag("tag-areni", "Always orders dry Areni", "Միշտ պատվիրում է չոր Արենի", "Всегда заказывает сухое Арени", "preference", "neutral"),
    tag("tag-quiet", "Quiet table", "Հանգիստ սեղան", "Тихий стол", "preference", "neutral"),
    tag("tag-birthday", "Celebrates birthdays here", "Ծննդյան օրերը նշում է մեզ մոտ", "Празднует ДР у нас", "occasion", "blue"),
    tag("tag-anniv", "Anniversary", "Տարեդարձ", "Годовщина", "occasion", "blue"),
  ];

  // ---------- guests ----------
  const first = ["Armen", "Anna", "Aram", "Ani", "Davit", "Lilit", "Narek", "Mariam", "Tigran", "Nare", "Gor", "Sona", "Hayk", "Lusine", "Vahe", "Astghik", "Karen", "Gayane", "Arsen", "Elen", "Levon", "Tatevik", "Samvel", "Meline", "Ruben", "Hasmik", "Artur", "Nune", "Erik", "Syuzanna"];
  const last = ["Sargsyan", "Petrosyan", "Hakobyan", "Grigoryan", "Harutyunyan", "Mkrtchyan", "Khachatryan", "Vardanyan", "Gevorgyan", "Avetisyan", "Karapetyan", "Hovhannisyan", "Ghazaryan", "Manukyan", "Stepanyan", "Davtyan", "Margaryan", "Martirosyan", "Poghosyan", "Baghdasaryan"];
  const prefixes = ["91", "93", "94", "77", "55", "99", "98", "41", "43", "95"];
  const usedPhones = new Set<string>();
  const phone = (prefix = "+374" + pick(prefixes), len = 6) => {
    for (;;) {
      let s = prefix;
      for (let i = 0; i < len; i++) s += Math.floor(rand() * 10);
      if (!usedPhones.has(s)) {
        usedPhones.add(s);
        return s;
      }
    }
  };
  const bday = () => {
    const d = new Date(2001, 0, 1 + Math.floor(rand() * 365));
    return monthDay(d);
  };
  const guests: Guest[] = [];
  const addGuest = (g: Partial<Guest> & Pick<Guest, "firstName" | "lastName">): Guest => {
    const guest: Guest = {
      id: `g${guests.length + 1}`,
      restaurantId: R,
      phone: g.phone ?? phone(),
      firstName: g.firstName,
      lastName: g.lastName,
      email: g.email ?? (rand() < 0.45 ? `${g.firstName.toLowerCase()}.${g.lastName.toLowerCase()}@mail.am`.replace(/[^a-z.@]/g, "") : null),
      language: g.language ?? "am",
      birthday: g.birthday === undefined ? (rand() < 0.7 ? bday() : null) : g.birthday,
      anniversary: g.anniversary ?? null,
      marketingConsent: g.marketingConsent ?? rand() < 0.78,
      preferredChannel: g.preferredChannel ?? (rand() < 0.62 ? "whatsapp" : rand() < 0.6 ? "sms" : "email"),
      source: g.source ?? pick(["online", "online", "phone", "phone", "walk_in"] as const),
      tagIds: g.tagIds ?? [],
      createdAt: addMinutes(now, -Math.floor(40 + rand() * 150) * 1440).toISOString(),
    };
    if (guest.preferredChannel === "email" && !guest.email) guest.preferredChannel = "whatsapp";
    guests.push(guest);
    return guest;
  };

  // Scripted guests for the briefing ("Armen S. — 8th visit, VIP, window seat, birthday today")
  const armen = addGuest({ firstName: "Armen", lastName: "Sargsyan", phone: "+37491234567", birthday: monthDay(now), tagIds: ["tag-vip", "tag-window", "tag-areni"], language: "am", preferredChannel: "whatsapp", marketingConsent: true, email: "armen.sargsyan@mail.am" });
  const anna = addGuest({ firstName: "Anna", lastName: "Petrosyan", phone: "+37493111222", tagIds: ["tag-nuts", "tag-gluten", "tag-terrace"], language: "en", preferredChannel: "sms" });
  const gor = addGuest({ firstName: "Գոռ", lastName: "Մելքոնյան", phone: "+37477456789", tagIds: [], marketingConsent: false, preferredChannel: "sms" });
  const sona = addGuest({ firstName: "Sona", lastName: "Hakobyan", phone: "+37494555666", tagIds: ["tag-birthday", "tag-influencer"], birthday: addDays(today, 14).slice(5), marketingConsent: true });
  const olga = addGuest({ firstName: "Ольга", lastName: "Иванова", phone: "+79161234567", language: "ru", preferredChannel: "whatsapp", tagIds: ["tag-veg"] });
  addGuest({ firstName: "Sophie", lastName: "Martin", phone: "+33612345678", language: "en", preferredChannel: "email", email: "sophie.martin@mail.fr", birthday: null });
  addGuest({ firstName: "James", lastName: "Walker", phone: "+447700900123", language: "en", preferredChannel: "email", email: "james.walker@mail.uk" });
  addGuest({ firstName: "Дмитрий", lastName: "Смирнов", phone: "+79031112233", language: "ru" });
  addGuest({ firstName: "Արմինե", lastName: "Սահակյան", tagIds: ["tag-quiet"] });
  const tigran = addGuest({ firstName: "Tigran", lastName: "Vardanyan", tagIds: ["tag-spender", "tag-vip"], anniversary: addDays(today, 3).slice(5), marketingConsent: true });
  while (guests.length < 260) {
    const g = addGuest({ firstName: pick(first), lastName: pick(last) });
    const r = rand();
    if (r < 0.08) g.tagIds.push("tag-gluten");
    else if (r < 0.13) g.tagIds.push("tag-nuts");
    else if (r < 0.2) g.tagIds.push("tag-veg");
    if (rand() < 0.15) g.tagIds.push("tag-terrace");
    if (rand() < 0.07) g.tagIds.push("tag-vip");
    if (rand() < 0.05) g.tagIds.push("tag-areni");
  }
  // A couple of birthdays exactly two weeks away (birthday automation demo)
  const g20 = guests[20];
  const g31 = guests[31];
  if (g20) { g20.birthday = addDays(today, 14).slice(5); g20.marketingConsent = true; }
  if (g31) { g31.birthday = addDays(today, 14).slice(5); g31.marketingConsent = true; }

  // Visit frequency weights: some guests come often (regulars), many come once or twice.
  const weight = guests.map((g, i) => (i < 10 ? 2.2 : rand() < 0.14 ? 2.4 : rand() < 0.4 ? 0.9 : 0.35));
  const totalW = weight.reduce((a, b) => a + b, 0);
  const pickGuest = (): Guest => {
    let x = rand() * totalW;
    for (let i = 0; i < guests.length; i++) {
      x -= weight[i] ?? 0;
      if (x <= 0) return guests[i] as Guest;
    }
    return guests[guests.length - 1] as Guest;
  };
  // Lapsed regulars for the "we miss you" automation: stop booking them after day -70.
  const lapsed = new Set(guests.slice(40, 52).map((g) => g.id));

  // ---------- reservations ----------
  const st = settings[R] as RestaurantSettings;
  const reservations: Reservation[] = [];
  let resId = 1;
  const partySizes = [1, 2, 2, 2, 2, 2, 2, 2, 3, 3, 4, 4, 4, 4, 4, 5, 6, 6, 7, 8];
  const add = (
    guest: Guest,
    day: string,
    minutes: number,
    party: number,
    extra: Partial<Reservation> = {},
  ): Reservation | null => {
    const start = atMinutes(day, minutes);
    const turn = turnTimeFor(party, st.booking.turnTimes, st.booking.defaultTurnMinutes);
    const end = addMinutes(start, turn);
    const tableIds =
      extra.tableIds ??
      assignTables({ partySize: party, start, end, tables, combinations, reservations });
    if (!tableIds) return null;
    const isPast = end.getTime() <= now.getTime();
    const isNow = start.getTime() <= now.getTime() && end.getTime() > now.getTime();
    let status: Reservation["status"] = isPast ? "completed" : isNow ? "seated" : "confirmed";
    if (isPast) {
      const r = rand();
      const noShowRate = guest.id === gor.id ? 0.45 : 0.04;
      if (r < noShowRate) status = "no_show";
      else if (r < noShowRate + 0.08) status = "cancelled";
    } else if (rand() < 0.04 && !isNow) status = "cancelled";
    const source: Reservation["source"] = extra.source ?? (isPast || isNow ? pick(["online", "online", "phone", "phone", "walk_in"] as const) : pick(["online", "online", "phone"] as const));
    const res: Reservation = {
      id: `r${resId++}`,
      restaurantId: R,
      guestId: guest.id,
      partySize: party,
      start: start.toISOString(),
      end: end.toISOString(),
      status,
      source,
      notifyChannel: guest.preferredChannel,
      tableIds,
      occasion: null,
      requests: null,
      manageToken: makeToken(rand),
      guestConfirmed: !isPast && !isNow && start.getTime() - now.getTime() < 36 * 3600_000 ? rand() < 0.6 : false,
      spendAmd: status === "completed" || status === "seated" ? Math.round((party * (7000 + rand() * 12000)) / 500) * 500 : null,
      createdAt: addMinutes(start, -Math.floor(60 + rand() * 9 * 1440)).toISOString(),
      createdBy: source === "online" ? "guest" : pick(["Ani Grigoryan", "Davit Karapetyan", "Narek Hovhannisyan"]),
      ...extra,
    };
    if (extra.status) res.status = extra.status;
    reservations.push(res);
    return res;
  };

  // Scripted bookings for tonight first so they get good tables.
  const tonight = (hm: number) => hm;
  add(armen, today, tonight(20 * 60), 4, { tableIds: ["t3"], occasion: "birthday", requests: "Birthday — candle on dessert, please", source: "phone", guestConfirmed: true });
  add(anna, today, tonight(19 * 60 + 30), 2, { tableIds: ["t11"], requests: "Severe nut allergy", source: "online" });
  add(gor, today, tonight(21 * 60), 3, { source: "online", guestConfirmed: false });
  add(sona, today, tonight(19 * 60), 8, { tableIds: ["t5", "t6"], occasion: "family", source: "online", guestConfirmed: true });
  add(tigran, today, tonight(20 * 60 + 30), 2, { tableIds: ["t9"], occasion: "anniversary", source: "phone" });
  add(olga, today, 13 * 60, 2, { tableIds: ["t12"], source: "online" });

  for (let offset = -75; offset <= 14; offset++) {
    const day = addDays(today, offset);
    if (st.specialDays.some((s) => s.date === day && s.closed)) continue;
    const wd = atMinutes(day, 0).getDay();
    const weekend = wd === 5 || wd === 6;
    const future = offset > 0;
    const lunchCount = Math.floor((future ? 2 : 4) + rand() * 4);
    const dinnerCount = Math.floor((future ? 4 : 9) + rand() * (weekend ? 10 : 6) - (future ? offset * 0.25 : 0));
    const slots = (from: number, to: number) => from + Math.floor(rand() * ((to - from) / 15 + 1)) * 15;
    // One booking per guest per day
    const seen = new Set(reservations.filter((x) => x.start.slice(0, 10) === atMinutes(day, 12 * 60).toISOString().slice(0, 10)).map((x) => x.guestId));
    const guestFor = () => {
      for (let tries = 0; tries < 8; tries++) {
        const g = pickGuest();
        if (seen.has(g.id) || (offset > -70 && lapsed.has(g.id))) continue;
        seen.add(g.id);
        return g;
      }
      return null;
    };
    for (let i = 0; i < lunchCount; i++) {
      const g = guestFor();
      if (g) add(g, day, slots(12 * 60, 14 * 60 + 30), pick(partySizes));
    }
    for (let i = 0; i < dinnerCount; i++) {
      const g = guestFor();
      if (g) add(g, day, slots(18 * 60, 22 * 60), pick(partySizes));
    }
  }
  reservations.sort((a, b) => a.start.localeCompare(b.start));

  // ---------- live floor ----------
  const live: DemoState["live"] = [];
  for (const r of reservations) {
    if (r.status !== "seated") continue;
    const mins = (now.getTime() - Date.parse(r.start)) / 60_000;
    const status = mins > 75 ? "bill" : mins > 30 ? "mains" : "seated";
    for (const id of r.tableIds) live.push({ restaurantId: R, tableId: id, status, since: addMinutes(now, -Math.min(20, mins)).toISOString() });
  }

  const waitlist: DemoState["waitlist"] = [
    { restaurantId: R, id: "w1", name: "Karen M.", phone: "+37499887766", guestId: null, partySize: 2, quotedMinutes: 20, addedAt: addMinutes(now, -12).toISOString(), status: "waiting", zoneId: null, tableId: null, notes: null, autoNotify: true, notifyChannel: "whatsapp", notifiedAt: null, reservationId: null },
    { restaurantId: R, id: "w2", name: "Elena Rossi", phone: "+393331234567", guestId: null, partySize: 4, quotedMinutes: 35, addedAt: addMinutes(now, -5).toISOString(), status: "waiting", zoneId: "z-terrace", tableId: null, notes: "Would like the terrace", autoNotify: true, notifyChannel: "sms", notifiedAt: null, reservationId: null },
  ];

  const notes: GuestNote[] = [
    { id: "n1", guestId: armen.id, body: "Prefers the window table 3. Likes the chef to come say hello.", pinned: true, author: "Narek Hovhannisyan", createdAt: addMinutes(now, -30 * 1440).toISOString() },
    { id: "n2", guestId: armen.id, body: "Brought business partners from Berlin — ordered the tasting menu.", pinned: false, author: "Ani Grigoryan", createdAt: addMinutes(now, -12 * 1440).toISOString() },
    { id: "n3", guestId: anna.id, body: "Severe nut allergy — always tell the kitchen before the order.", pinned: true, author: "Lilit Avetisyan", createdAt: addMinutes(now, -50 * 1440).toISOString() },
    { id: "n4", guestId: gor.id, body: "Did not show up twice without calling. Ask to confirm by phone.", pinned: true, author: "Davit Karapetyan", createdAt: addMinutes(now, -8 * 1440).toISOString() },
    { id: "n5", guestId: tigran.id, body: "Anniversary dinner every year — prepare a bottle of Voskehat.", pinned: false, author: "Narek Hovhannisyan", createdAt: addMinutes(now, -200 * 1440).toISOString() },
  ];

  // ---------- messages (last week + upcoming) ----------
  const outbox: DemoState["outbox"] = [];
  const restName = restaurants[0]?.name ?? l("", "", "");
  let msgId = 1;
  const weekAgo = now.getTime() - 7 * 86_400_000;
  for (const r of reservations) {
    if (Date.parse(r.start) < weekAgo) continue;
    const g = guests.find((x) => x.id === r.guestId);
    if (!g) continue;
    const created = new Date(r.createdAt);
    const planned = planReservationMessages({ ...r, status: r.status === "cancelled" ? "confirmed" : r.status === "seated" || r.status === "completed" || r.status === "no_show" ? "confirmed" : r.status }, st.notifications, created);
    for (const p of planned) {
      const start = new Date(r.start);
      const body = renderTemplate(templateBody(st.templates, p.kind, g.language), {
        name: g.firstName,
        restaurant: restName[g.language],
        date: start.toLocaleDateString(g.language === "am" ? "hy-AM" : g.language === "ru" ? "ru-RU" : "en-GB", { day: "numeric", month: "long" }),
        time: start.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
        party: r.partySize,
        link: `tabla.am/m/${r.manageToken.slice(0, 8)}`,
      });
      const due = p.sendAt.getTime() <= now.getTime();
      const failed = due && rand() < 0.03;
      outbox.push({
        restaurantId: R,
        id: `m${msgId++}`,
        reservationId: r.id,
        guestId: g.id,
        channel: p.channel,
        kind: p.kind,
        sendAt: p.sendAt.toISOString(),
        status: !due ? (r.status === "cancelled" ? "skipped" : "scheduled") : failed ? "failed" : rand() < 0.85 ? "delivered" : "sent",
        body,
        reply: p.kind === "reminder" && due && !failed ? (r.status === "cancelled" ? "cancelled" : r.guestConfirmed || rand() < 0.5 ? "confirmed" : null) : null,
      });
    }
  }

  const built: DemoState = {
    version: DEMO_VERSION,
    seededAt: now.toISOString(),
    session: null,
    restaurants,
    zones,
    tables,
    combinations,
    elements: demoFloorElements(),
    settings,
    guests,
    tags,
    notes,
    reservations,
    live,
    waitlist,
    outbox,
  };
  seedReviews(built, now);
  seedNoteLabels(built);
  seedSeatedExample(built, now);
  return built;
}

/** One-time seated example; never recreate it after the host marks it Left. */
/** Keep only untouched waiting examples current when reopening an old demo. */
export function refreshDemoWaitlist(state: Pick<DemoState, "waitlist">, now: Date) {
  for (const [id, name, minutes] of [["w1", "Karen M.", 12], ["w2", "Elena Rossi", 5]] as const) {
    const entry = state.waitlist.find((w) => w.restaurantId === DEMO_RESTAURANT_ID && w.id === id && w.name === name);
    if (!entry || entry.status !== "waiting" || entry.notifiedAt || entry.reservationId || entry.guestId) continue;
    const age = (now.getTime() - Date.parse(entry.addedAt)) / 60_000;
    if (!Number.isFinite(age) || age > 120 || age < 0) entry.addedAt = addMinutes(now, -minutes).toISOString();
  }
}

export function seedSeatedExample(state: DemoState, now: Date) {
  if (state.seatedExampleSeeded) return;
  state.seatedExampleSeeded = true;
  const start = addMinutes(now, -10), end = addMinutes(now, 80);
  const table = state.tables.find((t) => t.restaurantId === DEMO_RESTAURANT_ID && !state.reservations.some((r) =>
    (r.status === "confirmed" || r.status === "seated") && r.tableIds.includes(t.id) && Date.parse(r.start) < end.getTime() && Date.parse(r.end) > start.getTime()));
  const guest = state.guests.find((g) => g.restaurantId === DEMO_RESTAURANT_ID);
  if (!table || !guest) return;
  state.reservations.push({ id: "r-seated-example", restaurantId: DEMO_RESTAURANT_ID, guestId: guest.id,
    partySize: Math.min(2, table.maxSeats), start: start.toISOString(), end: end.toISOString(), status: "seated",
    source: "walk_in", notifyChannel: guest.preferredChannel, tableIds: [table.id], occasion: null, requests: null,
    manageToken: "demo-seated-example", guestConfirmed: false, spendAmd: null, createdAt: start.toISOString(), createdBy: "Demo" });
  state.live = state.live.filter((l) => l.tableId !== table.id);
  state.live.push({ restaurantId: DEMO_RESTAURANT_ID, tableId: table.id, status: "seated", since: start.toISOString() });
}

/** Walls, windows, bar and terrace border drawn around the demo tables. */
export function demoFloorElements(): FloorElement[] {
  const e = (id: string, zoneId: string, kind: FloorElement["kind"], x: number, y: number, w: number, h: number, label = ""): FloorElement =>
    ({ id, restaurantId: DEMO_RESTAURANT_ID, zoneId, kind, label, x, y, w, h, rotation: 0 });
  return [
    e("el-main-wall-top", "z-main", "wall", 0, 0, 1000, 10),
    e("el-main-win-1", "z-main", "window", 30, 2, 260, 8),
    e("el-main-win-2", "z-main", "window", 360, 2, 280, 8),
    e("el-main-wall-left", "z-main", "wall", 0, 0, 10, 620),
    e("el-main-door", "z-main", "door", 900, 540, 80, 80, "Entrance"),
    e("el-main-bar", "z-main", "service", 200, 520, 300, 90, "Kitchen pass"),
    e("el-main-pillar", "z-main", "pillar", 520, 200, 36, 36),
    e("el-terrace-border", "z-terrace", "terrace", 20, 15, 960, 590),
    e("el-terrace-plant-1", "z-terrace", "plant", 860, 60, 50, 50),
    e("el-terrace-plant-2", "z-terrace", "plant", 860, 500, 50, 50),
    e("el-vip-wall", "z-vip", "wall", 480, 120, 12, 400),
    e("el-bar-counter", "z-bar", "bar", 80, 330, 560, 80, "Bar counter"),
    e("el-bar-stage", "z-bar", "stage", 720, 120, 220, 140, "Live music"),
  ];
}

const COMMENTS: Record<number, L10n[]> = {
  5: [
    l("Wonderful evening — the khorovats was perfect and the staff remembered our anniversary.", "Հրաշալի երեկո էր․ խորովածը կատարյալ էր, իսկ անձնակազմը հիշել էր մեր տարեդարձը։", "Чудесный вечер — хоровац идеальный, а персонал помнил о нашей годовщине."),
    l("Best dolma in Yerevan. We'll be back with friends.", "Երևանի լավագույն տոլման։ Կվերադառնանք ընկերների հետ։", "Лучшая долма в Ереване. Вернёмся с друзьями."),
    l("Lovely table by the window, very attentive service.", "Գեղեցիկ սեղան պատուհանի մոտ, շատ ուշադիր սպասարկում։", "Прекрасный стол у окна, очень внимательное обслуживание."),
    l("Great wine list and the music was just right.", "Գինիների հիանալի ընտրություն, երաժշտությունը՝ ճիշտ այնպես, ինչպես պետք է։", "Отличная винная карта, и музыка была в самый раз."),
  ],
  4: [
    l("Food was excellent, we waited a little for the mains.", "Ուտելիքը հիանալի էր, հիմնական ուտեստին մի քիչ սպասեցինք։", "Еда отличная, горячее пришлось немного подождать."),
    l("Very good, the terrace got a bit cold later.", "Շատ լավ էր, ուշ երեկոյան տեռասում մի քիչ ցուրտ էր։", "Очень хорошо, на террасе позже стало прохладно."),
  ],
  3: [
    l("Nice place but it was loud and our table wasn't ready on time.", "Լավ վայր է, բայց աղմկոտ էր, և սեղանը ժամանակին պատրաստ չէր։", "Хорошее место, но было шумно и стол не был готов вовремя."),
  ],
  2: [
    l("The lamb was overcooked and nobody checked on us.", "Գառան միսը գերեփված էր, և ոչ ոք չհետաքրքրվեց մեզանով։", "Баранина пересушена, и к нам никто не подходил."),
  ],
  1: [
    l("We waited 40 minutes for a table we had booked.", "Ամրագրված սեղանին սպասեցինք 40 րոպե։", "Ждали забронированный стол 40 минут."),
  ],
};

const GOOGLE_SAMPLES: { name: string; rating: number; lang: Lang; text: string | null; reply?: string }[] = [
  { name: "Anna K.", rating: 5, lang: "en", text: "Amazing khorovats and a beautiful terrace. Staff were very attentive.", reply: "Thank you, Anna! See you again." },
  { name: "Марина С.", rating: 5, lang: "ru", text: "Очень вкусная долма и тёплый приём. Обязательно вернёмся." },
  { name: "Արամ Հ.", rating: 5, lang: "am", text: "Հիանալի խոհանոց և հաճելի մթնոլորտ։" },
  { name: "David M.", rating: 4, lang: "en", text: "Great food, but the service was slow on Saturday night." },
  { name: "Ирина П.", rating: 3, lang: "ru", text: "Еда хорошая, но было шумно и стол пришлось ждать." },
  { name: "Lilit G.", rating: 5, lang: "en", text: null },
  { name: "Tom W.", rating: 2, lang: "en", text: "We booked a table and still waited 30 minutes." },
  { name: "Սոնա Մ.", rating: 4, lang: "am", text: "Համեղ ուտելիք, լավ գինի, մի փոքր աղմկոտ էր։" },
];

/** Example Google reviews for the demo restaurant, spread over the last 90 days. */
export function sampleGoogleReviews(now: Date): GoogleReview[] {
  return Array.from({ length: 24 }, (_, i) => {
    const s = GOOGLE_SAMPLES[(i * 5) % GOOGLE_SAMPLES.length]!;
    return {
      id: `g${i + 1}`, authorName: s.name, rating: s.rating, comment: s.text, language: s.lang, reply: s.reply ?? null,
      createdAt: new Date(now.getTime() - (i * 3.7 + 1) * 86_400_000).toISOString(), sample: true,
    };
  });
}

/**
 * Private review links, review requests and sample reviews for completed visits.
 * Also run on demos saved before reviews existed, so nothing the user changed is lost.
 */
export function seedReviews(state: DemoState, now: Date) {
  if (state.reviews) return;
  const rand = rng(4242);
  const reviews: Review[] = [];
  const links: NonNullable<DemoState["reviewLinks"]> = [];
  const origin = typeof window !== "undefined" ? window.location.origin : "https://tabla.am";
  const windowStart = now.getTime() - REVIEW_WINDOW_DAYS * 86_400_000;
  const st = state.settings[DEMO_RESTAURANT_ID];
  const days = st?.automations.find((a) => a.kind === "post_visit")?.days ?? 1;
  const restName = state.restaurants.find((r) => r.id === DEMO_RESTAURANT_ID)?.name ?? l("", "", "");
  let n = 1;
  for (const r of state.reservations) {
    if (r.restaurantId !== DEMO_RESTAURANT_ID || r.status !== "completed" || Date.parse(r.end) > now.getTime()) continue;
    const g = state.guests.find((x) => x.id === r.guestId);
    if (!g || (r.notifyChannel === "email" ? !g.email : !g.phone)) continue;
    const sendAt = reviewRequestAt(r.end, days);
    if (Date.parse(r.end) < now.getTime() - 60 * 86_400_000) continue;
    const token = `rv${makeToken(rand)}`;
    links.push({ token, reservationId: r.id, createdAt: r.end });
    if (Date.parse(r.end) >= windowStart && st) {
      const body = renderTemplate(templateBody(st.templates, "review", g.language), {
        name: g.firstName, restaurant: restName[g.language], date: "", time: "", party: r.partySize, link: `${origin}/r/${token}`,
      });
      state.outbox.push({
        restaurantId: DEMO_RESTAURANT_ID, id: `mr${n++}`, reservationId: r.id, guestId: g.id, channel: r.notifyChannel, kind: "review",
        sendAt: sendAt.toISOString(), status: sendAt.getTime() > now.getTime() ? "scheduled" : "delivered", body, reply: null,
      });
    }
    if (sendAt.getTime() > now.getTime() || rand() > 0.55) continue;
    const x = rand();
    const rating = x < 0.5 ? 5 : x < 0.8 ? 4 : x < 0.91 ? 3 : x < 0.97 ? 2 : 1;
    const near = () => Math.max(1, Math.min(5, rating + (rand() < 0.25 ? -1 : rand() < 0.15 ? 1 : 0)));
    const detailed = rand() < 0.7;
    const pool = COMMENTS[rating] ?? [];
    const c = rand() < 0.65 ? pool[Math.floor(rand() * pool.length)] : undefined;
    reviews.push({
      id: `rev${reviews.length + 1}`, restaurantId: DEMO_RESTAURANT_ID, reservationId: r.id, guestId: g.id,
      rating, food: detailed ? near() : null, service: detailed ? near() : null, ambience: detailed ? near() : null,
      comment: c ? c[g.language] : null, language: g.language, via: "link",
      createdAt: new Date(sendAt.getTime() + Math.floor(rand() * 6 * 3600_000)).toISOString(),
    });
  }
  state.reviews = reviews;
  state.reviewLinks = links;
  state.guestAccounts ??= [];
  state.guestSession ??= null;
  state.guestCodes ??= [];
}

/** Sample labels hosts typed in guest notes, one personal label per guest, for label analytics. */
const NOTE_LABELS = [
  { name: "Oat milk", share: 0.45, note: "Asked for :Oat milk: instead of regular milk." },
  { name: "Sparkling water", share: 0.22, note: "Always orders :Sparkling water: for the table." },
  { name: "No ice", share: 0.12, note: "Drinks with :No ice:, please." },
  { name: "Extra spicy", share: 0.08, note: "Likes dishes :Extra spicy:." },
] as const;

export function seedNoteLabels(state: DemoState) {
  // Guest-specific labels before this flag existed were typed in notes.
  for (const tag of state.tags) if (tag.guestId) tag.custom = true;
  const base = Date.parse(state.seededAt) || Date.now();
  state.guests.forEach((guest, index) => {
    if (guest.restaurantId !== DEMO_RESTAURANT_ID) return;
    const lines: string[] = [];
    NOTE_LABELS.forEach((label, li) => {
      const roll = ((index + 1) * 2654435761 + (li + 1) * 40503) % 1000 / 1000;
      if (roll >= label.share) return;
      const tag: GuestTag = { id: `tag-note-${li}-${guest.id}`, restaurantId: guest.restaurantId, guestId: guest.id, custom: true, name: { am: label.name, en: label.name, ru: label.name }, category: "preference", color: "green" };
      if (state.tags.some((t) => t.id === tag.id)) return;
      state.tags.push(tag);
      guest.tagIds.push(tag.id);
      lines.push(label.note);
    });
    if (lines.length) state.notes.push({ id: `n-label-${guest.id}`, guestId: guest.id, body: lines.join(" "), pinned: false, author: "Ani Grigoryan", createdAt: new Date(base - ((index % 50) + 1) * 86_400_000).toISOString() });
  });
  state.noteLabelsSeeded = true;
}
