import { useEffect, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, Check, ChevronDown, ChevronUp, Clock, LayoutGrid, Link2, ListChecks, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { floorQuery, restaurantQuery } from "@/lib/data/queries";
import { checkStep, completedSteps, nextStep, SETUP_STEPS, type SetupGuideState, type SetupStepId } from "@/lib/domain/setup-guide";
import { readSetupGuide, SETUP_GUIDE_EVENT, writeSetupGuide } from "@/lib/setup-guide-store";
import type { Session } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Target = { to: "/settings"; tab: string } | { to: "/floor-plan" };
const TARGET: Record<SetupStepId, Target> = {
  details: { to: "/settings", tab: "restaurant" },
  hours: { to: "/settings", tab: "hours" },
  tables: { to: "/floor-plan" },
  booking: { to: "/settings", tab: "booking" },
  link: { to: "/settings", tab: "link" },
};

/** Lumea-style getting-started guide for a newly registered restaurant; it can be skipped at any time. */
export function SetupGuide({ session }: { session: Session }) {
  const { tr, pick } = useI18n();
  const navigate = useNavigate();
  const location = useRouterState({ select: (s) => s.location });
  const [state, setState] = useState<SetupGuideState | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const active = state !== null && state.status !== "done";
  const { data: restaurant } = useQuery({ ...restaurantQuery(), enabled: active });
  const { data: floor } = useQuery({ ...floorQuery(), enabled: active });

  useEffect(() => {
    const sync = () => setState(readSetupGuide(session.userId));
    sync();
    window.addEventListener(SETUP_GUIDE_EVENT, sync);
    return () => window.removeEventListener(SETUP_GUIDE_EVENT, sync);
  }, [session.userId]);

  if (!state || state.status === "done") return null;

  const save = (next: SetupGuideState) => { setState(next); writeSetupGuide(session.userId, next); };
  const done = completedSteps(state, { restaurant: restaurant ?? null, tableCount: floor?.tables.length ?? 0 });
  const upcoming = nextStep(done);
  const search = location.search as Record<string, unknown>;
  const here = SETUP_STEPS.find((id) => {
    const t = TARGET[id];
    return t.to === "/floor-plan" ? location.pathname === "/floor-plan" : location.pathname === "/settings" && (search["tab"] ?? "restaurant") === t.tab;
  });
  const current = here ?? upcoming;

  const go = (id: SetupStepId) => {
    const t = TARGET[id];
    if (t.to === "/floor-plan") navigate({ to: "/floor-plan" });
    else navigate({ to: "/settings", search: { tab: t.tab } });
  };
  const skip = () => {
    save({ ...state, status: "done" });
    toast(tr("Setup guide closed. Reopen it any time from Settings.", "Ուղեցույցը փակված է։ Կարող եք կրկին բացել Կարգավորումներից։", "Гид закрыт. Его можно открыть снова в Настройках."));
  };
  const finishStep = (id: SetupStepId) => {
    const next = checkStep(state, id);
    save(next);
    const after = nextStep(completedSteps(next, { restaurant: restaurant ?? null, tableCount: floor?.tables.length ?? 0 }));
    if (after) go(after);
  };

  const STEP: Record<SetupStepId, { icon: typeof Building2; title: string; hint: string }> = {
    details: { icon: Building2, title: tr("Restaurant details", "Ռեստորանի տվյալներ", "Данные ресторана"), hint: tr("Address, phone, logo and photos", "Հասցե, հեռախոս, լոգո և լուսանկարներ", "Адрес, телефон, логотип и фото") },
    hours: { icon: Clock, title: tr("Opening hours", "Աշխատանքային ժամեր", "Часы работы"), hint: tr("When you open, last seating and closed days", "Բացման ժամ, վերջին նստեցում և փակ օրեր", "Открытие, последняя посадка и выходные") },
    tables: { icon: LayoutGrid, title: tr("Zones and tables", "Գոտիներ և սեղաններ", "Зоны и столы"), hint: tr("Table list or floor map — AI can read a room photo", "Սեղանների ցանկ կամ սրահի պլան՝ AI-ը կարող է կարդալ լուսանկարը", "Список столов или план зала — AI прочитает фото") },
    booking: { icon: ListChecks, title: tr("Booking rules and reminders", "Ամրագրման կանոններ և հիշեցումներ", "Правила брони и напоминания"), hint: tr("Party size, notice, turn times; reminder time in Messages", "Հյուրերի թիվ, նախազգուշացում, սեղանի ժամանակ", "Размер компании, срок, время посадки") },
    link: { icon: Link2, title: tr("Share your booking link", "Տարածեք ամրագրման հղումը", "Поделитесь ссылкой"), hint: tr("Choose your link name and add it to social media", "Ընտրեք հղման անունը և ավելացրեք սոցցանցերում", "Выберите имя ссылки и добавьте в соцсети") },
  };
  const count = SETUP_STEPS.filter((s) => done.has(s)).length;

  if (state.status === "welcome")
    return (
      <Dialog open onOpenChange={(o) => { if (!o) skip(); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <p className="eyebrow">{tr("Getting started", "Սկսենք", "Начало работы")}</p>
            <DialogTitle className="text-2xl">
              {tr(`Welcome to Tabla, ${restaurant ? pick(restaurant.name) : session.name}!`, `Բարի գալուստ Tabla, ${restaurant ? pick(restaurant.name) : session.name}։`, `Добро пожаловать в Tabla, ${restaurant ? pick(restaurant.name) : session.name}!`)}
            </DialogTitle>
            <DialogDescription>
              {tr("Five short steps get your restaurant ready for bookings. Go at your own pace, or skip and come back from Settings.", "Հինգ կարճ քայլ, և ձեր ռեստորանը պատրաստ է ամրագրումների։ Կարող եք բաց թողնել և վերադառնալ Կարգավորումներից։", "Пять коротких шагов — и ресторан готов к броням. Можно пропустить и вернуться из Настроек.")}
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-2">
            {SETUP_STEPS.map((id, i) => {
              const Icon = STEP[id].icon;
              return (
                <li key={id} className="flex items-center gap-3 rounded-2xl bg-muted/60 px-3 py-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-card text-xs font-bold text-primary">{i + 1}</span>
                  <Icon className="size-4 shrink-0 text-primary" />
                  <span className="min-w-0 text-sm font-semibold">{STEP[id].title}</span>
                </li>
              );
            })}
          </ol>
          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="ghost" onClick={skip}>{tr("Skip for now", "Բաց թողնել", "Пропустить")}</Button>
            <Button variant="solid" onClick={() => { save({ ...state, status: "open" }); go(upcoming ?? "details"); }}>
              {tr("Start setup", "Սկսել կարգավորումը", "Начать настройку")}<ArrowRight />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );

  return (
    <aside aria-label={tr("Setup guide", "Կարգավորման ուղեցույց", "Гид по настройке")} className="fixed inset-x-3 bottom-3 z-40 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[23rem]">
      <div className="surface border border-border bg-card p-4 shadow-lift">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="eyebrow">{tr("Getting started", "Սկսենք", "Начало работы")}</p>
            <h2 className="text-lg leading-tight">{tr("Set up your restaurant", "Կարգավորեք ռեստորանը", "Настройте ресторан")}</h2>
            <p className="text-xs text-muted-foreground">{tr(`${count} of ${SETUP_STEPS.length} done`, `${count}/${SETUP_STEPS.length} արված է`, `Готово ${count} из ${SETUP_STEPS.length}`)}</p>
          </div>
          <div className="flex shrink-0 items-center">
            <Button variant="ghost" size="icon-sm" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? tr("Show steps", "Ցույց տալ քայլերը", "Показать шаги") : tr("Hide steps", "Թաքցնել քայլերը", "Скрыть шаги")}>
              {collapsed ? <ChevronUp /> : <ChevronDown />}
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={skip} aria-label={tr("Skip guide", "Բաց թողնել ուղեցույցը", "Пропустить гид")}><X /></Button>
          </div>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(count / SETUP_STEPS.length) * 100}%` }} />
        </div>
        {!collapsed && (
          <>
            <ol className="mt-3 space-y-1.5">
              {SETUP_STEPS.map((id, i) => {
                const step = STEP[id];
                const isDone = done.has(id);
                const isCurrent = current === id;
                return (
                  <li key={id}>
                    <button type="button" onClick={() => go(id)} aria-current={isCurrent ? "step" : undefined}
                      className={cn("flex w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left transition", isCurrent ? "border-primary bg-mint/50" : "border-transparent bg-muted/50 hover:bg-muted")}>
                      <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold", isDone ? "bg-primary text-primary-foreground" : "bg-card text-primary")}>
                        {isDone ? <Check className="size-4" /> : i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{step.title}</span>
                        {isCurrent && <span className="block text-xs text-muted-foreground">{step.hint}</span>}
                      </span>
                      {isCurrent && !isDone && <ArrowRight className="size-4 shrink-0 text-primary" />}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="mt-3 flex items-center justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={skip}>{tr("Skip guide", "Բաց թողնել", "Пропустить гид")}</Button>
              {upcoming === null ? (
                <Button variant="solid" size="sm" onClick={() => save({ ...state, status: "done" })}>{tr("All set — finish", "Պատրաստ է՝ ավարտել", "Готово — завершить")}</Button>
              ) : current && !done.has(current) ? (
                <Button variant="solid" size="sm" onClick={() => finishStep(current)}>{tr("Done, next step", "Արված է, հաջորդը", "Готово, дальше")}<ArrowRight /></Button>
              ) : (
                <Button variant="solid" size="sm" onClick={() => go(upcoming)}>{tr("Next step", "Հաջորդ քայլ", "Следующий шаг")}<ArrowRight /></Button>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
