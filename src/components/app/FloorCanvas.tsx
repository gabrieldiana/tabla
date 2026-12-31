import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { CANVAS_H, CANVAS_W } from "@/lib/domain/floor-elements";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export { CANVAS_H, CANVAS_W };

const MIN_ZOOM = 1;
const MAX_ZOOM = 12;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type View = { zoom: number; x: number; y: number };

/**
 * Scales a 1000×620 floor to the container width; children are positioned in canvas units × scale.
 * With `zoomable`, the wheel / trackpad pinch / two-finger pinch zooms around the cursor and
 * dragging the empty floor pans; children receive the zoom so drags can convert pixels to canvas units.
 */
export function FloorCanvas({ background, backgroundOpacity = 0.35, children, className, onBackgroundPointerDown, zoomable = false, overlay, canvasWidth = CANVAS_W, canvasHeight = CANVAS_H, focusBox }: {
  background?: string | null;
  backgroundOpacity?: number;
  children: (scale: number, zoom: number) => ReactNode;
  className?: string;
  onBackgroundPointerDown?: () => void;
  zoomable?: boolean;
  overlay?: ReactNode;
  canvasWidth?: number;
  canvasHeight?: number;
  focusBox?: { x: number; y: number; w: number; h: number } | null;
}) {
  const { tr } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / canvasWidth));
    ro.observe(el);
    setScale(el.clientWidth / canvasWidth);
    return () => ro.disconnect();
  }, [canvasWidth]);

  /** Keeps the zoomed floor covering the frame (no empty space past the edges). */
  const bound = useCallback((v: View): View => {
    const el = ref.current;
    if (!el) return v;
    const w = el.clientWidth;
    const h = el.clientHeight;
    return { zoom: v.zoom, x: clamp(v.x, w - w * v.zoom, 0), y: clamp(v.y, h - h * v.zoom, 0) };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !focusBox) return;
    const unit = el.clientWidth / canvasWidth;
    const zoom = clamp(Math.min(el.clientWidth / (focusBox.w * unit * 3), el.clientHeight / (focusBox.h * unit * 3)), 2, MAX_ZOOM);
    setView(bound({ zoom, x: el.clientWidth / 2 - (focusBox.x + focusBox.w / 2) * unit * zoom, y: el.clientHeight / 2 - (focusBox.y + focusBox.h / 2) * unit * zoom }));
  }, [focusBox, canvasWidth, canvasHeight, bound]);

  const zoomAt = useCallback((next: number, px: number, py: number) => {
    const v = viewRef.current;
    const z = clamp(next, MIN_ZOOM, MAX_ZOOM);
    const k = z / v.zoom;
    setView(bound({ zoom: z, x: px - (px - v.x) * k, y: py - (py - v.y) * k }));
  }, [bound]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !zoomable) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        zoomAt(viewRef.current.zoom * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - rect.left, e.clientY - rect.top);
      } else {
        const v = viewRef.current;
        setView(bound({ ...v, x: v.x - e.deltaX }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomable, zoomAt, bound]);

  // Background drag pans; a tap (no movement) clears the selection. Two fingers pinch-zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pan = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const isBackground = e.target === e.currentTarget || (e.target as HTMLElement).dataset["floorLayer"] === "1";
    if (!isBackground) return;
    if (!zoomable) {
      onBackgroundPointerDown?.();
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (a && b) pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: viewRef.current.zoom };
      pan.current = null;
    } else {
      pan.current = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y, moved: false };
    }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const el = ref.current;
    if (pinch.current && el && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const rect = el.getBoundingClientRect();
      zoomAt(pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.current.dist)), (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
      return;
    }
    const p = pan.current;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(dx, dy) < 4) return;
    p.moved = true;
    setView(bound({ zoom: viewRef.current.zoom, x: p.vx + dx, y: p.vy + dy }));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const p = pan.current;
    pan.current = null;
    if (p && !p.moved) onBackgroundPointerDown?.();
  };

  const center = () => {
    const el = ref.current;
    return el ? { x: el.clientWidth / 2, y: el.clientHeight / 2 } : { x: 0, y: 0 };
  };

  return (
    <div
      ref={ref}
      className={cn("floor-grid relative w-full overflow-hidden rounded-3xl border", zoomable && "touch-none", className)}
      style={{ aspectRatio: `${canvasWidth} / ${canvasHeight}` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        data-floor-layer="1"
        className="absolute inset-0 origin-top-left"
        style={zoomable ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` } : undefined}
      >
        {background && <img src={background} alt="" fetchPriority="high" width={canvasWidth} height={canvasHeight} className="pointer-events-none absolute inset-0 size-full object-contain" style={{ opacity: backgroundOpacity }} />}
        {children(scale, zoomable ? view.zoom : 1)}
      </div>
      {overlay}
      {zoomable && (
        <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full border bg-card/95 p-1 shadow-soft">
          <button type="button" className="grid size-8 place-items-center rounded-full hover:bg-secondary" aria-label={tr("Zoom out", "Փոքրացնել", "Уменьшить")} onClick={() => { const c = center(); zoomAt(view.zoom / 1.25, c.x, c.y); }}><Minus className="size-4" /></button>
          <span className="w-11 text-center text-xs font-semibold tabular-nums" aria-live="polite">{Math.round(view.zoom * 100)}%</span>
          <button type="button" className="grid size-8 place-items-center rounded-full hover:bg-secondary" aria-label={tr("Zoom in", "Մեծացնել", "Увеличить")} onClick={() => { const c = center(); zoomAt(view.zoom * 1.25, c.x, c.y); }}><Plus className="size-4" /></button>
          <button type="button" className="grid size-8 place-items-center rounded-full hover:bg-secondary" aria-label={tr("Fit to screen", "Ամբողջը", "По размеру")} onClick={() => setView({ zoom: 1, x: 0, y: 0 })}><Maximize className="size-4" /></button>
        </div>
      )}
    </div>
  );
}
