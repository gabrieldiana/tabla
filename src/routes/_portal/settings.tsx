import {GroupSettings} from "@/components/groups/GroupSettings";
import {PreorderMenu} from "@/components/settings/PreorderMenu";
import { ReviewSettings } from "@/components/reviews/ReviewSettings";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { reopenSetupGuide } from "@/lib/setup-guide-store";
import { PageHeader } from "@/components/app/PageHeader";
import { RestaurantSettings } from "@/components/settings/RestaurantSettings";
import { HoursSettings } from "@/components/settings/HoursSettings";
import { BookingRulesSettings } from "@/components/settings/BookingRulesSettings";
import { MessageSettings } from "@/components/settings/MessageSettings";
import { TeamSettings } from "@/components/settings/TeamSettings";
import { LinkSettings } from "@/components/settings/LinkSettings";
import { GuestStatusSettings } from "@/components/settings/GuestStatusSettings";
import { restaurantQuery, settingsQuery } from "@/lib/data/queries";
import { useI18n, type Tri } from "@/lib/i18n";

const TABS = ["restaurant", "hours", "booking", "statuses", "messages", "team", "link", "reviews", "menu", "group"] as const;
type Tab = (typeof TABS)[number];
const LABEL: Record<Tab, Tri> = {
  menu:["Pre-order menu","Նախնական պատվերի մենյու","Меню предзаказа"],group:["Branches & groups","Մասնաճյուղեր և խմբեր","Филиалы и группы"],
  reviews: ["Reviews & alerts", "Կարծիքներ և ծանուցումներ", "Отзывы и уведомления"],
  restaurant: ["Restaurant & uploads", "Ռեստորան և ֆայլեր", "Ресторан и файлы"],
  hours: ["Opening hours", "Աշխատանքային ժամեր", "Часы работы"],
  booking: ["Booking rules", "Ամրագրման կանոններ", "Правила брони"],
  statuses: ["Guest labels", "Հյուրերի պիտակներ", "Метки гостей"],
  messages: ["Messages & reminders", "Հաղորդագրություններ և հիշեցումներ", "Сообщения и напоминания"],
  team: ["Team", "Թիմ", "Команда"],
  link: ["Booking link", "Ամրագրման հղում", "Ссылка для брони"],
};

export const Route = createFileRoute("/_portal/settings")({
  validateSearch: z.object({ tab: z.string().optional(), labelScope: z.string().optional(), groupGuestSearch: z.string().optional(), groupGuestPage: z.number().optional() }),
  head: () => ({
    meta: [
      { title: "Settings — Tabla" },
      { name: "description", content: "Restaurant profile, uploads, hours, booking rules, reminders and team." },
      { property: "og:title", content: "Settings — Tabla" },
      { property: "og:description", content: "Restaurant settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(settingsQuery()), context.queryClient.ensureQueryData(restaurantQuery())]),
  component: Settings,
});

function Settings() {
  const { tr, tl } = useI18n();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const { session } = Route.useRouteContext();
  const tab: Tab = TABS.find((t) => t === s.tab) ?? "restaurant";
  return (
    <div>
      <PageHeader eyebrow={tr("Setup", "Կարգավորում", "Настройка")} title={tr("Settings", "Կարգավորումներ", "Настройки")}
        actions={<Button variant="outline" size="sm" onClick={() => reopenSetupGuide(session.userId)}><ListChecks />{tr("Setup guide", "Կարգավորման ուղեցույց", "Гид по настройке")}</Button>} />
      <Tabs value={tab} onValueChange={(v) => navigate({ to: ".", search: { tab: v } })} className="mb-5">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1.5 rounded-2xl p-2 sm:grid-cols-3 xl:grid-cols-4">
          {TABS.map((t) => <TabsTrigger key={t} value={t} className="min-h-11 min-w-0 whitespace-normal px-3 py-2 text-center leading-snug">{tl(LABEL[t])}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      {tab==="menu"&&<PreorderMenu/>}{tab==="group"&&<GroupSettings/>}
      {tab === "reviews" && <ReviewSettings />}
      {tab === "restaurant" && <RestaurantSettings />}
      {tab === "hours" && <HoursSettings />}
      {tab === "booking" && <BookingRulesSettings />}
      {tab === "statuses" && <GuestStatusSettings />}
      {tab === "messages" && <MessageSettings />}
      {tab === "team" && <TeamSettings />}
      {tab === "link" && <LinkSettings />}
    </div>
  );
}
