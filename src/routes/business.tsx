import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { BellRing, CalendarCheck2, ClipboardList, Link2, LayoutGrid, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/app/Brand";
import { LanguageSwitch } from "@/components/app/LanguageSwitch";
import { TableIcon } from "@/components/app/TableIcon";
import bookingsImage from "@/assets/bookings-diary.jpeg.asset.json";
import guestImage from "@/assets/guest-profile.jpeg.asset.json";
import reviewsImage from "@/assets/guest-reviews.jpeg.asset.json";
import { RegisterRestaurantForm } from "@/components/business/RegisterRestaurantForm";
import { RestaurantIllustration } from "@/components/business/RestaurantIllustration";
import { repo } from "@/lib/data";
import { sessionQuery } from "@/lib/data/queries";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/business")({
  validateSearch: z.object({ mode: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Tabla for restaurants — register your restaurant" },
      { name: "description", content: "Register your restaurant on Tabla: bookings, floor map, guest CRM, reminders and reviews in Armenian, English and Russian." },
      { property: "og:title", content: "Tabla for restaurants — register your restaurant" },
      { property: "og:description", content: "Bookings and guest CRM for restaurants. Register in a minute, then a short guide sets you up." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BusinessPage,
});

function BusinessPage() {
  const { tr } = useI18n();
  const navigate = Route.useNavigate();
  const openRegister = () => {
    document.getElementById("get-started")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const points = [
    { icon: CalendarCheck2, text: tr("Online, phone and walk-in bookings in one diary", "Առցանց, զանգով և առանց ամրագրման հյուրերը՝ մեկ օրագրում", "Онлайн, телефон и гости без брони — в одном журнале") },
    { icon: Users, text: tr("Get to know your guests", "Ճանաչեք ձեր հյուրերին", "Узнайте своих гостей") },
    { icon: BellRing, text: tr("Confirmations and reminders by WhatsApp, SMS or email", "Հաստատումներ և հիշեցումներ WhatsApp-ով, SMS-ով կամ էլ. փոստով", "Подтверждения и напоминания в WhatsApp, SMS или email") },
  ];
  const steps = [
    { icon: ClipboardList, title: tr("Register in a minute", "Գրանցվեք մեկ րոպեում", "Регистрация за минуту"), text: tr("Restaurant name, your name, email and phone. That's all to start.", "Ռեստորանի անունը, ձեր անունը, էլ. փոստն ու հեռախոսը։ Սկսելու համար այսքանը բավական է։", "Название ресторана, ваше имя, email и телефон. Для старта этого достаточно.") },
    { icon: LayoutGrid, title: tr("Follow the setup guide", "Հետևեք ուղեցույցին", "Пройдите настройку"), text: tr("Details, opening hours, tables, booking rules — step by step. Skip any time.", "Տվյալներ, ժամեր, սեղաններ, ամրագրման կանոններ՝ քայլ առ քայլ։ Կարող եք բաց թողնել։", "Данные, часы работы, столы, правила брони — по шагам. Можно пропустить.") },
    { icon: Link2, title: tr("Share your booking link", "Տարածեք ձեր հղումը", "Поделитесь ссылкой"), text: tr("Add your own link to Instagram, Facebook and Google — guests book directly with you.", "Ավելացրեք ձեր հղումը Instagram-ում, Facebook-ում և Google-ում․ հյուրերն ամրագրում են անմիջապես ձեզ մոտ։", "Добавьте ссылку в Instagram, Facebook и Google — гости бронируют прямо у вас.") },
  ];
  const features = [
    { image: bookingsImage.url, shape: "long8" as const, title: tr("Bookings diary", "Ամրագրումների օրագիր", "Журнал броней"), text: tr("Timeline and list views with drag-and-drop, turn times and merged tables.", "Ժամանակացույց և ցանկ՝ քաշել-թողնելով, սեղանի ժամանակով և միացվող սեղաններով։", "Таймлайн и список с перетаскиванием, временем посадки и объединением столов.") },
    { image: null, shape: "round6" as const, title: tr("Table list or floor map", "Սեղանների ցանկ կամ սրահի պլան", "Список столов или план зала"), text: tr("Your own zones; draw the room or create it with AI from a photo.", "Ձեր գոտիները․ նկարեք սրահը կամ ստեղծեք AI-ով լուսանկարից։", "Свои зоны; нарисуйте зал или создайте его с AI по фото.") },
    { image: guestImage.url, shape: "booth" as const, title: tr("Guest CRM", "Հյուրերի CRM", "CRM гостей"), text: tr("Visits, statuses and notes for every guest — online or phone bookings alike.", "Այցեր, կարգավիճակներ և նշումներ յուրաքանչյուր հյուրի համար՝ առցանց թե զանգով։", "Визиты, статусы и заметки по каждому гостю — онлайн или по телефону.") },
    { image: reviewsImage.url, shape: "round2" as const, title: tr("Reviews after the visit", "Կարծիքներ այցից հետո", "Отзывы после визита"), text: tr("Private ratings sent the way guests booked. Only your team sees them.", "Գնահատականներ՝ նույն եղանակով, ինչով ամրագրել են։ Տեսնում է միայն ձեր թիմը։", "Оценки приходят тем же способом, что и бронь. Видит только ваша команда.") },
  ];

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <Link to="/" aria-label="Tabla"><Wordmark /></Link>
          <div className="flex items-center gap-1.5">
            <LanguageSwitch />
            <Button asChild variant="outline" size="sm">
              <Link to="/">{tr("Sign in", "Մուտք", "Вход")}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-start gap-10 px-5 pb-16 pt-10 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
          <div className="min-w-0 lg:flex lg:flex-col lg:self-stretch lg:pt-6">
            <p className="eyebrow"><span className="brand normal-case tracking-normal">Tabla</span> {tr("for restaurants", "ռեստորանների համար", "для ресторанов")}</p>
            <h1 className="mt-3 text-4xl leading-[1.08] text-foreground sm:text-5xl">
              {tr("Every booking and every guest — in one calm place.", "Յուրաքանչյուր ամրագրում և հյուր՝ մեկ վայրում։", "Каждая бронь и каждый гость — в одном спокойном месте.")}
            </h1>
            <p className="mt-4 max-w-xl text-base text-muted-foreground">
              {tr("A booking system and guest CRM for your restaurant, in Armenian, English and Russian. Register with the basics — a short guide sets up the rest.", "Ամրագրման համակարգ և հյուրերի CRM ձեր ռեստորանի համար։ Գրանցվեք հիմնական տվյալներով, մնացածը կկարգավորի կարճ ուղեցույցը։", "Система бронирования и CRM гостей для вашего ресторана — на армянском, английском и русском. Зарегистрируйтесь с основными данными, остальное настроит короткий гид.")}
            </p>
            <ul className="mt-6 space-y-3">
              {points.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-sm text-foreground">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-mint text-primary"><Icon className="size-4" /></span>
                  <span className="min-w-0 pt-1.5">{text}</span>
                </li>
              ))}
            </ul>
            <RestaurantIllustration />
          </div>

          <div id="get-started" className="surface scroll-mt-24 p-6 sm:p-8">
            <p className="eyebrow mb-3">{tr("For businesses only", "Միայն բիզնեսների համար", "Только для бизнеса")}</p>
            <SignedInNotice />
                <h2 className="text-2xl">{tr("Register your restaurant", "Գրանցեք ձեր ռեստորանը", "Зарегистрируйте ресторан")}</h2>
                <p className="mb-5 mt-1 text-sm text-muted-foreground">{tr("Start with the basics. You'll land in Settings with a step-by-step guide.", "Սկսեք հիմնականից։ Դուք կհայտնվեք Կարգավորումներում՝ քայլ առ քայլ ուղեցույցով։", "Начните с основного. Затем откроются Настройки с пошаговым гидом.")}</p>
                <RegisterRestaurantForm onSignIn={() => navigate({ to: "/" })} />
          </div>
        </section>

        <section className="bg-cream/70 py-16">
          <div className="mx-auto max-w-6xl px-5">
            <p className="eyebrow">{tr("How it works", "Ինչպես է աշխատում", "Как это работает")}</p>
            <h2 className="mt-2 text-3xl">{tr("Open for bookings today", "Ընդունեք ամրագրումներ հենց այսօր", "Принимайте брони уже сегодня")}</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {steps.map(({ icon: Icon, title, text }, i) => (
                <li key={title} className="surface p-6">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
                    <Icon className="size-5 text-primary" />
                  </div>
                  <h3 className="mt-4 text-lg">{title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <p className="eyebrow">{tr("What you get", "Ինչ եք ստանում", "Что вы получаете")}</p>
          <h2 className="mt-2 text-3xl">{tr("Booking system and guest CRM in one", "Ամրագրման համակարգ և հյուրերի CRM՝ մեկում", "Бронирование и CRM гостей в одном")}</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <article key={f.title} className="surface overflow-hidden">
                <div className="floor-grid grid h-36 place-items-center">
                  {f.image ? <img src={f.image} alt="" width={1366} height={768} loading="lazy" className="size-full object-cover" /> : <TableIcon shape={f.shape} className="h-24" />}
                </div>
                <div className="p-5">
                  <h3 className="text-base">{f.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
                </div>
              </article>
            ))}
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="surface flex items-start gap-4 p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint text-primary"><Users className="size-5" /></span>
              <div className="min-w-0"><h3 className="text-base">{tr("Know your guests", "Ճանաչեք ձեր հյուրերին", "Узнайте своих гостей")}</h3><p className="mt-1 text-sm text-muted-foreground">{tr("Understand your guests better and make every visit more personal.", "Ավելի լավ ճանաչեք ձեր հյուրերին և յուրաքանչյուր այցին ցուցաբերեք անհատական մոտեցում։", "Лучше понимайте своих гостей и делайте каждый визит более персональным.")}</p></div>
            </div>
            <div className="surface flex items-start gap-4 p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint text-primary"><BellRing className="size-5" /></span>
              <div className="min-w-0"><h3 className="text-base">{tr("Bring guests back", "Խրախուսեք հյուրերի վերադարձը", "Возвращайте гостей")}</h3><p className="mt-1 text-sm text-muted-foreground">{tr("Stay connected with your guests and encourage them to return.", "Պահպանեք կապը հյուրերի հետ և խրախուսեք նրանց վերադարձը։", "Поддерживайте связь с гостями и поощряйте их возвращаться.")}</p></div>
            </div>
          </div>
        </section>

        <section className="bg-primary-deep text-primary-foreground">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-5 py-14 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-3xl text-primary-foreground">{tr("Ready to take your first booking?", "Պատրա՞ստ եք առաջին ամրագրմանը", "Готовы принять первую бронь?")}</h2>
            </div>
            <Button size="lg" className="shrink-0 border-transparent bg-mint text-primary hover:bg-mint/90" onClick={openRegister}>{tr("Register restaurant", "Գրանցել ռեստորանը", "Зарегистрировать ресторан")}</Button>
          </div>
        </section>
      </main>
    </div>
  );
}

/** Shown when this browser is already signed in, so the page never silently replaces the session. */
function SignedInNotice() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const { data: session } = useQuery({ ...sessionQuery(), staleTime: 0 });
  if (!session) return null;
  return (
    <div className="mb-5 rounded-2xl bg-mint/60 p-4 text-sm">
      <p>{tr(`You're signed in as ${session.name}.`, `Դուք մուտք եք գործել որպես ${session.name}։`, `Вы вошли как ${session.name}.`)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="solid" asChild><Link to={session.platformAdmin ? "/hq" : "/today"}>{tr("Open Tabla", "Բացել Tabla-ն", "Открыть Tabla")}</Link></Button>
        <Button size="sm" variant="outline" onClick={async () => { await repo().signOut(); qc.clear(); qc.setQueryData(["session"], null); }}>{tr("Sign out", "Դուրս գալ", "Выйти")}</Button>
      </div>
    </div>
  );
}
