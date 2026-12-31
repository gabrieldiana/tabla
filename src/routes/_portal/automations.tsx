import { RetentionCampaigns } from "@/components/automations/RetentionCampaigns";
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { GuestNotifications } from "@/components/app/GuestNotifications";
import { repo } from "@/lib/data";
import {
  guestNotificationsQuery,
  guestsQuery,
  restaurantQuery,
  settingsQuery,
} from "@/lib/data/queries";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_portal/automations")({
  head: () => ({
    meta: [
      { title: "Automations — Tabla" },
      {
        name: "description",
        content: "Birthday greetings, we-miss-you messages and review requests sent automatically.",
      },
      { property: "og:title", content: "Automations — Tabla" },
      { property: "og:description", content: "Automatic guest messages." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(settingsQuery()),
      context.queryClient.ensureQueryData(guestsQuery()),
      context.queryClient.ensureQueryData(guestNotificationsQuery()),
      context.queryClient.ensureQueryData(restaurantQuery()),
    ]),
  errorComponent: () => <AutomationError />,
  notFoundComponent: () => <AutomationError />,
  component: Automations,
});

function AutomationError() {
  const { tr } = useI18n();
  return (
    <p>
      {tr(
        "Automations could not load. Please refresh.",
        "Ավտոմատացումները չբեռնվեցին։ Թարմացրեք։",
        "Не удалось загрузить автоматизации. Обновите страницу.",
      )}
    </p>
  );
}

function Automations() {
  const { tr } = useI18n();
  const [adding, setAdding] = useState(false);

  return (
    <div>
      <PageHeader
        eyebrow="CRM"
        title={tr("Automations", "Ավտոմատացումներ", "Автоматизации")}
        description={tr(
          "Messages that keep guests coming back. Only guests who agreed to receive offers get birthday and we-miss-you messages.",
          "Հաղորդագրություններ, որոնք հյուրերին հետ են բերում։ Ծննդյան և «կարոտել ենք» հաղորդագրությունները ստանում են միայն համաձայնություն տված հյուրերը։",
          "Сообщения, которые возвращают гостей. Поздравления и «мы скучаем» получают только гости, согласившиеся на рассылку.",
        )}
        actions={
          <Button variant="solid" onClick={() => setAdding(true)}>
            <Plus />
            {tr("Add notification", "Ավելացնել ծանուցում", "Добавить уведомление")}
          </Button>
        }
      />
      {repo().mode === "demo" && (
        <p className="mb-4 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning-foreground">
          {tr(
            "Sending is off until your WhatsApp, SMS and email providers are connected. The lists below show who would receive a message today.",
            "Ուղարկումն անջատված է, մինչև միացվեն WhatsApp, SMS և էլ. փոստի մատակարարները։ Ստորև ցույց է տրված, թե ով այսօր կստանար հաղորդագրություն։",
            "Отправка выключена, пока не подключены WhatsApp, SMS и почта. Ниже — кто получил бы сообщение сегодня.",
          )}
        </p>
      )}
      <RetentionCampaigns />
      <h2 className="mb-4 text-2xl">
        {tr(
          "Custom guest notifications",
          "Հյուրերի անհատական ծանուցումներ",
          "Свои уведомления гостям",
        )}
      </h2>
      <GuestNotifications adding={adding} onAddingChange={setAdding} />
    </div>
  );
}
