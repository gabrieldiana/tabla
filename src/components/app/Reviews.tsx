import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REVIEW_COMMENT_MAX } from "@/lib/domain/reviews";
import { REVIEW_ASPECTS, type Review, type ReviewAspect, type ReviewInput } from "@/lib/domain/types";
import { bookingErrorText } from "@/lib/errors";
import { fmtDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { REVIEW_ASPECT_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Read-only stars, e.g. ★★★★☆ */
export function Stars({ value, className, label }: { value: number; className?: string; label?: string }) {
  const { tr } = useI18n();
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={label ?? tr(`${value} out of 5 stars`, `${value}՝ 5 աստղից`, `${value} из 5 звёзд`)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn("size-[1em]", n <= Math.round(value) ? "fill-oak text-oak" : "text-border")} aria-hidden />
      ))}
    </span>
  );
}

function StarPicker({ value, onChange, label, big }: { value: number | null; onChange: (v: number) => void; label: string; big?: boolean }) {
  const { tr } = useI18n();
  const [hover, setHover] = useState(0);
  const shown = hover || value || 0;
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-0.5" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={tr(`${label}: ${n} of 5`, `${label}՝ ${n}/5`, `${label}: ${n} из 5`)}
          onClick={() => onChange(n)}
          onMouseEnter={() => setHover(n)}
          className={cn("rounded-full p-1 transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-ring", big ? "p-1.5" : "")}
        >
          <Star className={cn(big ? "size-9" : "size-6", n <= shown ? "fill-oak text-oak" : "text-muted-foreground/40")} aria-hidden />
        </button>
      ))}
    </div>
  );
}

/** Overall stars (required), optional food / service / atmosphere, and a comment. */
export function ReviewForm({ onSubmit, pending, error }: { onSubmit: (input: ReviewInput) => void; pending: boolean; error: unknown }) {
  const { tr, tl } = useI18n();
  const [rating, setRating] = useState<number | null>(null);
  const [aspects, setAspects] = useState<Record<ReviewAspect, number | null>>({ food: null, service: null, ambience: null });
  const [comment, setComment] = useState("");
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (rating) onSubmit({ rating, ...aspects, comment: comment.trim() || null });
      }}
    >
      <div className="flex flex-col items-center gap-1 rounded-3xl bg-mint/60 px-4 py-5 text-center">
        <p className="font-display text-xl">{tr("How was your visit?", "Ինչպե՞ս անցավ Ձեր այցը", "Как прошёл ваш визит?")}</p>
        <StarPicker big value={rating} onChange={setRating} label={tr("Overall", "Ընդհանուր", "В целом")} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">{tr("Rate the details (optional)", "Գնահատեք մանրամասները (ըստ ցանկության)", "Оцените детали (необязательно)")}</p>
        {REVIEW_ASPECTS.map((a) => (
          <div key={a} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-2xl bg-secondary/70 px-3 py-1.5">
            <span className="text-sm">{tl(REVIEW_ASPECT_LABEL[a])}</span>
            <StarPicker value={aspects[a]} onChange={(v) => setAspects((x) => ({ ...x, [a]: v }))} label={tl(REVIEW_ASPECT_LABEL[a])} />
          </div>
        ))}
      </div>
      <div>
        <Label htmlFor="review-comment">{tr("Anything you'd like to tell the restaurant?", "Ինչ-որ բան կցանկանա՞ք ասել ռեստորանին", "Хотите что-то сказать ресторану?")}</Label>
        <Textarea id="review-comment" maxLength={REVIEW_COMMENT_MAX} className="min-h-28" value={comment} onChange={(e) => setComment(e.target.value)} placeholder={tr("What did you love? What could be better?", "Ի՞նչը հավանեցիք։ Ի՞նչը կարող էր ավելի լավ լինել։", "Что понравилось? Что можно улучшить?")} />
        <p className="mt-1 text-xs text-muted-foreground">{tr("Only the restaurant sees your review.", "Ձեր կարծիքը տեսնում է միայն ռեստորանը։", "Ваш отзыв видит только ресторан.")}</p>
      </div>
      {error ? <p className="rounded-xl bg-destructive-soft px-3 py-2 text-sm text-destructive" role="alert">{bookingErrorText(error, tr)}</p> : null}
      <Button type="submit" variant="solid" size="lg" className="w-full" disabled={!rating || pending}>{tr("Send review", "Ուղարկել կարծիքը", "Отправить отзыв")}</Button>
    </form>
  );
}

/** The guest's own submitted review, read-only. */
export function ReviewSummaryLine({ review }: { review: ReviewInput }) {
  const { tl } = useI18n();
  return (
    <div className="space-y-1.5">
      <Stars value={review.rating} className="text-xl" />
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {REVIEW_ASPECTS.map((a) => review[a] !== null && <span key={a}>{tl(REVIEW_ASPECT_LABEL[a])} {review[a]}/5</span>)}
      </div>
      {review.comment && <p className="whitespace-pre-wrap text-sm">“{review.comment}”</p>}
    </div>
  );
}

/** One review as the restaurant team sees it. */
export function ReviewCard({ review, guestName, visitStart }: { review: Review; guestName?: string; visitStart?: string }) {
  const { tr, tl, lang } = useI18n();
  const low = review.rating <= 3;
  return (
    <article className={cn("rounded-2xl border p-4", low ? "border-warning/50 bg-warning-soft/50" : "bg-card")}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <Stars value={review.rating} className="text-lg" />
          {guestName !== undefined && (
            <p className="mt-1 truncate text-sm font-semibold">
              <Link to="/guests/$guestId" params={{ guestId: review.guestId }} className="hover:text-primary hover:underline">{guestName}</Link>
            </p>
          )}
        </div>
        <span className="shrink-0 text-right text-xs text-muted-foreground">
          {fmtDate(review.createdAt, lang, { day: "numeric", month: "short", year: "numeric" })}
          {visitStart && <span className="block">{tr("Visit", "Այց", "Визит")} {fmtDate(visitStart, lang, { day: "numeric", month: "short" })}</span>}
        </span>
      </div>
      {REVIEW_ASPECTS.some((a) => review[a] !== null) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {REVIEW_ASPECTS.map((a) => review[a] !== null && (
            <span key={a} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold">{tl(REVIEW_ASPECT_LABEL[a])} {review[a]}/5</span>
          ))}
        </div>
      )}
      {review.comment ? <p className="mt-2 whitespace-pre-wrap text-sm">{review.comment}</p> : <p className="mt-2 text-sm italic text-muted-foreground">{tr("No comment", "Մեկնաբանություն չկա", "Без комментария")}</p>}
      {low && <p className="mt-2 text-xs font-semibold text-warning-foreground">{tr("Worth a call to make it right", "Արժե զանգել և շտկել իրավիճակը", "Стоит позвонить и всё исправить")}</p>}
    </article>
  );
}
