import type { Guest } from './types';
export function possibleDuplicates(guest: Guest, guests: readonly Guest[]) {
 const name = `${guest.firstName} ${guest.lastName}`.trim().toLocaleLowerCase();
 return guests.filter(g => g.id !== guest.id && g.restaurantId === guest.restaurantId && ((!!guest.email && g.email?.toLowerCase() === guest.email.toLowerCase()) || (!!guest.lastName.trim() && !!g.lastName.trim() && `${g.firstName} ${g.lastName}`.trim().toLocaleLowerCase() === name)));
}
export function mergeGuestIdentity(target: Guest, source: Guest): Guest { return {...target, tagIds: [...new Set([...target.tagIds,...source.tagIds])], marketingConsent: target.marketingConsent && source.marketingConsent}; }
