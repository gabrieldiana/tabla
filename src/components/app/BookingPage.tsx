import {PublicWaitlistJoin} from "@/components/waitlist/PublicWaitlistJoin";
import {PublicEventOffers} from "@/components/events/PublicEventOffers";
import type {EntryChannel} from "@/lib/domain/growth-analytics";
import { EventForm } from "@/components/events/EventForm";
import { restaurantAt, restaurantParts } from "@/lib/domain/restaurant-time";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { CalendarCheck2, CheckCircle2, FileText, MapPin, Minus, Phone, Plus, UserRound, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Wordmark } from "@/components/app/Brand";
import { LanguageSwitch } from "@/components/app/LanguageSwitch";
import { ChannelIcon } from "@/components/app/Badges";
import { DateField } from "@/components/app/DateField";
import { repo } from "@/lib/data";
import { guestAccountQuery, publicRestaurantQuery, publicSlotsQuery } from "@/lib/data/queries";
import { addDays, atMinutes, dateKey } from "@/lib/domain/time";
import { formatPhone, normalizePhone, smsAllowed } from "@/lib/domain/phone";
import { CHANNELS, type Channel } from "@/lib/domain/types";
import { bookingErrorText } from "@/lib/errors";
import { fmtDate, fmtDay } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL, OCCASIONS } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function BookingUnavailable() {
  const { tr } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <Wordmark />
      <p className="font-display text-2xl">{tr("This booking page isn't available", "Այս ամրագրման էջը հասանելի չէ", "Эта страница бронирования недоступна")}</p>
      <p className="text-sm text-muted-foreground">{tr("Please contact the restaurant directly.", "Խնդրում ենք կապվել ռեստորանի հետ։", "Пожалуйста, свяжитесь с рестораном напрямую.")}</p>
    </div>
  );
}

export function BookingPage({ slug, source="other" }: { slug: string;source?:EntryChannel }) {
  const { tr, tl, lang, pick } = useI18n();
  const { data: pub } = useSuspenseQuery(publicRestaurantQuery(slug));
  const today = pub ? restaurantParts(new Date(),pub.restaurant.timezone).day : dateKey(new Date());
  const [party, setParty] = useState(2);
  const [day, setDay] = useState(today);
  const [time, setTime] = useState<string | null>(null);
  const [step, setStep] = useState<"pick" | "details" | "done">("pick");
  const [waitOpen,setWaitOpen]=useState(false);
  const [eventOpen,setEventOpen]=useState(false);
  const [shortAccepted,setShortAccepted]=useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [occasion, setOccasion] = useState("none");
  const [requests, setRequests] = useState("");
  const [consent, setConsent] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  const slots = useQuery({ ...publicSlotsQuery(slug, day, party), enabled: !!pub });
  const { data: account } = useQuery(guestAccountQuery());
  // Signed in to the optional guest account? Fill in what we know (still editable).
  useEffect(() => {
    if (!account) return;
    setFirst((v) => v || account.firstName);
    setLast((v) => v || account.lastName);
    setPhone((v) => v || formatPhone(account.phone));
    setEmail((v) => v || (account.email ?? ""));
  }, [account]);
  const book = useMutation({
    mutationFn: () => repo().createPublicReservation(slug, {
      entryChannel:source,partySize: party, start: restaurantAt(day, Number(time?.slice(0, 2)) * 60 + Number(time?.slice(3, 5)),pub?.restaurant.timezone??"Asia/Yerevan").toISOString(),
      ...(slots.data?.find(s=>s.time===time)?.short ? {acceptedDurationMinutes:slots.data.find(s=>s.time===time)?.durationMinutes??0,shortVisitAccepted:shortAccepted} : {}),
      firstName: first.trim(), lastName: last.trim(), phone, email: email.trim() || null, notifyChannel: channel,
      occasion: occasion === "none" ? null : occasion, requests: requests.trim() || null, marketingConsent: consent, language: lang,
    }),
    onSuccess: (r) => { setToken(r.manageToken); setStep("done"); },
  });

  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, i)), [today]);
  if (!pub) return <BookingUnavailable />;
  const r = pub.restaurant;
  const max = pub.booking.maxPartyOnline;
  const enabled = CHANNELS.filter((c) => pub.channels[c]);
  const e164 = normalizePhone(phone);
  const channelOk = channel === "email" ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) : channel === "sms" ? !!e164 && smsAllowed(e164) : true;
  const chosen=slots.data?.find(s=>s.time===time);
  const valid = (!chosen?.short || shortAccepted) && first.trim().length >= 2 && !!e164 && channelOk;
  const grouped = pub.shifts
    .map((s) => ({ shift: s, list: (slots.data ?? []).filter((x) => x.shiftId === s.id) }))
    .filter((g) => g.list.length > 0);
  const cover = r.photoUrls[0];

  return (
    <div className="min-h-dvh bg-secondary/50 pb-10">
      <div className="mx-auto max-w-xl">
        <div data-testid="booking-cover" className="relative h-52 overflow-hidden bg-primary sm:h-64 sm:rounded-b-[2rem]">
          {cover && <>
            <img src={cover} alt="" fetchPriority="high" width={1600} height={900} className="size-full object-cover" />
            <div className="absolute inset-0 bg-linear-to-t from-primary-deep/85 via-primary-deep/20 to-transparent" />
          </>}
          <div className="absolute right-3 top-3 flex items-center gap-2">
            <Link to="/account" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card/90 px-3 text-xs font-semibold text-primary hover:bg-card">
              <UserRound className="size-4" />{account ? tr("My bookings", "Իմ ամրագրումները", "Мои брони") : tr("Sign in", "Մուտք", "Войти")}
            </Link>
            <span className="rounded-full bg-card/90"><LanguageSwitch /></span>
          </div>
          <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-5 text-primary-foreground">
            {r.logoUrl && <img src={r.logoUrl} alt="" className="size-14 rounded-2xl bg-card object-contain p-1" />}
            <div className="min-w-0">
              <h1 className="truncate text-3xl">{pick(r.name)}</h1>
              <p className="flex items-center gap-1 truncate text-sm text-primary-foreground/85"><MapPin className="size-4 shrink-0" />{pick(r.address)}</p>
            </div>
          </div>
        </div>

        <div className="-mt-4 px-3 sm:px-0">
          <div className="surface relative p-5">
            {pick(r.description) && step !== "done" && <p className="mb-4 text-sm text-muted-foreground">{pick(r.description)}</p>}
            {r.menu.length > 0 && step !== "done" && (
              <Button variant="outline" size="sm" className="mb-4" onClick={() => setMenuOpen(true)}><UtensilsCrossed />{tr("Menu", "Մենյու", "Меню")}</Button>
            )}

            {step === "pick" && <PublicEventOffers slug={slug}/>}
            {step === "pick" && <Button variant="outline" className="mb-4" onClick={()=>setEventOpen(true)}>{tr("Book an event","Ամրագրել միջոցառում","Забронировать мероприятие")}</Button>}
            {step === "pick" && (
              <div className="space-y-6">
                <section>
                  <h2 className="mb-2 text-lg">{tr("How many guests?", "Քանի՞ հյուր", "Сколько гостей?")}</h2>
                  <div className="flex items-center gap-3">
                    <Button variant="outline" size="icon" aria-label={tr("Fewer", "Քիչ", "Меньше")} onClick={() => { setParty((p) => Math.max(1, p - 1)); setTime(null); }}><Minus /></Button>
                    <span className="w-10 text-center font-display text-3xl tabular-nums" aria-live="polite">{party}</span>
                    <Button variant="outline" size="icon" aria-label={tr("More", "Շատ", "Больше")} disabled={party >= max} onClick={() => { setParty((p) => Math.min(max, p + 1)); setTime(null); }}><Plus /></Button>
                  </div>
                  {party >= max && r.phone && (
                    <p className="mt-2 text-xs text-muted-foreground">{tr(`More than ${max}? Call us:`, `${max}-ից ավելի՞։ Զանգահարեք՝`, `Больше ${max}? Позвоните:`)} <a href={`tel:${r.phone}`} className="font-semibold text-primary">{r.phone}</a></p>
                  )}
                </section>

                <section>
                  <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <h2 className="text-lg">{tr("Which day?", "Ո՞ր օրը", "Какой день?")}</h2>
                    <DateField value={day} onChange={(d) => { setDay(d); setTime(null); }} disabledBefore={today} />
                  </div>
                  <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                    {days.map((d) => {
                      const date = atMinutes(d, 0);
                      const closed = pub.specialDays.some((s) => s.date === d && s.closed);
                      return (
                        <button key={d} disabled={closed} onClick={() => { setDay(d); setTime(null); }} className={cn("flex w-14 shrink-0 flex-col items-center rounded-2xl border py-2 text-xs disabled:opacity-35", day === d ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent")}>
                          <span className="font-semibold capitalize">{fmtDate(date, lang, { weekday: "short" })}</span>
                          <span className="font-display text-xl">{date.getDate()}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section>
                  <h2 className="mb-2 text-lg">{tr("What time?", "Ո՞ր ժամին", "Во сколько?")}</h2>
                  {slots.isLoading ? (
                    <div className="grid grid-cols-4 gap-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-10 rounded-full" />)}</div>
                  ) : grouped.length === 0 ? (
                    <p className="rounded-2xl bg-secondary px-4 py-4 text-center text-sm text-muted-foreground">{tr("No free tables this day. Try another day or fewer guests.", "Այս օրը ազատ սեղաններ չկան։ Փորձեք այլ օր կամ քիչ հյուրեր։", "В этот день нет свободных столов. Попробуйте другой день или меньше гостей.")}</p>
                  ) : (
                    <div className="space-y-3">
                      {grouped.map(({ shift, list }) => (
                        <div key={shift.id}>
                          <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">{pick(shift.name)}</p>
                          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                            {list.map((sl) => (
                              <button key={sl.time} onClick={() => {setTime(sl.time);setShortAccepted(false);}} className={cn("h-10 rounded-full border text-sm font-semibold tabular-nums", time === sl.time ? "border-primary bg-primary text-primary-foreground" : "border-primary/30 bg-card text-primary hover:bg-accent")}>{sl.time}{sl.short&&<span className="ml-1 text-[10px]">· {sl.durationMinutes} {tr("min","ր","мин")}</span>}</button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {day===today&&<Button variant="outline" className="w-full" onClick={()=>setWaitOpen(true)}>{tr('Preferred time full? Join the waitlist','Նախընտրած ժամին լի՞քն է․ միացեք սպասման ցուցակին','Нужное время занято? Встаньте в лист ожидания')}</Button>}
                <Button variant="solid" size="lg" className="w-full" disabled={!time} onClick={() => setStep("details")}>{tr("Continue", "Շարունակել", "Продолжить")}</Button>
              </div>
            )}

            {step === "details" && time && (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) book.mutate(); }}>
                <button type="button" onClick={() => setStep("pick")} className="w-full rounded-2xl bg-mint/70 px-4 py-3 text-left">
                  <span className="block text-xs font-semibold text-muted-foreground">{tr("Change", "Փոխել", "Изменить")}</span>
                  <span className="block font-display text-lg capitalize">{fmtDay(day, lang)} · {time} · {tr(`${party} guests`, `${party} հյուր`, `гостей: ${party}`)}</span>
                </button>
                {chosen?.short && <section className="space-y-2 rounded-2xl border-2 border-primary bg-accent p-4"><p className="font-semibold">{tr(`Shorter visit: ${chosen.durationMinutes} minutes. Please leave by ${new Date(chosen.departure??"").toLocaleTimeString("en-GB",{timeZone:r.timezone,hour:"2-digit",minute:"2-digit"})}.`,`Կարճ այց՝ ${chosen.durationMinutes} րոպե։ Խնդրում ենք ավարտել մինչև ${new Date(chosen.departure??"").toLocaleTimeString("en-GB",{timeZone:r.timezone,hour:"2-digit",minute:"2-digit"})}։`,`Короткий визит: ${chosen.durationMinutes} минут. Просим освободить стол до ${new Date(chosen.departure??"").toLocaleTimeString("en-GB",{timeZone:r.timezone,hour:"2-digit",minute:"2-digit"})}.`)}</p><label className="flex items-center gap-2"><Checkbox checked={shortAccepted} onCheckedChange={v=>setShortAccepted(v===true)}/>{tr("I accept this shorter visit","Համաձայն եմ այս կարճ այցին","Я согласен на короткий визит")}</label></section>}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><Label htmlFor="bk-first">{tr("First name", "Անուն", "Имя")}</Label><Input id="bk-first" autoComplete="given-name" value={first} onChange={(e) => setFirst(e.target.value)} required /></div>
                  <div><Label htmlFor="bk-last">{tr("Last name", "Ազգանուն", "Фамилия")}</Label><Input id="bk-last" autoComplete="family-name" value={last} onChange={(e) => setLast(e.target.value)} /></div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="bk-phone">{tr("Mobile number", "Բջջային համար", "Мобильный номер")}</Label>
                    <Input id="bk-phone" inputMode="tel" autoComplete="tel" placeholder="+374 91 234 567" value={phone} onChange={(e) => setPhone(e.target.value)} required aria-invalid={phone !== "" && !e164} />
                    <p className="mt-1 text-xs text-muted-foreground">{account ? tr("Filled in from your Tabla account.", "Լրացված է Ձեր Tabla հաշվից։", "Заполнено из вашего аккаунта Tabla.") : tr("No account needed — we recognise you by your number next time.", "Գրանցում պետք չէ — հաջորդ անգամ կճանաչենք Ձեզ համարով։", "Регистрация не нужна — в следующий раз узнаем вас по номеру.")}</p>
                  </div>
                </div>
                <fieldset>
                  <legend className="mb-1.5 text-sm font-semibold">{tr("Send my confirmation by", "Հաստատումն ուղարկել", "Подтверждение прислать в")}</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {enabled.map((c) => {
                      const disabled = c === "sms" && !!e164 && !smsAllowed(e164);
                      return (
                        <button type="button" key={c} disabled={disabled} onClick={() => setChannel(c)} className={cn("flex flex-col items-center gap-1 rounded-2xl border py-3 text-xs font-semibold disabled:opacity-35", channel === c ? "border-primary bg-accent text-primary" : "hover:bg-secondary")}>
                          <ChannelIcon channel={c} className="size-5" />{tl(CHANNEL_LABEL[c])}
                        </button>
                      );
                    })}
                  </div>
                  {channel === "sms" && e164 && !smsAllowed(e164) && <p className="mt-1 text-xs text-destructive">{tr("SMS works for Armenian numbers only.", "SMS-ը աշխատում է միայն հայկական համարների համար։", "SMS только для армянских номеров.")}</p>}
                </fieldset>
                {channel === "email" && (
                  <div><Label htmlFor="bk-email">{tr("Email", "Էլ. փոստ", "Эл. почта")}</Label><Input id="bk-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="bk-occ">{tr("Occasion", "Առիթ", "Повод")}</Label>
                    <Select value={occasion} onValueChange={setOccasion}>
                      <SelectTrigger id="bk-occ"><SelectValue /></SelectTrigger>
                      <SelectContent className="rounded-2xl"><SelectItem value="none">—</SelectItem>{Object.entries(OCCASIONS).map(([k, v]) => <SelectItem key={k} value={k}>{tl(v)}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-2"><Label htmlFor="bk-req">{tr("Anything we should know?", "Ինչ-որ բան պե՞տք է իմանանք", "Что нам стоит знать?")}</Label><Textarea id="bk-req" placeholder={tr("Allergies, high chair, terrace…", "Ալերգիա, մանկական աթոռ, տեռաս…", "Аллергия, детский стул, терраса…")} value={requests} onChange={(e) => setRequests(e.target.value)} /></div>
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
                  <span>{tr(`I agree to receive marketing messages, news and offers from ${pick(r.name)}.`, `Համաձայն եմ ստանալ մարքեթինգային հաղորդագրություններ, նորություններ և առաջարկներ ${pick(r.name)} ռեստորանից։`, `Я согласен получать маркетинговые сообщения, новости и предложения от ресторана ${pick(r.name)}.`)}</span>
                </label>
                {book.error && <p className="rounded-xl bg-destructive-soft px-3 py-2 text-sm text-destructive" role="alert">{bookingErrorText(book.error, tr)}</p>}
                <Button type="submit" variant="solid" size="lg" className="w-full" disabled={!valid || book.isPending}><CalendarCheck2 />{tr("Book the table", "Ամրագրել սեղանը", "Забронировать стол")}</Button>
                <p className="text-center text-xs text-muted-foreground">{tr("Pay at the restaurant. Free cancellation from the link in your confirmation.", "Վճարումը ռեստորանում։ Անվճար չեղարկում հաստատման հղումով։", "Оплата в ресторане. Бесплатная отмена по ссылке из подтверждения.")}</p>
              </form>
            )}

            {step === "done" && time && (
              <div className="py-4 text-center">
                <CheckCircle2 className="mx-auto size-14 text-success" />
                <h2 className="mt-3 text-3xl">{tr("You're booked!", "Ամրագրված է։", "Готово, стол забронирован!")}</h2>
                <p className="mt-2 font-display text-lg capitalize">{fmtDay(day, lang)} · {time} · {tr(`${party} guests`, `${party} հյուր`, `гостей: ${party}`)}</p>
                <p className="mt-2 text-sm text-muted-foreground">{tr(`A confirmation is on its way by ${tl(CHANNEL_LABEL[channel])}. We'll remind you before your visit.`, `Հաստատումն ուղարկվում է ${tl(CHANNEL_LABEL[channel])}-ով։ Կհիշեցնենք այցից առաջ։`, `Подтверждение придёт в ${tl(CHANNEL_LABEL[channel])}. Мы напомним перед визитом.`)}</p>
                {token && (
                  <Button variant="default" className="mt-5" asChild>
                    <a href={`/m/${token}`}>{tr("Manage my booking", "Կառավարել ամրագրումը", "Управлять бронью")}</a>
                  </Button>
                )}
                {r.phone && <p className="mt-4 text-sm"><a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 font-semibold text-primary"><Phone className="size-4" />{r.phone}</a></p>}
                <p className="mt-4 text-xs text-muted-foreground">{tr(`After your visit we'll ask by ${tl(CHANNEL_LABEL[channel])} how it went.`, `Այցից հետո ${tl(CHANNEL_LABEL[channel])}-ով կհարցնենք, թե ինչպես անցավ։`, `После визита спросим в ${tl(CHANNEL_LABEL[channel])}, как всё прошло.`)}</p>
                {!account && (
                  <div className="mt-5 rounded-2xl border border-dashed p-4 text-left">
                    <p className="flex items-center gap-2 font-semibold"><UserRound className="size-5 text-primary" />{tr("Keep your bookings in one place", "Պահեք ամրագրումները մեկ տեղում", "Все брони в одном месте")}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{tr("Optional: create a free account with your phone number to see your bookings and rate visits.", "Ըստ ցանկության՝ ստեղծեք անվճար հաշիվ Ձեր հեռախոսահամարով՝ ամրագրումները տեսնելու և այցերը գնահատելու համար։", "По желанию: создайте бесплатный аккаунт по номеру телефона, чтобы видеть брони и оценивать визиты.")}</p>
                    <Button variant="outline" size="sm" className="mt-3" asChild><Link to="/account">{tr("Create an account", "Ստեղծել հաշիվ", "Создать аккаунт")}</Link></Button>
                  </div>
                )}
              </div>
            )}
          </div>
          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">{tr("Bookings by", "Ամրագրումները՝", "Бронирование:")} <span className="brand text-base text-primary">Tabla</span></p>
        </div>
      </div>

      <Dialog open={waitOpen} onOpenChange={setWaitOpen}><DialogContent><DialogHeader><DialogTitle>{tr('Join the waitlist','Միանալ սպասման ցուցակին','Встать в лист ожидания')}</DialogTitle></DialogHeader><PublicWaitlistJoin slug={slug} party={party} zones={pub.zones??[]}/></DialogContent></Dialog>
      <Dialog open={eventOpen} onOpenChange={setEventOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{tr("Book an event","Ամրագրել միջոցառում","Забронировать мероприятие")}</DialogTitle></DialogHeader><EventForm timezone={r.timezone} slug={slug} onDone={()=>setEventOpen(false)}/></DialogContent></Dialog>
      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle className="font-display text-2xl font-medium">{tr("Menu", "Մենյու", "Меню")}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {r.menu.map((m) => m.kind === "image" ? (
              <img key={m.id} src={m.url} alt={m.name} loading="lazy" className="w-full rounded-2xl border" />
            ) : (
              <a key={m.id} href={m.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl border px-4 py-3 font-semibold hover:bg-accent"><FileText className="size-5 text-primary" />{m.name}</a>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
