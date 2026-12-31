import { useState } from "react";
import { Button } from "@/components/ui/button";
import { safeReviewUrl } from "@/lib/domain/review-actions";
import { useI18n } from "@/lib/i18n";

/**
 * Public review buttons, offered to every guest whatever their rating (Google forbids asking only
 * happy guests). Google doesn't let apps post for guests, so we copy their text for them to paste.
 */
export function ReviewShare({ comment, links, size = "default" }: { comment: string | null; links: { google: string; tripadvisor: string } | undefined; size?: "default" | "sm" }) {
  const { tr } = useI18n();
  const [copied, setCopied] = useState(false);
  const sites = Object.entries(links ?? {}).filter(([, url]) => !!safeReviewUrl(url));
  if (!sites.length) return null;
  const copy = () => {
    if (comment) navigator.clipboard?.writeText(comment).then(() => setCopied(true), () => setCopied(false));
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {sites.map(([site, url]) => {
          const name = site === "google" ? "Google" : "TripAdvisor";
          return (
            <Button key={site} asChild variant="outline" size={size}>
              <a href={safeReviewUrl(url)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" onClick={copy}>
                {comment
                  ? tr(`Copy my review & open ${name}`, `Պատճենել կարծիքս և բացել ${name}-ը`, `Скопировать отзыв и открыть ${name}`)
                  : tr(`Review us on ${name}`, `Թողնել կարծիք ${name}-ում`, `Оставить отзыв в ${name}`)}
              </a>
            </Button>
          );
        })}
      </div>
      {copied && (
        <p className="mt-2 text-xs text-muted-foreground" role="status">
          {tr("Your text is copied — paste it, choose your stars and post.", "Տեքստը պատճենվեց․ տեղադրեք այն, ընտրեք աստղերը և հրապարակեք։", "Текст скопирован — вставьте его, поставьте звёзды и опубликуйте.")}
        </p>
      )}
    </div>
  );
}
