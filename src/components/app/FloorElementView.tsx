import type { HTMLAttributes, ReactNode } from "react";
import { DoorOpen, Flower2, Music, UtensilsCrossed, Wine } from "lucide-react";
import type { FloorElement } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { ELEMENT_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

const STYLE: Record<FloorElement["kind"], string> = {
  wall: "rounded-[3px] bg-primary-deep/85",
  window: "rounded-[3px] border-2 border-info/70 bg-info-soft",
  door: "rounded-br-full border-2 border-dashed border-primary/60 bg-card/60",
  bar: "rounded-2xl border-2 border-oak bg-oak/35",
  terrace: "rounded-3xl border-[3px] border-dashed border-primary/45 bg-mint/25",
  pillar: "rounded-full bg-muted-foreground/60",
  plant: "rounded-full bg-mint ring-2 ring-primary/30",
  stage: "rounded-2xl border-2 border-primary/30 bg-secondary",
  service: "rounded-2xl border-2 border-muted-foreground/30 bg-muted floor-hatch",
};

const ICON = { door: DoorOpen, bar: Wine, plant: Flower2, stage: Music, service: UtensilsCrossed } as const;

/** Drawn room feature (wall, window, bar…) on the floor map; positioned in canvas units × scale. */
export function FloorElementView({ element, scale, className, selected, children, ...rest }: {
  element: FloorElement;
  scale: number;
  className?: string;
  selected?: boolean;
  children?: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "children" | "className">) {
  const { tl } = useI18n();
  const name = element.label || tl(ELEMENT_LABEL[element.kind]);
  const Icon = element.kind in ICON ? ICON[element.kind as keyof typeof ICON] : null;
  const thin = element.w * scale < 26 || element.h * scale < 26;
  const showText = !thin && element.kind !== "pillar" && element.kind !== "plant" && element.kind !== "door";
  return (
    <div
      {...rest}
      className={cn("absolute flex items-center justify-center gap-1", STYLE[element.kind], selected && "ring-2 ring-primary ring-offset-2 ring-offset-cream", className)}
      style={{
        left: element.x * scale, top: element.y * scale, width: element.w * scale, height: element.h * scale,
        transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
      }}
      title={name}
    >
      {Icon && !thin && <Icon className="size-4 shrink-0 text-primary/70" aria-hidden />}
      {showText && <span className={cn("pointer-events-none truncate px-1 text-[11px] font-semibold", element.kind === "terrace" ? "absolute left-3 top-2 text-primary/70" : "text-foreground/70")}>{name}</span>}
      {children}
    </div>
  );
}
