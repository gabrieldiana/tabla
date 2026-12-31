import { useEffect, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Copy, ExternalLink, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { confirmDialog } from "@/components/app/ConfirmHost";
import { isDemoRestaurant, repo } from "@/lib/data";
import { restaurantQuery, useWrite } from "@/lib/data/queries";
import { useI18n } from "@/lib/i18n";
import { bookingLink, isBookingSlug } from "@/lib/domain/booking-link";

export function LinkSettings() {
  const { tr } = useI18n();
  const { data: restaurant } = useSuspenseQuery(restaurantQuery());
  const [slug, setSlug] = useState(restaurant.slug);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => setSlug(restaurant.slug), [restaurant.slug]);
  const url = bookingLink(origin, restaurant.slug);
  const valid = isBookingSlug(slug);
  const dirty = slug !== restaurant.slug;
  const save = useWrite((value: string) => repo().updateRestaurant({ slug: value }), tr("Booking link saved", "Ամրագրման հղումը պահպանված է", "Ссылка для брони сохранена"));
  const embed = `<iframe src="${url}?embed=1" title="${restaurant.name.en || "Book a table"}" style="width:100%;max-width:520px;height:760px;border:0;border-radius:24px"></iframe>`;
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast.success(tr("Copied", "Պատճենված է", "Скопировано"));
  };
  const reset = useWrite(async () => repo().resetDemo?.(), tr("Demo restaurant restored", "Դեմո ռեստորանը վերականգնված է", "Демо-ресторан восстановлен"));

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="surface space-y-4 p-5">
        <h2 className="text-xl">{tr("Your booking link", "Ձեր ամրագրման հղումը", "Ваша ссылка для брони")}</h2>
        <p className="text-sm text-muted-foreground">{tr("Only people with this link can book — put it in your Instagram bio, Google Maps profile and website. There is no public list of restaurants.", "Ամրագրել կարող են միայն այս հղումն ունեցողները — տեղադրեք այն Instagram-ում, Google Maps-ում և կայքում։ Ռեստորանների հանրային ցուցակ չկա։", "Бронировать могут только по этой ссылке — добавьте её в Instagram, Google Maps и на сайт. Публичного списка ресторанов нет.")}</p>
        <div className="space-y-2">
          <Label htmlFor="booking-slug">{tr("Custom link name", "Հղման անհատական անունը", "Имя ссылки")}</Label>
          <div className="flex items-center gap-2 rounded-xl border bg-secondary/50 px-3">
            <span className="shrink-0 text-sm text-muted-foreground">/b/</span>
            <Input id="booking-slug" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="areni_house" maxLength={60} autoCapitalize="none" spellCheck={false} aria-invalid={!valid} aria-describedby="booking-slug-help" className="min-w-0 border-0 bg-transparent shadow-none" />
          </div>
          <p id="booking-slug-help" className="text-xs text-muted-foreground">{tr("3–60 lowercase letters or numbers. Hyphens and underscores are allowed between them.", "3–60 փոքրատառ լատինական տառ կամ թիվ։ Դրանց միջև կարելի է օգտագործել գծիկ և ընդգծման նշան։", "3–60 строчных латинских букв или цифр. Между ними можно использовать дефисы и подчёркивания.")}</p>
          {dirty && <p className="text-xs text-warning-foreground">{tr("Changing this name stops the old link working. Update it wherever you shared it.", "Անունը փոխելուց հետո հին հղումը չի աշխատի։ Թարմացրեք այն բոլոր տեղերում, որտեղ տարածել եք։", "После изменения старая ссылка перестанет работать. Обновите её везде, где вы её разместили.")}</p>}
          <Button variant="solid" disabled={!valid || !dirty || save.isPending} onClick={() => save.mutate(slug)}><Save />{tr("Save booking link", "Պահպանել ամրագրման հղումը", "Сохранить ссылку")}</Button>
        </div>
        <div>
          <Label htmlFor="bk-url">{tr("Link", "Հղում", "Ссылка")}</Label>
          <div className="flex gap-2"><Input id="bk-url" readOnly value={url} /><Button variant="outline" size="icon" aria-label={tr("Copy link", "Պատճենել", "Копировать")} onClick={() => copy(url)}><Copy /></Button></div>
        </div>
        <Button variant="outline" asChild><Link to="/b/$slug" params={{ slug: restaurant.slug }} target="_blank"><ExternalLink />{tr("Open booking page", "Բացել ամրագրման էջը", "Открыть страницу брони")}</Link></Button>
      </section>
      <section className="surface space-y-3 p-5"><h2 className="text-xl">{tr('Links by source','Հղումներ ըստ աղբյուրի','Ссылки по источникам')}</h2>{['instagram','google_maps','facebook','website'].map(source=><div key={source}><Label htmlFor={`source-${source}`}>{source==='google_maps'?'Google Maps':source==='website'?tr('Website','Կայք','Сайт'):source.charAt(0).toUpperCase()+source.slice(1)}</Label><div className="flex gap-2"><Input id={`source-${source}`} readOnly value={`${url}?src=${source}`}/><Button variant="outline" size="icon" aria-label={tr(`Copy ${source} link`,`Պատճենել ${source} հղումը`,`Копировать ссылку ${source}`)} onClick={()=>copy(`${url}?src=${source}`)}><Copy/></Button></div></div>)}</section>
      <section className="surface space-y-3 p-5">
        <h2 className="text-xl">{tr("Widget for your website", "Վիջեթ ձեր կայքի համար", "Виджет для сайта")}</h2>
        <p className="text-sm text-muted-foreground">{tr("Paste this code where the booking form should appear.", "Տեղադրեք այս կոդը այնտեղ, որտեղ պետք է երևա ամրագրման ձևը։", "Вставьте код туда, где должна быть форма бронирования.")}</p>
        <Textarea readOnly rows={4} value={embed} className="font-mono text-xs" aria-label={tr("Embed code", "Կոդ", "Код")} />
        <Button variant="outline" onClick={() => copy(embed)}><Copy />{tr("Copy code", "Պատճենել կոդը", "Копировать код")}</Button>
      </section>
      {isDemoRestaurant(restaurant.id) && (
        <section className="surface space-y-3 p-5 lg:col-span-2">
          <h2 className="text-xl">{tr("Demo data", "Դեմո տվյալներ", "Демо-данные")}</h2>
          <p className="text-sm text-muted-foreground">{tr("Everything you changed in the demo is kept in this browser. Start over with the original Areni House data.", "Դեմոյում կատարված բոլոր փոփոխությունները պահվում են այս բրաուզերում։ Սկսեք նորից՝ Արենի Հաուսի սկզբնական տվյալներով։", "Все изменения в демо хранятся в этом браузере. Можно начать заново с исходными данными Арени Хаус.")}</p>
          <Button variant="outline" onClick={async () => (await confirmDialog({ title: tr("Reset the demo restaurant?", "Վերականգնե՞լ դեմո ռեստորանը", "Сбросить демо-ресторан?"), danger: true })) && reset.mutate(undefined)}><RotateCcw />{tr("Reset demo data", "Վերականգնել դեմո տվյալները", "Сбросить демо-данные")}</Button>
        </section>
      )}
    </div>
  );
}
