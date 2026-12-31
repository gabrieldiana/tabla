/** Restaurant wall time to an instant, independent of the browser's time zone. */
export function restaurantParts(value: Date | string, timezone: string, formatter?:Intl.DateTimeFormat) {
  const parts = (formatter??new Intl.DateTimeFormat('en-CA', {timeZone: timezone, year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})).formatToParts(new Date(value));
  const p = (key: string) => parts.find(x=>x.type===key)?.value ?? '00';
  return {day:`${p('year')}-${p('month')}-${p('day')}`, minutes:Number(p('hour'))*60+Number(p('minute'))};
}
export function restaurantAt(day: string, minutes: number, timezone: string,formatter?:Intl.DateTimeFormat): Date {
  const [y=1970,m=1,d=1] = day.split('-').map(Number);
  const desired = Date.UTC(y,m-1,d,0,minutes);
  let instant = desired;
  for(let i=0;i<3;i++) {
    const p = restaurantParts(new Date(instant),timezone,formatter);
    const [py=1970,pm=1,pd=1] = p.day.split('-').map(Number);
    instant += desired-Date.UTC(py,pm-1,pd,0,p.minutes);
  }
  const result = new Date(instant);
  const p = restaurantParts(result, timezone,formatter);
  if(p.day!==day || p.minutes!==minutes) throw new Error('closed');
  return result;
}
