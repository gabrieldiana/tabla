import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, KeyRound, LogOut, MapPin, Save, Star, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Wordmark } from "@/components/app/Brand";
import { LanguageSwitch } from "@/components/app/LanguageSwitch";
import { ChannelIcon, StatusBadge } from "@/components/app/Badges";
import { ConfirmHost, confirmDialog } from "@/components/app/ConfirmHost";
import { ReviewForm, Stars } from "@/components/app/Reviews";
import { repo } from "@/lib/data";
import { guestAccountQuery, myBookingsQuery } from "@/lib/data/queries";
import type { MyBooking } from "@/lib/data/repository";
import { formatPhone, normalizePhone, smsAllowed } from "@/lib/domain/phone";
import type { GuestAccount, Lang, ReviewInput } from "@/lib/domain/types";
import { bookingErrorText } from "@/lib/errors";
import { fmtDate, fmtTime } from "@/lib/format";
import { LANG_LABEL, LANGS, useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/account")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "My bookings — Tabla" },
      { name: "description", content: "Optional guest account: see your restaurant bookings and rate your visits." },
      { property: "og:title", content: "My bookings — Tabla" },
      { property: "og:description", content: "Your restaurant bookings in one place. No account needed to book." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  const { data: account, isLoading } = useQuery(guestAccountQuery());
  return (
    <div className="min-h-dvh bg-secondary/50">
      <div className="mx-auto flex max-w-2xl items-center justify-between p-4"><Wordmark /><LanguageSwitch /></div>
      <main className="mx-auto max-w-2xl px-3 pb-12">
        {isLoading ? <Skeleton className="h-72 w-full rounded-3xl" /> : account ? <MyAccount account={account} /> : <GuestSignIn />}
      </main>
      <ConfirmHost />
    </div>
  );
}

function GuestSignIn() {
  const { tr, tl } = useI18n();
  const qc = useQueryClient();
  const [phone, setPhone] = useState("");
  const [channel, setChannel] = useState<"whatsapp" | "sms">("whatsapp");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const e164 = normalizePhone(phone);
  const smsOk = !e164 || smsAllowed(e164);
  const request = useMutation({
    mutationFn: () => repo().requestGuestCode(phone, channel),
    onSuccess: (r) => { setSentTo(e164); setDemoCode(r.demoCode); setCode(""); },
  });
  const verify = useMutation({
    mutationFn: () => repo().verifyGuestCode(phone, code),
    onSuccess: () => qc.invalidateQueries(),
  });

  return (
    <div className="surface p-6 sm:p-8">
      <p className="eyebrow">{tr("Optional", "Ըստ ցանկության", "По желанию")}</p>
      <h1 className="mt-1 text-3xl">{tr("Your bookings in one place", "Ձեր ամրագրումները մեկ տեղում", "Все ваши брони в одном месте")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{tr("Sign in with your phone number to see the bookings you made at Tabla restaurants and rate your visits. You never need an account to book or leave a review.", "Մուտք գործեք Ձեր հեռախոսահամարով՝ Tabla ռեստորաններում կատարած ամրագրումները տեսնելու և այցերը գնահատելու համար։ Ամրագրելու կամ կարծիք թողնելու համար հաշիվ երբեք պետք չէ։", "Войдите по номеру телефона, чтобы видеть брони в ресторанах Tabla и оценивать визиты. Для брони или отзыва аккаунт не нужен.")}</p>

      {!sentTo ? (
        <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); if (e164 && (channel !== "sms" || smsOk)) request.mutate(); }}>
          <div>
            <Label htmlFor="acc-phone">{tr("Mobile number", "Բջջային համար", "Мобильный номер")}</Label>
            <Input id="acc-phone" inputMode="tel" autoComplete="tel" placeholder="+374 91 234 567" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={phone !== "" && !e164} />
            <p className="mt-1 text-xs text-muted-foreground">{tr("Use the number you book with — your bookings are matched by it.", "Օգտագործեք այն համարը, որով ամրագրում եք․ ամրագրումները կապվում են դրա հետ։", "Укажите номер, с которым бронируете, — брони связаны с ним.")}</p>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">{tr("Send my code by", "Կոդն ուղարկել", "Код прислать в")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["whatsapp", "sms"] as const).map((c) => (
                <button type="button" key={c} aria-pressed={channel === c} disabled={c === "sms" && !smsOk} onClick={() => setChannel(c)} className={cn("flex items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-semibold disabled:opacity-35", channel === c ? "border-primary bg-accent text-primary" : "hover:bg-secondary")}>
                  <ChannelIcon channel={c} className="size-5" />{tl(CHANNEL_LABEL[c])}
                </button>
              ))}
            </div>
          </fieldset>
          {request.error && <p className="rounded-xl bg-destructive-soft px-3 py-2 text-sm text-destructive" role="alert">{bookingErrorText(request.error, tr)}</p>}
          <Button type="submit" variant="solid" size="lg" className="w-full" disabled={!e164 || request.isPending}><KeyRound />{tr("Send code", "Ուղարկել կոդը", "Получить код")}</Button>
        </form>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); if (code.trim().length >= 4) verify.mutate(); }}>
          <p className="text-sm">{tr(`We sent a code to ${formatPhone(sentTo)} by ${tl(CHANNEL_LABEL[channel])}.`, `Կոդն ուղարկվեց ${formatPhone(sentTo)} համարին ${tl(CHANNEL_LABEL[channel])}-ով։`, `Код отправлен на ${formatPhone(sentTo)} в ${tl(CHANNEL_LABEL[channel])}.`)}</p>
          {demoCode && (
            <p className="rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning-foreground" data-testid="demo-code">
              {tr("Demo: nothing is sent yet. Your code is", "Դեմո․ դեռ ոչինչ չի ուղարկվում։ Ձեր կոդն է՝", "Демо: пока ничего не отправляется. Ваш код:")} <strong className="font-mono text-base">{demoCode}</strong>
            </p>
          )}
          <div>
            <Label htmlFor="acc-code">{tr("Code", "Կոդ", "Код")}</Label>
            <Input id="acc-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="font-mono text-lg tracking-[0.3em]" />
          </div>
          {verify.error && <p className="rounded-xl bg-destructive-soft px-3 py-2 text-sm text-destructive" role="alert">{bookingErrorText(verify.error, tr)}</p>}
          <Button type="submit" variant="solid" size="lg" className="w-full" disabled={code.trim().length < 4 || verify.isPending}>{tr("Sign in", "Մուտք", "Войти")}</Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => { setSentTo(null); verify.reset(); }}>{tr("Use another number", "Օգտագործել այլ համար", "Другой номер")}</Button>
        </form>
      )}
    </div>
  );
}

function MyAccount({ account }: { account: GuestAccount }) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const { data: bookings, isLoading } = useQuery(myBookingsQuery());
  const [reviewing, setReviewing] = useState<MyBooking | null>(null);
  const signOut = useMutation({ mutationFn: () => repo().signOutGuest(), onSuccess: () => qc.invalidateQueries() });
  const remove = useMutation({
    mutationFn: () => repo().deleteGuestAccount(),
    onSuccess: async () => { await qc.invalidateQueries(); toast.success(tr("Your account was deleted", "Ձեր հաշիվը ջնջվեց", "Аккаунт удалён")); },
  });
  const submit = useMutation({
    mutationFn: ({ id, input }: { id: string; input: ReviewInput }) => repo().submitMyReview(id, input),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["my-bookings"] }); setReviewing(null); toast.success(tr("Thank you for your review!", "Շնորհակալություն կարծիքի համար։", "Спасибо за отзыв!")); },
  });
  const now = Date.now();
  const upcoming = (bookings ?? []).filter((b) => Date.parse(b.start) > now).reverse();
  const past = (bookings ?? []).filter((b) => Date.parse(b.start) <= now);
  const toRate = past.filter((b) => b.reviewState === "open").length;

  return (
    <div className="space-y-5">
      <div className="surface grid gap-3 p-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <h1 className="truncate text-3xl">{account.firstName ? tr(`Hi ${account.firstName}!`, `Բարև, ${account.firstName}։`, `Здравствуйте, ${account.firstName}!`) : tr("My bookings", "Իմ ամրագրումները", "Мои брони")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{formatPhone(account.phone)}{toRate > 0 && ` · ${tr(`${toRate} visits to rate`, `${toRate} այց՝ գնահատելու`, `визитов для оценки: ${toRate}`)}`}</p>
        </div>
        <Button variant="outline" onClick={() => signOut.mutate()} disabled={signOut.isPending}><LogOut />{tr("Sign out", "Ելք", "Выйти")}</Button>
      </div>

      <section className="surface p-5">
        <h2 className="mb-3 text-xl">{tr("Upcoming", "Առաջիկա", "Предстоящие")}</h2>
        {isLoading ? <Skeleton className="h-20 w-full" /> : upcoming.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr("No upcoming bookings.", "Առաջիկա ամրագրումներ չկան։", "Нет предстоящих броней.")}</p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((b) => (
              <BookingRow key={b.id} b={b} action={b.manageToken ? <Button variant="outline" size="sm" asChild><Link to="/m/$token" params={{ token: b.manageToken }}>{tr("Manage", "Կառավարել", "Управлять")}</Link></Button> : null} />
            ))}
          </ul>
        )}
      </section>

      <section className="surface p-5">
        <h2 className="mb-3 text-xl">{tr("Past visits", "Անցած այցեր", "Прошедшие визиты")}</h2>
        {isLoading ? <Skeleton className="h-20 w-full" /> : past.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr("No visits yet.", "Այցեր դեռ չկան։", "Визитов пока нет.")}</p>
        ) : (
          <ul className="space-y-2">
            {past.map((b) => (
              <BookingRow
                key={b.id}
                b={b}
                action={b.review ? <Stars value={b.review.rating} className="text-base" /> : b.reviewState === "open" ? (
                  <Button variant="solid" size="sm" onClick={() => { submit.reset(); setReviewing(b); }}><Star />{tr("Rate visit", "Գնահատել", "Оценить")}</Button>
                ) : null}
              />
            ))}
          </ul>
        )}
      </section>

      <ProfileForm account={account} />

      <section className="surface p-5">
        <h2 className="text-xl">{tr("Delete account", "Ջնջել հաշիվը", "Удалить аккаунт")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{tr("Removes your login. Restaurants keep their own booking records, and you can still book without an account.", "Ջնջում է Ձեր մուտքը։ Ռեստորանները պահում են իրենց ամրագրումների տվյալները, և Դուք կարող եք շարունակել ամրագրել առանց հաշվի։", "Удаляет вход. Рестораны сохраняют свои записи о бронях, а бронировать можно и без аккаунта.")}</p>
        <Button variant="outline" className="mt-3 text-destructive" disabled={remove.isPending} onClick={async () => (await confirmDialog({ title: tr("Delete your account?", "Ջնջե՞լ Ձեր հաշիվը", "Удалить аккаунт?"), description: tr("You can create a new one any time with the same number.", "Նույն համարով կարող եք ցանկացած ժամանակ նորը ստեղծել։", "Новый можно создать в любой момент с тем же номером."), danger: true })) && remove.mutate()}><Trash2 />{tr("Delete account", "Ջնջել հաշիվը", "Удалить аккаунт")}</Button>
      </section>

      <Dialog open={reviewing !== null} onOpenChange={(o) => !o && !submit.isPending && setReviewing(null)}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          {reviewing && <ReviewDialogBody b={reviewing} onSubmit={(input) => submit.mutate({ id: reviewing.id, input })} pending={submit.isPending} error={submit.error} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ReviewDialogBody({ b, onSubmit, pending, error }: { b: MyBooking; onSubmit: (i: ReviewInput) => void; pending: boolean; error: unknown }) {
  const { lang, pick } = useI18n();
  return (
    <>
      <DialogHeader>
        <DialogTitle className="font-display text-2xl font-medium">{pick(b.restaurant.name)}</DialogTitle>
        <DialogDescription className="capitalize">{fmtDate(b.start, lang, { weekday: "long", day: "numeric", month: "long" })} · {fmtTime(b.start)}</DialogDescription>
      </DialogHeader>
      <ReviewForm onSubmit={onSubmit} pending={pending} error={error} />
    </>
  );
}

function BookingRow({ b, action }: { b: MyBooking; action: React.ReactNode }) {
  const { tr, lang, pick } = useI18n();
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-secondary/60 px-4 py-3">
      <div className="min-w-0">
        <p className="truncate font-semibold">
          <Link to="/b/$slug" params={{ slug: b.restaurant.slug }} className="hover:text-primary hover:underline">{pick(b.restaurant.name)}</Link>
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 capitalize"><CalendarClock className="size-3.5" />{fmtDate(b.start, lang, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · {fmtTime(b.start)}</span>
          <span className="inline-flex items-center gap-1"><Users className="size-3.5" />{b.partySize}</span>
          {pick(b.restaurant.address) && <span className="hidden items-center gap-1 sm:inline-flex"><MapPin className="size-3.5" />{pick(b.restaurant.address)}</span>}
        </p>
        {b.status !== "confirmed" && b.status !== "completed" && <StatusBadge status={b.status} className="mt-1" />}
        {b.reviewState === "expired" && !b.review && <p className="mt-1 text-xs text-muted-foreground">{tr("Review period ended", "Գնահատման ժամկետն ավարտվել է", "Срок для отзыва истёк")}</p>}
      </div>
      <div className="shrink-0">{action}</div>
    </li>
  );
}

function ProfileForm({ account }: { account: GuestAccount }) {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const [first, setFirst] = useState(account.firstName);
  const [last, setLast] = useState(account.lastName);
  const [email, setEmail] = useState(account.email ?? "");
  const [language, setLanguage] = useState<Lang>(account.language);
  useEffect(() => { setFirst(account.firstName); setLast(account.lastName); setEmail(account.email ?? ""); setLanguage(account.language); }, [account]);
  const dirty = first !== account.firstName || last !== account.lastName || email !== (account.email ?? "") || language !== account.language;
  const emailOk = !email.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const save = useMutation({
    mutationFn: () => repo().updateGuestAccount({ firstName: first, lastName: last, email: email.trim() || null, language }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["guest-account"] }); toast.success(tr("Details saved", "Պահպանված է", "Сохранено")); },
    onError: (e) => toast.error(bookingErrorText(e, tr)),
  });
  return (
    <section className="surface p-5">
      <h2 className="text-xl">{tr("My details", "Իմ տվյալները", "Мои данные")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{tr("Used to fill in the booking form for you.", "Օգտագործվում է ամրագրման ձևը Ձեր փոխարեն լրացնելու համար։", "Используются, чтобы заполнять форму брони за вас.")}</p>
      <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (dirty && first.trim() && emailOk) save.mutate(); }}>
        <div><Label htmlFor="acc-first">{tr("First name", "Անուն", "Имя")}</Label><Input id="acc-first" autoComplete="given-name" value={first} onChange={(e) => setFirst(e.target.value)} /></div>
        <div><Label htmlFor="acc-last">{tr("Last name", "Ազգանուն", "Фамилия")}</Label><Input id="acc-last" autoComplete="family-name" value={last} onChange={(e) => setLast(e.target.value)} /></div>
        <div><Label htmlFor="acc-email">{tr("Email (optional)", "Էլ. փոստ (ըստ ցանկության)", "Эл. почта (необязательно)")}</Label><Input id="acc-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!emailOk} /></div>
        <div>
          <Label htmlFor="acc-lang">{tr("Language", "Լեզու", "Язык")}</Label>
          <Select value={language} onValueChange={(v) => setLanguage(v as Lang)}>
            <SelectTrigger id="acc-lang"><SelectValue /></SelectTrigger>
            <SelectContent className="rounded-2xl">{LANGS.map((l) => <SelectItem key={l} value={l}>{LANG_LABEL[l]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="sm:col-span-2"><Button type="submit" variant="solid" disabled={!dirty || !first.trim() || !emailOk || save.isPending}><Save />{tr("Save details", "Պահպանել", "Сохранить")}</Button></div>
      </form>
    </section>
  );
}
