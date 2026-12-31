import { useEffect, useState } from "react";
import { createFileRoute, useBlocker } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { AiSeatingDialog, type AiSeatingResult } from "@/components/seating/AiSeatingDialog";
import { FloorMapEditor } from "@/components/seating/FloorMapEditor";
import { CombinationsPanel } from "@/components/seating/CombinationsPanel";
import { SeatingLevelPicker, type SeatingSetupView } from "@/components/seating/SeatingLevelPicker";
import { TableListEditor } from "@/components/seating/TableListEditor";
import { UnsavedSeatingDialog } from "@/components/seating/UnsavedSeatingDialog";
import { useFloorDraft } from "@/components/seating/useFloorDraft";
import { seatingSectionChanged, type SeatingSaveControl } from "@/components/seating/section-save";
import { repo } from "@/lib/data";
import { floorQuery, settingsQuery, sessionQuery, useWrite } from "@/lib/data/queries";
import { seatingOf } from "@/lib/domain/seating";
import type { Floor, SeatingSettings } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_portal/floor-plan")({
  validateSearch: (search: Record<string, unknown>): { view?: string } => typeof search["view"] === "string" ? { view: search["view"] } : {},
  head: () => ({
    meta: [
      { title: "Seating setup — Tabla" },
      { name: "description", content: "Choose a table list or an interactive floor map; draw rooms or let AI read a room photo." },
      { property: "og:title", content: "Seating setup — Tabla" },
      { property: "og:description", content: "Seating setup: table list or interactive floor map." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(floorQuery()), context.queryClient.ensureQueryData(settingsQuery())]),
  component: SeatingSetupPage,
});

function SeatingSetupPage() {
  const { tr } = useI18n();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [startCombining, setStartCombining] = useState(false);
  const { data: saved } = useSuspenseQuery(floorQuery());
  const { data: session } = useSuspenseQuery(sessionQuery());
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const draft = useFloorDraft(saved);
  const savedSeating = seatingOf(settings.booking);
  const [seating, setSeating] = useState<SeatingSettings>({ ...savedSeating, mode: savedSeating.mode === "covers" ? "tables" : savedSeating.mode });
  const [seatingDirty, setSeatingDirty] = useState(savedSeating.mode === "covers");
  const [zoneId, setZoneId] = useState(saved.zones[0]?.id ?? "");
  const [aiOpen, setAiOpen] = useState(false);
  const dirty = draft.dirty || seatingDirty;
  const view: SeatingSetupView = search.view === "combinations" || search.view === "tables" || search.view === "floor" ? search.view : seating.mode === "floor" ? "floor" : "tables";
  const selectView = (next: SeatingSetupView) => {
    setStartCombining(false);
    if (next !== "combinations") {
      setSeating((s) => ({ ...s, mode: next }));
      setSeatingDirty(next !== savedSeating.mode);
    }
    void navigate({ to: ".", search: { view: next }, resetScroll: false });
  };

  useEffect(() => {
    if (!seatingDirty) {
      const next = seatingOf(settings.booking);
      setSeating({ ...next, mode: next.mode === "covers" ? "tables" : next.mode });
      if (next.mode === "covers") setSeatingDirty(true);
    }
  }, [settings, seatingDirty]);

  const save = useWrite(async ({ floor, seat }: { floor: Floor; seat: SeatingSettings | null }) => {
    await repo().saveFloor(floor);
    if (seat) await repo().updateSettings({ booking: { ...settings.booking, seating: seat } });
  }, tr("Seating saved", "Նստատեղերը պահպանված են", "Рассадка сохранена"));
  const blocker = useBlocker({ shouldBlockFn: ({ current, next }) => dirty && current.pathname !== next.pathname, withResolver: true, enableBeforeUnload: () => dirty });

  const zone = draft.floor.zones.find((z) => z.id === zoneId) ?? draft.floor.zones[0];
  const saveControl: SeatingSaveControl = (scope) => {
    const sectionDirty = seatingSectionChanged(saved, draft.floor, scope);
    return (
    <div className="mt-4 flex justify-end">
      <Button variant="solid" disabled={!sectionDirty || save.isPending} onClick={() => save.mutate({ floor: draft.floor, seat: seatingDirty ? seating : null }, { onSuccess: () => { draft.markSaved(); setSeatingDirty(false); } })}>
        <Save />{sectionDirty ? tr("Save changes", "Պահպանել փոփոխությունները", "Сохранить изменения") : tr("Saved", "Պահպանված է", "Сохранено")}
      </Button>
    </div>
    );
  };
  const applyAi = (r: AiSeatingResult) => {
    if (!zone) return;
    draft.change((fl) => ({
      ...fl,
      zones: r.backgroundUrl ? fl.zones.map((z) => (z.id === zone.id ? { ...z, backgroundUrl: r.backgroundUrl } : z)) : fl.zones,
      tables: [...(r.replace ? fl.tables.filter((t) => t.zoneId !== zone.id) : fl.tables), ...r.tables],
      elements: [...(r.replace ? fl.elements.filter((e) => e.zoneId !== zone.id) : fl.elements), ...r.elements],
      combinations: r.replace ? fl.combinations.filter((c) => c.tableIds.every((id) => fl.tables.find((t) => t.id === id)?.zoneId !== zone.id)) : fl.combinations,
    }));
  };

  return (
    <div>
      <PageHeader
        eyebrow={tr("Setup", "Կարգավորում", "Настройка")}
        title={tr("Seating setup", "Նստատեղերի կարգավորում", "Настройка рассадки")}
        description={tr("Choose a table list or a floor map. You can switch any time — your tables are kept.", "Ընտրեք սեղանների ցուցակ կամ սրահի քարտեզ։ Կարող եք փոխել ցանկացած պահի․ սեղանները պահպանվում են։", "Выберите список столов или карту зала. Можно переключиться в любой момент — столы сохраняются.")}
      />

      <div className="mb-6">
        <SeatingLevelPicker value={view} onChange={selectView} />
      </div>

      {view === "tables" && <TableListEditor floor={draft.floor} change={draft.change} restaurantId={session?.restaurantId ?? ""} saveControl={saveControl} />}
      {view === "floor" && (
        <FloorMapEditor
          startCombining={startCombining}
          restaurantId={session?.restaurantId ?? ""}
          floor={draft.floor}
          change={draft.change}
          checkpoint={draft.checkpoint}
          undo={draft.undo}
          redo={draft.redo}
          canUndo={draft.canUndo}
          canRedo={draft.canRedo}
          zoneId={zone?.id ?? ""}
          onZoneChange={setZoneId}
          saveControl={saveControl}
        />
      )}

      {view === "combinations" && <CombinationsPanel floor={draft.floor} change={draft.change} saveControl={saveControl({ kind: "combinations" })} onStartMerge={() => {
        selectView("floor");
        setStartCombining(true);
      }} />}

      {zone && <AiSeatingDialog open={aiOpen} onOpenChange={setAiOpen} zone={zone} onZoneChange={setZoneId} floor={draft.floor} onApply={applyAi} />}
      {blocker.status === "blocked" && <UnsavedSeatingDialog
        onStay={blocker.reset}
        onLeave={blocker.proceed}
        onSave={async () => {
          await save.mutateAsync({ floor: draft.floor, seat: seatingDirty ? seating : null });
          draft.markSaved();
          setSeatingDirty(false);
        }}
      />}
    </div>
  );
}
