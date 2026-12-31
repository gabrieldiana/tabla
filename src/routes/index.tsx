import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarCheck2, LayoutGrid, Users } from "lucide-react";
import { Wordmark } from "@/components/app/Brand";
import { LanguageSwitch } from "@/components/app/LanguageSwitch";
import { StaffSignInForm } from "@/components/app/StaffSignInForm";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tabla — sign in for restaurant teams" },
      { name: "description", content: "Bookings, live floor plan and guest CRM for restaurants. Sign in to your restaurant." },
      { property: "og:title", content: "Tabla — sign in for restaurant teams" },
      { property: "og:description", content: "Bookings, live floor plan and guest CRM for restaurants." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SignIn,
});

function SignIn() {
  const { tr } = useI18n();
  const points = [
    { icon: CalendarCheck2, text: tr("All guests in one diary", "Բոլոր հյուրերը՝ մեկ օրագրում", "Все гости — в одном журнале") },
    { icon: LayoutGrid, text: tr("Live floor plan", "Սրահի կենդանի պլան", "Живой план зала") },
    { icon: Users, text: tr("Guest profiles you own — visits, tags, notes", "Ձեր հյուրերի էջերը՝ այցեր, պիտակներ, նշումներ", "Ваши профили гостей — визиты, теги, заметки") },
  ];

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-primary-deep lg:block">
        <div className="absolute inset-x-0 top-[12%] flex justify-center" data-testid="cutlery-animation">
          <svg viewBox="0 0 320 320" className="w-[65%] max-w-sm text-mint" aria-hidden="true">
            <circle cx="160" cy="160" r="148" fill="none" stroke="currentColor" strokeOpacity="0.12" />
            <circle cx="160" cy="160" r="114" fill="none" stroke="currentColor" strokeOpacity="0.12" />
            <g className="signin-fork" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round">
              <path d="M110 84v44c0 18 28 18 28 0V84M124 84v42M124 146v94" />
            </g>
            <g className="signin-knife" fill="currentColor">
              <path d="M192 78c-18 16-24 41-24 68 0 12 8 18 20 18v76a6 6 0 0 0 12 0V82c0-5-4-7-8-4Z" />
            </g>
          </svg>
        </div>
        <div className="absolute inset-x-0 bottom-0 p-10 text-primary-foreground">
          <p className="max-w-xl font-display text-3xl leading-snug xl:text-4xl">
            {tr("Every booking, every guest — in one place.", "Յուրաքանչյուր ամրագրում, յուրաքանչյուր հյուր՝ մեկ վայրում։", "Каждое бронирование и каждый гость — в одном месте.")}
          </p>
          <ul className="mt-6 space-y-2.5">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-primary-foreground/90"><Icon className="size-4 shrink-0 text-mint" />{text}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex flex-col">
        <div className="flex items-center justify-between p-5">
          <div className="flex items-center gap-2.5">
            <Wordmark />
            <span className="text-sm font-medium text-muted-foreground">business</span>
          </div>
          <LanguageSwitch />
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-16">
          <div className="w-full max-w-sm">
            <p className="eyebrow">{tr("For restaurant teams", "Ռեստորանի թիմերի համար", "Для команд ресторанов")}</p>
            <h1 className="mt-2 text-4xl text-foreground">{tr("Sign in", "Մուտք", "Вход")}</h1>
            <p className="mt-2 mb-6 text-sm text-muted-foreground">
              {tr("Guests book through your restaurant's own link.", "Հյուրերն ամրագրում են ձեր ռեստորանի հղումով։", "Гости бронируют по ссылке вашего ресторана.")}
            </p>
            <StaffSignInForm autoRedirect />
            <div className="mt-6 border-t border-border pt-5 text-center">
              <p className="mb-3 whitespace-nowrap text-[clamp(0.625rem,2.6vw,0.75rem)] text-muted-foreground">
                {tr("New to Tabla? Sign up is for businesses only.", "Նո՞ր եք Tabla-ում։ Գրանցումը միայն բիզնեսների համար է։", "Впервые в Tabla? Регистрация только для бизнеса.")}
              </p>
              <Button asChild variant="outline" className="w-full">
                <Link to="/business">{tr("Sign up", "Գրանցվել", "Зарегистрироваться")}</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
