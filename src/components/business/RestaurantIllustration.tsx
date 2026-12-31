import { TABLE_ICON_URL } from "@/components/app/TableIcon";

/** Decorative dining scene; does not alter the restaurant's actual seating plan. */
export function RestaurantIllustration() {
  const tables = [
    { shape: "square4" as const, x: 25, y: 15, w: 120, h: 120, seats: [[50, 10, 180], [10, 50, 90], [50, 90, 0]] },
    { shape: "round6" as const, x: 310, y: 15, w: 125, h: 125, seats: [[50, 10, 180], [14, 30, 120], [86, 70, -60], [50, 90, 0]] },
    { shape: "long8" as const, x: 60, y: 150, w: 225, h: 145, seats: [[27, 13, 180], [50, 13, 180], [74, 13, 180], [27, 87, 0], [74, 87, 0], [8, 50, 90]] },
    { shape: "round2" as const, x: 390, y: 170, w: 110, h: 110, seats: [[10, 50, 90], [90, 50, -90]] },
  ];

  return (
    <div className="floor-grid relative mt-10 overflow-hidden rounded-3xl lg:h-0 lg:flex-1" aria-hidden="true" data-testid="restaurant-illustration">
      <svg viewBox="0 0 560 310" className="block w-full lg:absolute lg:inset-0 lg:h-full" fill="none">
        {tables.map((table) => (
          <g key={table.shape} data-testid="illustrated-table">
            <image href={TABLE_ICON_URL[table.shape]} x={table.x} y={table.y} width={table.w} height={table.h} />
            {table.seats.map(([x = 0, y = 0, rotation = 0], i) => (
              <g key={i} data-testid="seated-guest" transform={`translate(${table.x + table.w * x / 100} ${table.y + table.h * y / 100}) rotate(${rotation})`}>
                <ellipse cy="3" rx="10" ry="6" className={i % 2 === 0 ? "fill-primary/85" : "fill-muted-foreground/80"} stroke="var(--background)" strokeWidth="1" />
                <circle cy="-1" r="5.5" fill="var(--cream)" stroke="var(--primary-deep)" strokeWidth="1" />
                <path d="M-5 -2a5 5 0 0 1 10 0" stroke="var(--primary-deep)" strokeWidth="3" strokeLinecap="round" />
              </g>
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}