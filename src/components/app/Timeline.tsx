import {RiskBadge} from "@/components/analytics/RiskBadge";
import { useEffect, useMemo, useRef, useState } from "react";
import { UserRound } from "lucide-react";
import type { DiningTable, Floor, GuestTag, GuestWithStats, Reservation, Shift } from "@/lib/domain/types";
import { atMinutes, hmToMinutes, minutesOfDay, minutesToHm } from "@/lib/domain/time";
import { guestName } from "@/lib/domain/guests";
import { useI18n } from "@/lib/i18n";
import { GuestBookingName, CompactGuestBookingStatus } from "./GuestBookingIdentity";
import { cn } from "@/lib/utils";
import { GuestLeftButton } from "./GuestLeftButton";
import { timelineMinute, timelineRange } from "@/lib/domain/timeline-range";
import { ANONYMOUS_GUEST_LABEL } from "@/lib/labels";

const ROW = 62;
const ZONE_ROW = 30;
const PX = 2; // pixels per minute
const LABEL_W = 92;

type RowItem = { kind: "zone"; id: string; name: string; top: number } | { kind: "table"; table: DiningTable; top: number };

const BLOCK_STYLE: Record<Reservation["status"], string> = {
  confirmed: "bg-mint border-primary/30 text-accent-foreground",
  seated: "bg-status-seated border-status-seated-foreground/20 text-status-seated-foreground",
  completed: "bg-muted border-border text-muted-foreground",
  no_show: "bg-destructive-soft border-destructive/30 text-destructive",
  cancelled: "hidden",
};

/**
 * Gantt view of one day: rows are tables, blocks are bookings. Drag a block to another time
 * or table (snaps to 15 minutes); tap an empty spot to book that table at that time.
 */
export function Timeline({ day, floor, shifts, reservations, guests, tags = [], position, onOpen, onCreate, onMove }: {
  day: string;
  floor: Floor;
  shifts: Shift[];
  reservations: Reservation[];
  guests: GuestWithStats[];
  tags?: GuestTag[];
  position?: { mode: "now" | "day"; revision: number };
  onOpen: (r: Reservation) => void;
  onCreate: (tableId: string, time: string) => void;
  onMove: (r: Reservation, startIso: string, tableIds: string[]) => void;
}) {
  const { pick, tr, tl } = useI18n();
  const weekday = atMinutes(day, 0).getDay();
  const todays = shifts.filter((s) => s.weekdays.includes(weekday));
  const { from, to } = timelineRange(day, todays, reservations);
  const width = (to - from) * PX;
  const byGuest = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests]);

  const rows = useMemo(() => {
    const out: RowItem[] = [];
    let top = 0;
    for (const z of floor.zones) {
      out.push({ kind: "zone", id: z.id, name: pick(z.name), top });
      top += ZONE_ROW;
      for (const t of floor.tables.filter((x) => x.zoneId === z.id).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))) {
        out.push({ kind: "table", table: t, top });
        top += ROW;
      }
    }
    return { items: out, height: top };
  }, [floor, pick]);
  const tableRows = rows.items.filter((r): r is Extract<RowItem, { kind: "table" }> => r.kind === "table");
  const topOf = (tableId: string) => tableRows.find((r) => r.table.id === tableId)?.top ?? -1000;

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const isToday = atMinutes(day, 0).toDateString() === now.toDateString();
  const nowX = (minutesOfDay(now) - from) * PX;

  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = scroller.current;
    if (!viewport) return;
    // Measure after layout and browser scroll restoration, including on reload.
    const frame = requestAnimationFrame(() => {
      // Open each date around the current clock time, clamped to its opening hours.
      const timeX = (Math.min(to, Math.max(from, minutesOfDay(new Date()))) - from) * PX;
      const visibleTimeWidth = Math.max(0, viewport.clientWidth - LABEL_W);
      viewport.scrollTo({ left: position?.mode === "day" ? 0 : Math.max(0, timeX - visibleTimeWidth / 2) });
    });
    // Only reposition on opening/date or schedule changes, never on clock ticks.
    // Staff can freely scroll away without being pulled back to the current time.
    return () => cancelAnimationFrame(frame);
  }, [day, from, to, position]);

  // ---- drag & drop ----
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const dragRef = useRef<{ r: Reservation; x: number; y: number; moved: boolean; rowTop: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent, r: Reservation, rowTop: number) => {
    if (r.status !== "confirmed" && r.status !== "seated") {
      return;
    }
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { r, x: e.clientX, y: e.clientY, moved: false, rowTop };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    setDrag({ id: d.r.id, dx, dy });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d) return;
    if (!d.moved) return onOpen(d.r);
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const deltaMin = Math.round(dx / PX / 15) * 15;
    const start = new Date(Date.parse(d.r.start) + deltaMin * 60_000);
    const targetY = d.rowTop + ROW / 2 + dy;
    const target = tableRows.reduce((best, row) => (Math.abs(row.top + ROW / 2 - targetY) < Math.abs(best.top + ROW / 2 - targetY) ? row : best), tableRows[0] ?? { top: 0, table: null as unknown as DiningTable, kind: "table" as const });
    const originTable = tableRows.find((row) => row.top === d.rowTop)?.table.id;
    let tableIds = d.r.tableIds;
    if (target.table && target.table.id !== originTable) {
      // Moving one table of a merged booking swaps just that table.
      tableIds = d.r.tableIds.length > 1 ? d.r.tableIds.map((id) => (id === originTable ? target.table.id : id)) : [target.table.id];
    }
    if (deltaMin === 0 && tableIds === d.r.tableIds) return;
    onMove(d.r, start.toISOString(), tableIds);
  };

  const hours = [];
  for (let m = from; m <= to; m += 60) hours.push(m);

  return (
    <div className="surface overflow-hidden">
      <div ref={scroller} data-testid="reservation-timeline" className="relative overflow-x-auto">
        <div className="relative" style={{ width: width + LABEL_W }}>
          {/* hour header */}
          <div className="sticky top-0 z-30 flex h-9 border-b bg-card" style={{ paddingLeft: LABEL_W }}>
            {hours.map((m) => (
              <div key={m} className="absolute top-0 h-full border-l pl-1.5 pt-2 text-[11px] font-semibold text-muted-foreground" style={{ left: LABEL_W + (m - from) * PX }}>
                {minutesToHm(m)}
              </div>
            ))}
          </div>

          <div className="relative" style={{ height: rows.height }}>
            {/* shift shading */}
            {todays.map((s) => (
              <div key={s.id} className="absolute inset-y-0 bg-accent/35" style={{ left: LABEL_W + (hmToMinutes(s.start) - from) * PX, width: (hmToMinutes(s.end) - hmToMinutes(s.start)) * PX }} />
            ))}
            {hours.map((m) => (
              <div key={m} className="absolute inset-y-0 border-l border-dashed border-border/80" style={{ left: LABEL_W + (m - from) * PX }} />
            ))}

            {rows.items.map((row) =>
              row.kind === "zone" ? (
                <div key={row.id} className="absolute inset-x-0 z-20 flex items-center border-b bg-secondary px-3 text-xs font-bold uppercase tracking-wider text-primary" style={{ top: row.top, height: ZONE_ROW }}>
                  <span className="sticky left-3 z-20">{row.name}</span>
                </div>
              ) : (
                <div key={row.table.id} className="absolute inset-x-0 border-b" style={{ top: row.top, height: ROW }}>
                  <div className="sticky left-0 z-20 flex h-full flex-col justify-center border-r bg-card px-3" style={{ width: LABEL_W }}>
                    <span className="text-sm font-bold text-foreground">{row.table.label}</span>
                    <span className="text-[11px] text-muted-foreground">{row.table.minSeats}–{row.table.maxSeats} {tr("seats", "տեղ", "мест")}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={tr(`Book table ${row.table.label}`, `Ամրագրել ${row.table.label} սեղանը`, `Забронировать стол ${row.table.label}`)}
                    className="absolute inset-y-0 cursor-cell"
                    style={{ left: LABEL_W, width }}
                    onClick={(e) => {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const m = from + Math.floor((e.clientX - rect.left) / PX / 15) * 15;
                      onCreate(row.table.id, minutesToHm(m));
                    }}
                  />
                </div>
              ),
            )}

            {reservations.filter((r) => r.status !== "cancelled").flatMap((r) =>
              r.tableIds.map((tid) => {
                const top = topOf(tid);
                const startM = timelineMinute(day, r.start);
                const dur = (Date.parse(r.end) - Date.parse(r.start)) / 60_000;
                const g = r.guestId ? byGuest.get(r.guestId) : undefined;
                const dragging = drag?.id === r.id;
                return (
                  <div
                    key={`${r.id}-${tid}`}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && onOpen(r)}
                    onPointerDown={(e) => onPointerDown(e, r, top)}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (r.status !== "confirmed" && r.status !== "seated") onOpen(r);
                    }}
                    className={cn(
                      "absolute z-10 flex touch-none select-none items-center gap-1.5 overflow-hidden rounded-xl border px-2 text-xs shadow-xs",
                      BLOCK_STYLE[r.status],
                      (r.status === "confirmed" || r.status === "seated") && "cursor-grab active:cursor-grabbing",
                      dragging && "z-30 opacity-90 shadow-lift ring-2 ring-ring",
                      r.tableIds.length > 1 && "border-dashed",
                    )}
                    style={{
                      top: top + 4,
                      height: ROW - 8,
                      left: LABEL_W + (startM - from) * PX,
                      width: Math.max(28, dur * PX - 3),
                      transform: dragging ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined,
                    }}
                    title={`${g ? guestName(g) : r.guestId ? "" : tl(ANONYMOUS_GUEST_LABEL)} · ${r.partySize}`}
                  >
                    <span className="min-w-0 flex-1"><span className="flex min-w-0 items-center gap-1.5"><span className="min-w-0">{g ? <GuestBookingName guest={g} compact onOpen={() => onOpen(r)} /> : r.guestId ? "—" : <span className="truncate font-semibold">{r.eventName??tl(ANONYMOUS_GUEST_LABEL)}</span>}</span><span className="inline-flex shrink-0 items-center gap-1 font-bold tabular-nums" aria-label={tr(`${r.partySize} guests`, `${r.partySize} անձ`, `${r.partySize} гостей`)}><UserRound className="size-3.5" aria-hidden="true" />{r.partySize}</span></span><RiskBadge reservation={r}/>{g && <span className="mt-0.5 flex min-w-0 items-center gap-1 whitespace-nowrap"><CompactGuestBookingStatus guest={g} tags={tags} onOpen={() => onOpen(r)} /></span>}</span>
                    <GuestLeftButton reservation={r} />
                  </div>
                );
              }),
            )}

            {isToday && nowX >= 0 && nowX <= width && (
              <div className="pointer-events-none absolute inset-y-0 z-[15] w-0.5 bg-destructive" style={{ left: LABEL_W + nowX }}>
                <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-destructive" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
