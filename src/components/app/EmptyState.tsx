import type { ReactNode } from "react";
import plate from "@/assets/empty-plate.webp.asset.json";

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <img src={plate.url} alt="" loading="lazy" className="size-28 object-contain opacity-90" />
      <p className="mt-3 font-display text-lg text-foreground">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
