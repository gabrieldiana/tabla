import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Pencil, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { TranslatedFields } from "@/components/app/TranslatedFields";
import {
  campaignsQuery,
  guestsQuery,
  settingsQuery,
  restaurantQuery,
  tagsQuery,
  reservationsQuery,
  useWrite,
} from "@/lib/data/queries";
import { repo } from "@/lib/data";
import {
  campaignAudience,
  defaultCampaigns,
  validateCampaign,
  type Campaign,
} from "@/lib/domain/campaigns";
import { activeAutoLabelRules, GUEST_BADGES } from "@/lib/domain/auto-labels";
import { BADGE_LABEL } from "@/lib/labels";
import { guestName } from "@/lib/domain/guests";
import { useI18n } from "@/lib/i18n";
export function campaignName(c: Campaign, tr: (en: string, am: string, ru: string) => string) {
  switch (c.kind) {
    case "thankyou":
      return tr("Thank you & feedback", "Շնորհակալություն և կարծիք", "Благодарность и отзыв");
    case "birthday":
      return tr("Birthday offer", "Ծննդյան օրվա առաջարկ", "Предложение ко дню рождения");
    case "anniversary":
      return tr("Anniversary offer", "Տարեդարձի առաջարկ", "Предложение к годовщине");
    case "winback60":
      return tr("Win-back · 60 days", "Վերադարձ · 60 օր", "Возвращение · 60 дней");
    case "winback90":
      return tr("Win-back · 90 days", "Վերադարձ · 90 օր", "Возвращение · 90 дней");
    default:
      return c.name;
  }
}
export function RetentionCampaigns() {
  const { tr, pick, lang } = useI18n(),
    { data: campaigns = [] } = useQuery(campaignsQuery()),
    { data: guests = [] } = useQuery(guestsQuery()),
    { data: settings } = useQuery(settingsQuery()),
    { data: restaurant } = useQuery(restaurantQuery()),
    { data: visits = [] } = useQuery(reservationsQuery("2000-01-01", "2100-01-01")),
    [editing, setEditing] = useState<Campaign | null>(null);
  const save = useWrite((c: Campaign) => repo().saveCampaign(c));
  const rules = activeAutoLabelRules(settings);
  return (
    <section className="mb-6 space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="flex items-center gap-2 text-2xl">
          <Sparkles className="size-5" />
          {tr(
            "Retention & marketing workflows",
            "Վերադարձի և մարքեթինգի հոսքեր",
            "Удержание и маркетинг",
          )}
        </h2>
        <Button
          variant="outline"
          onClick={() => {
            if (!restaurant) return;
            const base = defaultCampaigns(restaurant.id)[0];
            if (!base) return;
            setEditing({
              ...base,
              id: crypto.randomUUID(),
              kind: "event",
              name: tr("Event invitation", "Միջոցառման հրավեր", "Приглашение на событие"),
              enabled: false,
            });
          }}
        >
          <Plus />
          {tr("Event invitation", "Միջոցառման հրավեր", "Приглашение на событие")}
        </Button>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {campaigns.map((c) => {
          const audience =
            settings && restaurant
              ? campaignAudience(
                  c,
                  guests,
                  visits,
                  new Date(),
                  restaurant.timezone,
                  settings.notifications.channels,
                  rules,
                )
              : [];
          const sample = audience[0]?.guest;
          const preview = c.body[lang]
            .replaceAll("{name}", sample?.firstName ?? tr("Guest", "Հյուր", "Гость"))
            .replaceAll("{restaurant}", restaurant ? pick(restaurant.name) : "")
            .replaceAll("{perk}", c.perk[lang])
            .replaceAll(
              "{link}",
              c.kind === "thankyou" ? "tabla.am/r/…" : `/b/${restaurant?.slug ?? ""}`,
            );
          return (
            <article key={c.id} className="surface space-y-3 p-5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <h3 className="text-xl">{campaignName(c, tr)}</h3>
                <Switch
                  aria-label={campaignName(c, tr)}
                  checked={c.enabled}
                  disabled={save.isPending}
                  onCheckedChange={(enabled) => save.mutate({ ...c, enabled })}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                {c.kind === "thankyou"
                  ? tr(
                      `${c.offset} hours after the visit · booking channel`,
                      `${c.offset} ժամ այցից հետո · ամրագրման ալիք`,
                      `${c.offset} ч. после визита · канал бронирования`,
                    )
                  : c.kind === "event"
                    ? `${c.eventDate} · ${c.sendDate} ${c.sendTime}`
                    : c.kind.startsWith("winback")
                      ? tr(
                          `Regulars quiet for ${c.offset} days, no upcoming booking`,
                          `Մշտական հյուրեր՝ ${c.offset} օր առանց այցի և առաջիկա ամրագրման`,
                          `Постоянные гости без визита ${c.offset} дней и будущей брони`,
                        )
                      : tr(
                          `${c.offset} days before the occasion`,
                          `${c.offset} օր առիթից առաջ`,
                          `За ${c.offset} дней до даты`,
                        )}
              </p>
              <p className="whitespace-pre-wrap rounded-2xl bg-secondary p-3 text-sm">{preview}</p>
              <p className="text-sm font-semibold">
                {tr(
                  `Today: ${audience.length} guests`,
                  `Այսօր՝ ${audience.length} հյուր`,
                  `Сегодня: ${audience.length} гостей`,
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {audience
                  .slice(0, 5)
                  .map((a) => guestName(a.guest))
                  .join(" · ")}
              </p>
              <Button variant="outline" size="sm" onClick={() => setEditing(c)}>
                <Pencil />
                {tr("Edit workflow", "Խմբագրել հոսքը", "Изменить сценарий")}
              </Button>
            </article>
          );
        })}
      </div>
      {editing && <CampaignEditor campaign={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
function CampaignEditor({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const { tr, pick, tl } = useI18n(),
    [c, setC] = useState(campaign),
    { data: tags = [] } = useQuery(tagsQuery());
  const save = useWrite((value: Campaign) => repo().saveCampaign(value)),
    event = c.kind === "event";
  let valid = true;
  try {
    validateCampaign(c);
  } catch {
    valid = false;
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{campaignName(c, tr)}</DialogTitle>
          <DialogDescription>
            {tr(
              "Review the audience, timing and message. Marketing requires guest consent. Sending stays off until providers are connected.",
              "Ստուգեք լսարանը, ժամը և տեքստը։ Մարքեթինգը պահանջում է հյուրի համաձայնությունը։ Ուղարկումը դեռ անջատված է։",
              "Проверьте аудиторию, время и текст. Маркетинг требует согласия. Отправка пока отключена.",
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(c, { onSuccess: onClose });
          }}
        >
          {event && (
            <label className="block text-sm">
              {tr("Event name", "Միջոցառման անուն", "Название события")}
              <Input
                value={c.name}
                onChange={(e) => setC({ ...c, name: e.target.value })}
                maxLength={80}
              />
            </label>
          )}
          <label className="block text-sm">
            {c.kind === "thankyou"
              ? tr("Hours after the meal", "Ժամեր այցից հետո", "Часов после визита")
              : tr("Days", "Օրեր", "Дней")}
            <Input
              type="number"
              min={c.kind === "birthday" || c.kind === "anniversary" ? 7 : 0}
              max={c.kind === "birthday" || c.kind === "anniversary" ? 14 : 365}
              disabled={c.kind.startsWith("winback")}
              value={c.offset}
              onChange={(e) => setC({ ...c, offset: Number(e.target.value) })}
            />
          </label>
          <Select
            value={c.channel}
            onValueChange={(v) => setC({ ...c, channel: v as Campaign["channel"] })}
            disabled={c.kind === "thankyou"}
          >
            <SelectTrigger
              aria-label={tr("Message channel", "Հաղորդագրության ալիք", "Канал сообщения")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="preferred">
                {tr(
                  "Guest’s preferred channel",
                  "Հյուրի նախընտրած ալիք",
                  "Предпочтительный канал гостя",
                )}
              </SelectItem>
              <SelectItem value="whatsapp">WhatsApp</SelectItem>
              <SelectItem value="sms">SMS</SelectItem>
              <SelectItem value="email">{tr("Email", "Էլ. փոստ", "Почта")}</SelectItem>
            </SelectContent>
          </Select>
          {event && (
            <div className="space-y-3">
              <label className="block text-sm">
                {tr("Event date", "Միջոցառման ամսաթիվ", "Дата события")}
                <Input
                  type="date"
                  value={c.eventDate}
                  onChange={(e) => setC({ ...c, eventDate: e.target.value })}
                />
              </label>
              <label className="block text-sm">
                {tr("Send date", "Ուղարկման ամսաթիվ", "Дата отправки")}
                <Input
                  type="date"
                  value={c.sendDate}
                  onChange={(e) => setC({ ...c, sendDate: e.target.value })}
                />
              </label>
              <p className="text-sm font-semibold">
                {tr(
                  "Interest labels (any selected label)",
                  "Հետաքրքրության պիտակներ (որևէ ընտրված)",
                  "Интересы (любая выбранная метка)",
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                {tags
                  .filter(
                    (t) => !t.guestId && t.category !== "incident" && t.category !== "dietary",
                  )
                  .map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      aria-pressed={c.tagIds.includes(t.id)}
                      onClick={() =>
                        setC({
                          ...c,
                          tagIds: c.tagIds.includes(t.id)
                            ? c.tagIds.filter((x) => x !== t.id)
                            : [...c.tagIds, t.id],
                        })
                      }
                      className={
                        c.tagIds.includes(t.id)
                          ? "rounded-full bg-primary px-3 py-2 text-xs text-primary-foreground"
                          : "rounded-full border px-3 py-2 text-xs"
                      }
                    >
                      {pick(t.name)}
                    </button>
                  ))}
              </div>
              <p className="text-sm font-semibold">
                {tr(
                  "Segments (any selected segment)",
                  "Սեգմենտներ (որևէ ընտրված)",
                  "Сегменты (любой выбранный)",
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                {GUEST_BADGES.map((b) => (
                  <button
                    type="button"
                    key={b}
                    aria-pressed={c.segments.includes(b)}
                    onClick={() =>
                      setC({
                        ...c,
                        segments: c.segments.includes(b)
                          ? c.segments.filter((x) => x !== b)
                          : [...c.segments, b],
                      })
                    }
                    className={
                      c.segments.includes(b)
                        ? "rounded-full bg-primary px-3 py-2 text-xs text-primary-foreground"
                        : "rounded-full border px-3 py-2 text-xs"
                    }
                  >
                    {tl(BADGE_LABEL[b])}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {tr(
                  "When both are chosen, guests must match a label and a segment. Empty filters include all consenting guests.",
                  "Երկուսն ընտրելիս հյուրը պետք է համապատասխանի պիտակին և սեգմենտին։ Դատարկ զտիչները ներառում են համաձայնություն տված բոլոր հյուրերին։",
                  "Если выбраны оба фильтра, нужны и метка, и сегмент. Без фильтров — все гости с согласием.",
                )}
              </p>
            </div>
          )}
          <label className="block text-sm">
            {tr(
              "Send time (restaurant time)",
              "Ուղարկման ժամ (ռեստորանի ժամ)",
              "Время отправки (по ресторану)",
            )}
            <Input
              type="time"
              value={c.sendTime}
              onChange={(e) => setC({ ...c, sendTime: e.target.value })}
            />
          </label>
          <TranslatedFields
            id="workflow-perk"
            label={tr("Perk / offer", "Հատուկ առաջարկ", "Бонус / предложение")}
            value={c.perk}
            onChange={(perk) => setC({ ...c, perk })}
          />
          <TranslatedFields
            id="workflow-body"
            label={tr(
              "Message · {name}, {restaurant}, {perk}, {link}",
              "Հաղորդագրություն · {name}, {restaurant}, {perk}, {link}",
              "Сообщение · {name}, {restaurant}, {perk}, {link}",
            )}
            value={c.body}
            onChange={(body) => setC({ ...c, body })}
            multiline
          />
          <Button variant="solid" disabled={!valid || save.isPending}>
            {tr("Save workflow", "Պահպանել հոսքը", "Сохранить сценарий")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
