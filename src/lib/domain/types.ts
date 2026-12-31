// Domain types shared by the UI, the demo adapter and the Supabase adapter.
// They mirror the tables in database/migrations (snake_case there, camelCase here).

export type Lang = "am" | "en" | "ru";
export type L10n = { am: string; en: string; ru: string };

export type Role = "owner" | "manager" | "host";
export type Channel = "whatsapp" | "sms" | "email";
export const CHANNELS: readonly Channel[] = ["whatsapp", "sms", "email"];

export type TableShape = "round2" | "square4" | "round6" | "long8" | "booth" | "hightop" | "lounge";
export const TABLE_SHAPES: readonly TableShape[] = [
  "round2",
  "square4",
  "round6",
  "long8",
  "booth",
  "hightop",
  "lounge",
];

/** Live floor status a host sets by tapping a table. */
export type TableStatus = "available" | "seated" | "mains" | "bill" | "clearing";
export const TABLE_STATUSES: readonly TableStatus[] = ["available", "seated", "mains", "bill", "clearing"];

export type ReservationStatus = "confirmed" | "seated" | "completed" | "cancelled" | "no_show";
export const RESERVATION_STATUSES: readonly ReservationStatus[] = [
  "confirmed",
  "seated",
  "completed",
  "cancelled",
  "no_show",
];
/** Statuses that hold a table for their time range. */
export const BLOCKING_STATUSES: readonly ReservationStatus[] = ["confirmed", "seated"];

export type ReservationSource = "online" | "phone" | "walk_in";
export const RESERVATION_SOURCES: readonly ReservationSource[] = ["online", "phone", "walk_in"];

export type Restaurant = {
  groupId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  id: string;
  slug: string;
  name: L10n;
  description: L10n;
  address: L10n;
  phone: string;
  email: string;
  timezone: string;
  defaultLang: Lang;
  logoUrl: string | null;
  photoUrls: string[];
  /** Optional: guests only see a menu when the restaurant uploaded one. */
  menu: MenuFile[];
  publicReviewLinks?: { google: string; tripadvisor: string };
  suspended: boolean;
  createdAt: string;
};

export type MenuFile = { id: string; name: string; url: string; kind: "pdf" | "image" };

export type Zone = {
  id: string;
  restaurantId: string;
  name: L10n;
  sort: number;
  /** Uploaded photo or drawing of the room, shown under the tables in the editor. */
  backgroundUrl: string | null;
  /** Drawing units, not physical metres. Defaults preserve existing layouts. */
  canvasWidth?: number;
  canvasHeight?: number;
};

export type DiningTable = {
  id: string;
  restaurantId: string;
  zoneId: string;
  label: string;
  shape: TableShape;
  minSeats: number;
  maxSeats: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  attributes: string[];
  onlineBookable: boolean;
};

export type TableCombination = {
  id: string;
  restaurantId: string;
  name: string;
  tableIds: string[];
  minSeats: number;
  maxSeats: number;
};

export type Shift = {
  id: string;
  restaurantId: string;
  name: L10n;
  /** 0 = Sunday … 6 = Saturday */
  weekdays: number[];
  start: string; // "HH:mm"
  end: string; // "HH:mm"
  lastSeating: string; // "HH:mm"
  intervalMinutes: number;
  maxCoversPerSlot: number | null;
};

export type TurnTimeRule = { minParty: number; maxParty: number; minutes: number };

export type ClosedPeriod = { start: string; end: string };
export type SpecialDay = { id: string; date: string; closed: boolean; note: string; closedPeriods?: ClosedPeriod[] };

export type BookingSettings = {
  highRiskAction?: import("./growth-analytics").HighRiskAction;
  guestsPerWaiter?: number;
  eventConfirmation?: "manual" | "auto" | "party_size";
  eventAutoConfirmMax?: number;
  shortVisitsEnabled?: boolean;
  minimumVisitMinutes?: number;
  clearingMinutes?: number;
  maxPartyOnline: number;
  bookingWindowDays: number;
  minNoticeMinutes: number;
  defaultTurnMinutes: number;
  turnTimes: TurnTimeRule[];
  depositEnabled: boolean;
  depositFromParty: number;
  depositPerGuestAmd: number;
  depositProvider: "idram" | "telcell" | "card";
  /** How seating is set up (cover-based, table list or full floor map). Missing = full floor map. */
  seating?: SeatingSettings;
};

/**
 * Level 1 "covers": headcount and pacing only, no tables.
 * Level 2 "tables": a table list with exact assignment and combinations, no drawing.
 * Level 3 "floor": the same tables placed on a drawn 2D map with walls, bar, terrace…
 */
export type SeatingMode = "covers" | "tables" | "floor";
export const SEATING_MODES: readonly SeatingMode[] = ["covers", "tables", "floor"];

export type SeatingSettings = {
  mode: SeatingMode;
  /** Covers mode: seats in the whole restaurant at any moment. */
  totalSeats: number;
  /** Covers mode: new guests who may arrive in one pacing window (null = no pacing limit). */
  maxNewCovers: number | null;
  /** Length of a pacing window in minutes (15, 30 or 60). */
  pacingMinutes: number;
};

export type NotificationSettings = {
  /** Restaurant-chosen reminder time before the visit, in minutes (Lumea used a fixed 24h). */
  reminderLeadMinutes: number;
  /** Optional second reminder, e.g. 2 hours before. */
  secondReminderLeadMinutes: number | null;
  channels: Record<Channel, boolean>;
  sendConfirmation: boolean;
  /** Ask the guest to tap Confirm in the reminder. */
  askToConfirm: boolean;
};

export type TemplateKind = "confirmation" | "change" | "reminder" | "cancellation" | "review" | "birthday" | "winback" | "waitlist_ready";
export const TEMPLATE_KINDS: readonly TemplateKind[] = [
  "confirmation",
  "change",
  "reminder",
  "cancellation",
  "review",
  "birthday",
  "winback",
  "waitlist_ready",
];
export type MessageTemplate = { kind: TemplateKind; body: L10n };

export type AutomationKind = "birthday" | "winback" | "post_visit";
export type Automation = { kind: AutomationKind; enabled: boolean; days: number };

export type NotificationTrigger = "before_booking" | "after_visit" | "birthday" | "anniversary" | "winback";
export type GuestNotificationInput = {
  name: string;
  trigger: NotificationTrigger;
  /** Minutes for bookings/visits; whole days for occasions and return-visit messages. */
  offset: number;
  sendTime: string;
  channel: Channel | "preferred";
  body: L10n;
  enabled: boolean;
  /** Always required for occasion and return-visit messages. */
  requireConsent: boolean;
};
export type GuestNotification = GuestNotificationInput & { id: string; restaurantId: string };

export type TeamMember = { id: string; name: string; email: string; role: Role };

export type TagCategory = "status" | "dietary" | "preference" | "occasion" | "incident";
export type TagColor = "green" | "amber" | "red" | "blue" | "neutral";
export type GuestTag = { id: string; restaurantId: string; name: L10n; category: TagCategory; color: TagColor; /** Null/absent means reusable restaurant-wide. */ guestId?: string | null; /** Typed by a host in a guest note as :label: (custom_label in the database), not created in Settings. */ custom?: boolean };

export type GuestSource = "online" | "phone" | "walk_in" | "import";

export type Guest = {
  id: string;
  restaurantId: string;
  /** E.164, unique per restaurant — the guest's identity (no registration). */
  phone: string;
  firstName: string;
  lastName: string;
  email: string | null;
  language: Lang;
  /** "MM-DD" */
  birthday: string | null;
  /** "MM-DD" */
  anniversary: string | null;
  marketingConsent: boolean;
  preferredChannel: Channel;
  source: GuestSource;
  tagIds: string[];
  createdAt: string;
};

export type GuestNote = {
  id: string;
  guestId: string;
  body: string;
  pinned: boolean;
  author: string;
  createdAt: string;
};

export type Reservation = {
  riskReconfirmRequested?:boolean;
  riskActionQueuedAt?:string;
  entryChannel?: import("./growth-analytics").EntryChannel;
  eventId?: string;
  eventName?: string;
  seatedAt?: string | null;
  leftAt?: string | null;
  expectedEnd?: string | null;
  acceptedDurationMinutes?: number | null;
  shortVisitAcceptedAt?: string | null;
  id: string;
  restaurantId: string;
  /** Null for an anonymous walk-in: no guest profile, name or phone is kept. */
  guestId: string | null;
  partySize: number;
  start: string; // ISO
  end: string; // ISO
  cancelledAt?: string | null;
  status: ReservationStatus;
  source: ReservationSource;
  notifyChannel: Channel;
  tableIds: string[];
  occasion: string | null;
  requests: string | null;
  manageToken: string;
  guestConfirmed: boolean;
  /** Filled from POS later (phase 2); demo data has estimates. */
  spendAmd: number | null;
  createdAt: string;
  createdBy: string;
};

export type TableLiveStatus = { tableId: string; status: TableStatus; since: string };

/** Waitlist messages go to a phone only. */
export type WaitlistChannel = Extract<Channel, "whatsapp" | "sms">;
export const WAITLIST_CHANNELS: readonly WaitlistChannel[] = ["whatsapp", "sms"];

export type WaitlistEntry = {
  publicToken?: string;
  id: string;
  name: string;
  phone: string | null;
  /** Guest profile matched or created by phone number. */
  guestId: string | null;
  partySize: number;
  quotedMinutes: number;
  addedAt: string;
  status: "waiting" | "seated" | "left";
  /** Preferred or assigned zone; null = any zone. */
  zoneId: string | null;
  /** Assigned table; null = any table that fits. */
  tableId: string | null;
  notes: string | null;
  /** Send the "table ready" message automatically when a fitting table frees up. */
  autoNotify: boolean;
  notifyChannel: WaitlistChannel;
  notifiedAt: string | null;
  reservationId: string | null;
};

export type OutboxStatus = "scheduled" | "sent" | "delivered" | "failed" | "skipped";
export type OutboxMessage = {
  id: string;
  reservationId: string | null;
  guestId: string;
  channel: Channel;
  kind: TemplateKind;
  sendAt: string;
  status: OutboxStatus;
  body: string;
  reply: "confirmed" | "cancelled" | null;
};

export type ImportRecord = { id: string; fileName: string; created: number; merged: number; skipped: number; at: string };

/** Everything the portal needs about one restaurant's configuration. */
/** Thresholds for labels tabla assigns from guest behaviour. Repeat counts are never below 2. */
export type AutoLabelRules = {
  newGuest: { enabled: boolean };
  loyal: { enabled: boolean; minVisits: number; withinDays: number };
  topSpender: { enabled: boolean; topPercent: number; minVisits: number };
  largeGroups: { enabled: boolean; minParty: number; minTimes: number };
  atRisk?: { enabled: boolean; minVisits: number; afterDays: number };
  lapsed: { enabled: boolean; minVisits: number; afterDays: number };
  frequentCanceller: { enabled: boolean; minTimes: number; withinHours?: number };
  frequentNoShow: { enabled: boolean; minTimes: number };
};

export type RestaurantSettings = {
  reviewAlerts?: { threshold: number; roles: Role[]; email: boolean; whatsapp: boolean };
  automaticGuestLabels?: boolean;
  autoLabels?: AutoLabelRules;
  shifts: Shift[];
  specialDays: SpecialDay[];
  booking: BookingSettings;
  notifications: NotificationSettings;
  templates: MessageTemplate[];
  automations: Automation[];
  team: TeamMember[];
  imports: ImportRecord[];
};

export type FloorElementKind = "wall" | "window" | "door" | "bar" | "terrace" | "pillar" | "plant" | "stage" | "service";
export const FLOOR_ELEMENT_KINDS: readonly FloorElementKind[] = ["wall", "window", "door", "bar", "terrace", "pillar", "plant", "stage", "service"];

/** Room features drawn on the floor map (not bookable): walls, windows, bar counter, terrace border… */
export type FloorElement = {
  id: string;
  restaurantId: string;
  zoneId: string;
  kind: FloorElementKind;
  /** Optional text shown on the element, e.g. "Wine cellar stairs". Empty = default name for the kind. */
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
};

export type Floor = { zones: Zone[]; tables: DiningTable[]; combinations: TableCombination[]; elements: FloorElement[] };

export type GuestStats = {
  lateCancellations?: number;
  typicalPartySize?: number;
  averageCheck?: number;
  visits: number;
  noShows: number;
  cancellations: number;
  upcoming: number;
  lastVisit: string | null;
  totalSpendAmd: number;
  /** Visits inside the loyal-guest window of the restaurant's automatic label rules. */
  loyalVisits: number;
  /** Visits with at least the rules' large-group party size. */
  largeGroupVisits: number;
  /** Share of spending guests who spent more (0 = highest spender); null without recorded spend. */
  spendTopShare: number | null;
};

export type GuestWithStats = Guest & { stats: GuestStats };

export type Session = { userId: string; name: string; email: string; role: Role; restaurantId: string; platformAdmin: boolean };

/** Optional detail ratings a guest can give next to the overall stars. */
export type ReviewAspect = "food" | "service" | "ambience";
export const REVIEW_ASPECTS: readonly ReviewAspect[] = ["food", "service", "ambience"];
export type ReviewInput = { rating: number; food: number | null; service: number | null; ambience: number | null; comment: string | null };
/** Private feedback for the restaurant — never shown to other guests. One per visit. */
export type Review = ReviewInput & {
  id: string;
  restaurantId: string;
  reservationId: string;
  guestId: string;
  language: Lang;
  /** "link" = from the review request message; "account" = from the guest's optional account. */
  via: "link" | "account";
  createdAt: string;
};
export type ReviewState = "open" | "reviewed" | "expired" | "not_yet" | "none";

/** A public review from the restaurant's Google Business Profile. */
export type GoogleReview = {
  id: string;
  authorName: string;
  rating: number;
  comment: string | null;
  language: Lang;
  reply: string | null;
  createdAt: string;
  /** Example data shown until the real Google account is connected. */
  sample: boolean;
};

/** Optional guest login, verified by a code sent to the phone. Never needed to book or review. */
export type GuestAccount = {
  id: string;
  phone: string;
  firstName: string;
  lastName: string;
  email: string | null;
  language: Lang;
  createdAt: string;
};
