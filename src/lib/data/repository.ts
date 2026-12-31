import type { EventInput, RestaurantEvent } from "@/lib/domain/events";
import type { Incident, IncidentInput } from "@/lib/domain/incidents";
import type { ReviewAction } from "@/lib/domain/review-actions";
import type { Campaign } from "@/lib/domain/campaigns";
import type { NoteLabel } from "@/lib/domain/guest-labels";
import type { HqActivity, HqRestaurantInput, HqSettings, HqUser, HqBilling, HqPlan, HqSubscription } from "@/lib/domain/hq";
import type {
  Channel,
  DiningTable,
  Floor,
  Guest,
  GuestNote,
  GuestStats,
  GuestTag,
  GuestNotification,
  GuestNotificationInput,
  GuestWithStats,
  GuestAccount,
  ImportRecord,
  L10n,
  Lang,
  OutboxMessage,
  Reservation,
  ReservationSource,
  ReservationStatus,
  Restaurant,
  RestaurantSettings,
  Session,
  Shift,
  TableLiveStatus,
  TableStatus,
  WaitlistEntry,
  BookingSettings,
  SpecialDay,
  TableCombination,
  Review,
  ReviewInput,
  ReviewState,
} from "@/lib/domain/types";
import type { ImportPlan } from "@/lib/domain/guest-import";
import type { Slot } from "@/lib/domain/slots";
import type { RegisterRestaurantInput } from "@/lib/domain/registration";

/** Why a booking write was refused; the database raises the same codes. */
export type BookingErrorCode =
  | "no_table"
  | "forbidden"
  /** Cover-based seating: no seats left (or too many guests arriving) at that time. */
  | "full"
  | "conflict"
  | "invalid_phone"
  | "invalid_name"
  | "invalid_slug"
  | "slug_taken"
  | "closed"
  | "not_found"
  | "too_large"
  | "past"
  | "invalid_review"
  | "review_closed"
  | "invalid_code"
  /** Registration: an account with this email already exists. */
  | "email_taken"
  /** Registration: the auth service refuses the address (e.g. a domain without mail). */
  | "email_rejected"
  /** Waitlist: a message needs the guest's phone number. */
  | "phone_required";

export class BookingError extends Error {
  constructor(public code: BookingErrorCode) {
    super(code);
    this.name = "BookingError";
  }
}

export type GuestContact = {
  /** Existing guest picked by the host; otherwise the guest is found or created by phone. */
  guestId?: string;
  phone: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  language?: Lang;
  marketingConsent?: boolean;
  /** Guest who gave no details: the staff booking is saved without any guest profile. */
  anonymous?: boolean;
};

export type NewReservation = {
  guest: GuestContact;
  partySize: number;
  start: string;
  /** Defaults to the turn time for the party size. */
  durationMinutes?: number;
  /** Empty = assign automatically (best single table, then a combination). */
  tableIds?: string[];
  source: ReservationSource;
  notifyChannel: Channel;
  occasion?: string | null;
  requests?: string | null;
  status?: Extract<ReservationStatus, "confirmed" | "seated">;
};

export type ReservationPatch = Partial<
  Pick<Reservation, "status" | "start" | "tableIds" | "partySize" | "requests" | "occasion" | "notifyChannel" | "guestConfirmed">
> & { durationMinutes?: number };

export type WaitlistInput = Pick<WaitlistEntry, "name" | "partySize" | "quotedMinutes" | "zoneId" | "tableId" | "notes" | "autoNotify" | "notifyChannel"> & {
  phone: string;
  /** Existing guest picked by the host. */
  guestId?: string;
};

export type GuestInput = Omit<Guest, "id" | "restaurantId" | "createdAt" | "source"> & { source?: Guest["source"] };

export type GuestProfile = {
  guest: Guest;
  stats: GuestStats;
  notes: GuestNote[];
  reservations: Reservation[];
  reviews: Review[];
};

export type UploadKind = "logo" | "photo" | "menu" | "floor_plan" | "guest_import";

/** What a guest's booking page may see — no other guests' data. */
export type PublicRestaurant = {
  zones?: {id:string;name:L10n}[];
  restaurant: Restaurant;
  shifts: Shift[];
  specialDays: SpecialDay[];
  booking: BookingSettings;
  channels: Record<Channel, boolean>;
};

export type TokenReservation = {
  reservation: Pick<Reservation, "riskReconfirmRequested" | "id" | "partySize" | "start" | "end" | "acceptedDurationMinutes" | "status" | "guestConfirmed" | "notifyChannel">;
  restaurant: Pick<Restaurant, "name" | "address" | "phone" | "slug" | "logoUrl">;
  guestFirstName: string;
};

export type PublicBookingInput = {
  entryChannel?: import("@/lib/domain/growth-analytics").EntryChannel;
  acceptedDurationMinutes?: number;
  shortVisitAccepted?: boolean;
  partySize: number;
  start: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  notifyChannel: Channel;
  occasion: string | null;
  requests: string | null;
  marketingConsent: boolean;
  language: Lang;
};

/** What the private review page shows: only this visit, nothing about other guests. */
export type TokenReview = {
  restaurant: Pick<Restaurant, "name" | "slug" | "logoUrl" | "phone" | "publicReviewLinks">;
  visit: Pick<Reservation, "start" | "partySize">;
  guestFirstName: string;
  state: Exclude<ReviewState, "none">;
  review: ReviewInput | null;
};

/** One booking in a guest's optional account, at any tabla restaurant they booked with. */
export type MyBooking = Pick<Reservation, "id" | "start" | "end" | "partySize" | "status" | "guestConfirmed"> & {
  restaurant: Pick<Restaurant, "name" | "slug" | "address" | "phone" | "logoUrl" | "publicReviewLinks">;
  /** Only for upcoming bookings, to confirm or cancel. */
  manageToken: string | null;
  review: ReviewInput | null;
  reviewState: ReviewState;
};

export type GuestAccountPatch = Pick<GuestAccount, "firstName" | "lastName" | "email" | "language">;

export type RestaurantSummary = Restaurant & { reservations30d: number; guests: number; tables: number };

/** A new restaurant is signed in straight away, or must confirm the owner's email first (own Supabase with confirmation on). */
export type RegisterResult = { session: Session } | { confirmEmail: string };

export interface Repository {
  createRestaurantGroup(name:string,restaurantIds:string[]):Promise<void>;
  listBranches(): Promise<import('@/lib/domain/restaurant-growth').Branch[]>;
  switchBranch(id:string): Promise<Session>;
  getGroup(): Promise<import('@/lib/domain/restaurant-growth').RestaurantGroup|null>;
  saveGroupSetup(setup:import('@/lib/domain/restaurant-growth').GroupSetup):Promise<void>;
  saveGroupSharing(sharing:import('@/lib/domain/restaurant-growth').SharingPolicy):Promise<void>;
  listGroupGuests():Promise<import('@/lib/domain/restaurant-growth').GroupGuest[]>;
  listGroupReservations(from:string,to:string):Promise<Reservation[]>;
  listMenuItems():Promise<import('@/lib/domain/restaurant-growth').MenuItem[]>;
  saveMenuItem(item:import('@/lib/domain/restaurant-growth').MenuItem):Promise<void>;
  listEventOffers():Promise<import('@/lib/domain/restaurant-growth').EventOffer[]>;
  saveEventOffer(offer:import('@/lib/domain/restaurant-growth').EventOffer):Promise<void>;
  listPayments():Promise<import('@/lib/domain/restaurant-growth').PaymentRequest[]>;
  createPayment(input:Omit<import('@/lib/domain/restaurant-growth').PaymentRequest,'id'|'restaurantId'|'token'|'status'|'createdAt'|'preorder'>):Promise<import('@/lib/domain/restaurant-growth').PaymentRequest>;
  getPublicPayment(token:string):Promise<import('@/lib/domain/restaurant-growth').PublicPayment|null>;
  savePublicPreorder(token:string,items:{menuItemId:string;quantity:number}[]):Promise<void>;
  getPublicOffers(slug:string):Promise<import('@/lib/domain/restaurant-growth').EventOffer[]>;
  reservePublicOffer(slug:string,offerId:string,party:number,name:string,phone:string):Promise<{token:string}>;
  joinPublicWaitlist(slug:string,input:import('@/lib/domain/restaurant-growth').PublicWaitlistInput):Promise<{token:string}>;
  getPublicWaitlist(token:string):Promise<import('@/lib/domain/restaurant-growth').PublicWaitlist|null>;
  leavePublicWaitlist(token:string):Promise<void>;
  sendLapsedMessage(guestId:string,body:string):Promise<void>;
  requestRiskAction(id:string):Promise<void>;
  listEvents(): Promise<RestaurantEvent[]>;
  saveEvent(input: EventInput, id?: string): Promise<RestaurantEvent>;
  createPublicEvent(slug: string, input: EventInput): Promise<{status: RestaurantEvent["status"]}>;
  extendVisit(id: string, expectedEnd: string): Promise<void>;
  listIncidents(): Promise<Incident[]>;
  saveIncident(input: IncidentInput, id?: string): Promise<Incident>;
  resolveIncident(id: string, resolution: string): Promise<void>;
  listReviewActions(): Promise<ReviewAction[]>;
  updateReviewAction(id: string, patch: Pick<ReviewAction, "status" | "note" | "read">): Promise<void>;
  listCampaigns(): Promise<Campaign[]>;
  saveCampaign(campaign: Campaign): Promise<void>;
  mergeGuests(targetId: string, sourceId: string): Promise<void>;
  readonly mode: "demo" | "supabase";

  getSession(): Promise<Session | null>;
  signIn(email: string, password: string): Promise<Session>;
  /** Self-registration from the business page: creates the restaurant and its owner account. */
  registerRestaurant(input: RegisterRestaurantInput): Promise<RegisterResult>;
  signOut(): Promise<void>;
  /** Sets a new password for the signed-in account. */
  changePassword(password: string): Promise<void>;
  /** Creates a staff account with a temporary password set by the owner or manager. */
  addTeamMember(input: { name: string; email: string; password: string; role: "manager" | "host" }): Promise<void>;
  setTeamRole(id: string, role: "manager" | "host"): Promise<void>;
  removeTeamMember(id: string): Promise<void>;

  getRestaurant(): Promise<Restaurant>;
  updateRestaurant(patch: Partial<Omit<Restaurant, "id" | "createdAt">>): Promise<Restaurant>;
  /** Stores a file (Supabase Storage) and returns its URL. */
  uploadFile(kind: UploadKind, file: File): Promise<string>;

  getFloor(): Promise<Floor>;
  saveFloor(floor: Floor): Promise<void>;
  getLiveStatuses(): Promise<TableLiveStatus[]>;
  setTableStatus(tableId: string, status: TableStatus): Promise<void>;

  getSettings(): Promise<RestaurantSettings>;
  updateSettings(patch: Partial<RestaurantSettings>): Promise<void>;
  listGuestNotifications(): Promise<GuestNotification[]>;
  saveGuestNotification(input: GuestNotificationInput, id?: string): Promise<GuestNotification>;
  deleteGuestNotification(id: string): Promise<void>;

  listReservations(range: { from: string; to: string }): Promise<Reservation[]>;
  createReservation(input: NewReservation): Promise<Reservation>;
  updateReservation(id: string, patch: ReservationPatch): Promise<Reservation>;

  listGuests(): Promise<GuestWithStats[]>;
  getGuest(id: string): Promise<GuestProfile>;
  saveGuest(input: GuestInput & { id?: string }): Promise<Guest>;
  addNote(guestId: string, body: string, pinned: boolean): Promise<void>;
  addNoteWithLabels(guestId: string, body: string, labels: NoteLabel[]): Promise<void>;
  setNotePinned(noteId: string, pinned: boolean): Promise<void>;
  deleteNote(noteId: string): Promise<void>;
  listTags(): Promise<GuestTag[]>;
  createTag(tag: Omit<GuestTag, "id" | "restaurantId">): Promise<GuestTag>;
  updateTag(id: string, tag: Omit<GuestTag, "id" | "restaurantId">): Promise<GuestTag>;
  deleteTag(id: string): Promise<void>;
  importGuests(fileName: string, plan: ImportPlan): Promise<ImportRecord>;

  /** Guests still waiting, longest wait first. */
  listWaitlist(): Promise<WaitlistEntry[]>;
  /** Saves the guest by phone number (one profile per phone) and adds them to the waitlist. */
  addToWaitlist(input: WaitlistInput): Promise<WaitlistEntry>;
  updateWaitlistEntry(id: string, input: WaitlistInput): Promise<void>;
  updateWaitlist(id: string, status: Extract<WaitlistEntry["status"], "left">): Promise<void>;
  /** Sends the "table ready" message now (WhatsApp or SMS). */
  notifyWaitlist(id: string): Promise<void>;
  /** Seats the guest now as a walk-in at the chosen tables (empty = pick automatically). */
  seatWaitlist(id: string, tableIds: string[]): Promise<Reservation>;

  listMessages(): Promise<OutboxMessage[]>;

  getPublicRestaurant(slug: string): Promise<PublicRestaurant | null>;
  getPublicSlots(slug: string, day: string, partySize: number): Promise<Slot[]>;
  createPublicReservation(slug: string, input: PublicBookingInput): Promise<{ manageToken: string }>;
  getReservationByToken(token: string): Promise<TokenReservation | null>;
  respondByToken(token: string, action: "confirm" | "cancel"): Promise<void>;

  /** Restaurant team: private guest reviews, newest first. */
  listReviews(): Promise<Review[]>;
  /** Restaurant team: public Google reviews, newest first. */
  listGoogleReviews(): Promise<import("@/lib/domain/types").GoogleReview[]>;
  /** Guest, from the review request link — no account needed. */
  getReviewByToken(token: string): Promise<TokenReview | null>;
  submitReviewByToken(token: string, input: ReviewInput): Promise<void>;

  /** Optional guest account (separate from the restaurant team sign-in). */
  getGuestAccount(): Promise<GuestAccount | null>;
  /** Sends a one-time code by WhatsApp or SMS. The demo returns the code instead of sending it. */
  requestGuestCode(phone: string, channel: "whatsapp" | "sms", language?: Lang): Promise<{ demoCode: string | null }>;
  /** Verifies the signed-in owner's mobile with a WhatsApp code. */
  requestOwnerPhoneCode(phone: string, language: Lang): Promise<{ demoCode: string | null }>;
  verifyOwnerPhoneCode(phone: string, code: string): Promise<void>;
  verifyGuestCode(phone: string, code: string): Promise<GuestAccount>;
  updateGuestAccount(patch: GuestAccountPatch): Promise<GuestAccount>;
  signOutGuest(): Promise<void>;
  /** Removes the login only; restaurants keep their own visit history. */
  deleteGuestAccount(): Promise<void>;
  listMyBookings(): Promise<MyBooking[]>;
  submitMyReview(reservationId: string, input: ReviewInput): Promise<void>;

  openDemoHq?(): Promise<Session>;
  getHqBilling(): Promise<HqBilling>;
  saveHqPlan(plan: HqPlan): Promise<void>;
  saveHqSubscription(subscription: HqSubscription): Promise<void>;
  listHqUsers(): Promise<HqUser[]>;
  listHqActivity(): Promise<HqActivity[]>;
  getHqSettings(): Promise<HqSettings>;
  saveHqSettings(settings: HqSettings): Promise<void>;
  updateHqRestaurant(id: string, input: HqRestaurantInput): Promise<void>;
  listRestaurants(): Promise<RestaurantSummary[]>;
  createRestaurant(input: { name: L10n; slug: string; email: string; phone: string }): Promise<Restaurant>;
  setRestaurantSuspended(id: string, suspended: boolean): Promise<void>;

  /** Demo only: rebuild the sample restaurant. */
  resetDemo?(): Promise<void>;
}
