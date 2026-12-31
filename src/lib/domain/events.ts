import type { BookingSettings, DiningTable, Reservation } from './types';
export type EventStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'completed';
export type RestaurantEvent = {
  id: string; restaurantId: string; name: string; start: string; end: string; partySize: number;
  scope: 'restaurant' | 'tables'; tableIds: string[]; status: EventStatus;
  source: 'online' | 'phone' | 'in_person'; contactName: string; phone: string; notes: string;
  createdAt: string; token: string;
};
export type EventInput = Omit<RestaurantEvent, 'id' | 'restaurantId' | 'createdAt' | 'token'>;
export function eventConfirmation(party: number, booking: BookingSettings): EventStatus {
  return booking.eventConfirmation === 'auto' || (booking.eventConfirmation === 'party_size' && party <= (booking.eventAutoConfirmMax ?? 12)) ? 'confirmed' : 'pending';
}
export function eventReservations(events: readonly RestaurantEvent[], tables: readonly DiningTable[], totalSeats = 200): Reservation[] {
  return events.filter(e => e.status === 'confirmed').map(e => ({
    id: e.id, eventId: e.id, eventName: e.name, restaurantId: e.restaurantId, guestId: null,
    partySize: e.scope === 'restaurant' && tables.length===0 ? totalSeats : e.partySize, start: e.start, end: e.end,
    tableIds: e.scope === 'restaurant' ? tables.map(t => t.id) : e.tableIds, status: 'confirmed', source: 'phone',
    notifyChannel: 'sms', occasion: e.name, requests: null, manageToken: '', guestConfirmed: true, spendAmd: null, createdAt: e.createdAt, createdBy: '',
  }));
}
export function eventConflicts(event: Pick<RestaurantEvent, 'id'|'start'|'end'|'scope'|'tableIds'>, visits: readonly Reservation[]): boolean {
  return visits.some(r => r.id !== event.id && ['confirmed','seated'].includes(r.status) && Date.parse(r.start) < Date.parse(event.end) && Date.parse(r.expectedEnd ?? r.end) > Date.parse(event.start) && (event.scope === 'restaurant' || r.tableIds.some(t => event.tableIds.includes(t))));
}
