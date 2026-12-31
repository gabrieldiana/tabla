import round2 from "@/assets/table-round-2.webp.asset.json";
import square4 from "@/assets/table-square-4.webp.asset.json";
import round6 from "@/assets/table-round-6.webp.asset.json";
import long8 from "@/assets/table-long-8.webp.asset.json";
import booth from "@/assets/table-booth.webp.asset.json";
import hightop from "@/assets/table-hightop.webp.asset.json";
import lounge from "@/assets/table-lounge.webp.asset.json";
import type { TableShape } from "@/lib/domain/types";
import { SHAPE_SIZE } from "@/lib/domain/shapes";
import { cn } from "@/lib/utils";

export const TABLE_ICON_URL: Record<TableShape, string> = {
  round2: round2.url,
  square4: square4.url,
  round6: round6.url,
  long8: long8.url,
  booth: booth.url,
  hightop: hightop.url,
  lounge: lounge.url,
};

/** Hand-painted top-down table illustration (Lumea style, tabla greens). */
export function TableIcon({ shape, className, alt = "", footprint }: { shape: TableShape; className?: string; alt?: string; footprint?: { w: number; h: number; rotation?: number } }) {
  const rotation = footprint?.rotation ?? 0;
  const quarterTurn = rotation % 180 !== 0;
  const ratio = footprint && (quarterTurn ? footprint.h / footprint.w : footprint.w / footprint.h);
  const customProportions = ratio && Math.abs(ratio - SHAPE_SIZE[shape].w / SHAPE_SIZE[shape].h) > 0.01;
  const imageClass = cn("pointer-events-none select-none", customProportions ? "object-fill" : "object-contain");
  if (footprint && rotation) return (
    <span className={cn("relative block pointer-events-none", className)}>
      <img src={TABLE_ICON_URL[shape]} alt={alt} draggable={false} className={cn(imageClass, "absolute left-1/2 top-1/2")}
        style={{ width: `${(quarterTurn ? footprint.h / footprint.w : 1) * 100}%`, height: `${(quarterTurn ? footprint.w / footprint.h : 1) * 100}%`, maxWidth: "none", transform: `translate(-50%, -50%) rotate(${rotation}deg)` }} />
    </span>
  );
  return <img src={TABLE_ICON_URL[shape]} alt={alt} draggable={false} className={cn(imageClass, className)} />;
}
