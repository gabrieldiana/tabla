import { incidentTypeLabel } from "@/lib/domain/incidents";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { DateRangeField } from "@/components/app/DateRangeField";
import { Button } from "@/components/ui/button";
import { IncidentDialog } from "@/components/incidents/IncidentDialog";
import { IncidentList } from "@/components/incidents/IncidentList";
import { incidentsQuery, guestsQuery } from "@/lib/data/queries";
import { reviewDateRange, inReviewDateRange } from "@/lib/domain/reviews";
import { dateKey, addDays } from "@/lib/domain/time";
import { useI18n } from "@/lib/i18n";
export const Route = createFileRoute("/_portal/incidents")({
  validateSearch: z.object({
    status: z.string().optional(),
    type: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  }),
  head: () => ({
    meta: [
      { title: "Incidents — Tabla" },
      { name: "description", content: "Private guest incident history and service recovery." },
      { property: "og:title", content: "Incidents — Tabla" },
      { property: "og:description", content: "Track and resolve guest incidents." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(incidentsQuery()),
      context.queryClient.ensureQueryData(guestsQuery()),
    ]),
  errorComponent: () => <IncidentError />,
  notFoundComponent: () => <IncidentError />,
  component: Incidents,
});
function IncidentError() {
  const { tr } = useI18n();
  return (
    <p>
      {tr(
        "This page could not load. Please refresh.",
        "Էջը չբեռնվեց։ Թարմացրեք։",
        "Не удалось загрузить страницу. Обновите её.",
      )}
    </p>
  );
}
function Incidents() {
  const { tr, lang } = useI18n(),
    s = Route.useSearch(),
    navigate = Route.useNavigate(),
    [adding, setAdding] = useState(false);
  const { data: all } = useSuspenseQuery(incidentsQuery()),
    { data: guests } = useSuspenseQuery(guestsQuery());
  const range = reviewDateRange(s.from, s.to),
    today = dateKey(new Date()),
    dated = all.filter((i) => inReviewDateRange(i.createdAt, range)),
    items = dated.filter(
      (i) =>
        (!s.status || s.status === "all" || i.status === s.status) &&
        (!s.type || i.type === s.type),
    );
  return (
    <div>
      <PageHeader
        eyebrow="CRM"
        title={tr("Incidents", "Միջադեպեր", "Инциденты")}
        description={tr(
          "Guest complaints, food and allergy incidents — follow up and keep the team informed.",
          "Հյուրերի բողոքներ, սննդի և ալերգիայի միջադեպեր՝ հետևեք և տեղեկացրեք թիմին։",
          "Жалобы, проблемы с едой и аллергиями — решайте и информируйте команду.",
        )}
        actions={
          <Button variant="solid" onClick={() => setAdding(true)}>
            <Plus />
            {tr("Log incident", "Գրանցել միջադեպ", "Записать инцидент")}
          </Button>
        }
      />
      <div className="mb-4 grid grid-cols-3 gap-3">
        {(["all", "open", "resolved"] as const).map((status) => (
          <Link
            key={status}
            to="/incidents"
            search={(prev) => ({ ...prev, status })}
            className="surface p-4"
          >
            <p className="text-sm">
              {status === "all"
                ? tr("All incidents", "Բոլոր միջադեպերը", "Все инциденты")
                : status === "open"
                  ? tr("Open", "Բաց", "Открытые")
                  : tr("Resolved", "Լուծված", "Решённые")}
            </p>
            <p className="font-display text-3xl">
              {dated.filter((i) => status === "all" || i.status === status).length}
            </p>
          </Link>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <DateRangeField
          from={range?.from ?? addDays(today, -30)}
          to={range?.to ?? today}
          active={!!range}
          allowSingle
          onApply={(from, to) => navigate({ to: ".", search: (prev) => ({ ...prev, from, to }) })}
        />
        {range && (
          <Button
            variant="ghost"
            onClick={() =>
              navigate({ to: ".", search: (prev) => ({ ...prev, from: undefined, to: undefined }) })
            }
          >
            {tr("All dates", "Բոլոր ամսաթվերը", "Все даты")}
          </Button>
        )}
        {[...new Set(dated.map((i) => i.type))].map((type) => (
          <Link
            key={type}
            to="/incidents"
            search={(prev) => ({ ...prev, type: prev.type === type ? undefined : type })}
            className={
              s.type === type
                ? "rounded-full bg-primary px-3 py-2 text-xs text-primary-foreground"
                : "rounded-full border px-3 py-2 text-xs"
            }
          >
            {incidentTypeLabel(type, lang)} · {dated.filter((i) => i.type === type).length}
          </Link>
        ))}
      </div>
      <IncidentList items={items} guests={guests} />
      {adding && <IncidentDialog open={adding} onOpenChange={setAdding} />}
    </div>
  );
}
