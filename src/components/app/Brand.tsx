import { cn } from "@/lib/utils";

/** tabla mark: a plate with a miniature fork and knife. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("size-8", className)}>
      <rect width="64" height="64" rx="16" className="fill-primary" />
      <circle cx="32" cy="32" r="13" fill="none" className="stroke-mint" strokeWidth="3" />
      <circle cx="32" cy="32" r="7" className="fill-mint" />
      <path d="M9 18v8a4 4 0 0 0 8 0v-8M13 18v28" className="stroke-mint" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M54 18c-4 3-6 8-6 15h6v13" className="stroke-mint" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M54 18v15" className="stroke-mint" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ className, withMark = true }: { className?: string; withMark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      {withMark && <LogoMark className="size-7" />}
      <span className="brand text-[1.6rem] leading-none text-primary">Tabla</span>
    </span>
  );
}
