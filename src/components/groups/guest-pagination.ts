export const GROUP_GUEST_PAGE_SIZE = 5;
export function groupGuestPage<T>(guests: readonly T[], requestedPage = 1) {
 const pages=Math.max(1,Math.ceil(guests.length/GROUP_GUEST_PAGE_SIZE));
 const page=Math.max(1,Math.min(pages,Number.isFinite(requestedPage)?Math.trunc(requestedPage):1));
 const start=(page-1)*GROUP_GUEST_PAGE_SIZE;
 const first=Math.max(1,Math.min(page-1,pages-2));
 return {items:guests.slice(start,start+GROUP_GUEST_PAGE_SIZE),page,pages,total:guests.length,start:guests.length?start+1:0,end:Math.min(start+GROUP_GUEST_PAGE_SIZE,guests.length),numbers:Array.from({length:Math.min(3,pages)},(_,i)=>first+i)};
}
