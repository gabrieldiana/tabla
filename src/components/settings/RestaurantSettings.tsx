import { TranslatedFields } from "@/components/app/TranslatedFields";
import { useEffect, useRef, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText, ImagePlus, Save, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { repo } from "@/lib/data";
import { restaurantQuery, useWrite } from "@/lib/data/queries";
import type { MenuFile, Restaurant } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { toast } from "sonner";

export function RestaurantSettings() {
  const { tr } = useI18n();
  const { data: restaurant } = useSuspenseQuery(restaurantQuery());
  const [r, setR] = useState<Restaurant>(restaurant);
  useEffect(() => setR(restaurant), [restaurant]);
  const save = useWrite((p: Partial<Restaurant>) => repo().updateRestaurant(p), tr("Saved", "Պահպանված է", "Сохранено"));
  const dirty = JSON.stringify(r) !== JSON.stringify(restaurant);
  const logoRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (kind: "logo" | "photo" | "menu", files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const urls = await Promise.all([...files].map((f) => repo().uploadFile(kind, f)));
      if (kind === "logo") save.mutate({ logoUrl: urls[0] ?? null });
      if (kind === "photo") save.mutate({ photoUrls: [...restaurant.photoUrls, ...urls].slice(0, 8) });
      if (kind === "menu") {
        const items: MenuFile[] = [...files].map((f, i) => ({ id: crypto.randomUUID(), name: f.name, url: urls[i] ?? "", kind: f.type === "application/pdf" ? "pdf" : "image" }));
        save.mutate({ menu: [...restaurant.menu, ...items] });
      }
    } catch {
      toast.error(tr("Upload failed. Try a smaller file.", "Վերբեռնումը չհաջողվեց։ Փորձեք ավելի փոքր ֆայլ։", "Не удалось загрузить. Попробуйте файл поменьше."));
    } finally {
      setUploading(false);
    }
  };

  const l10nField = (key: "name" | "description" | "address", label: string, multiline = false) => (
    <TranslatedFields id={key} label={label} value={r[key]} onChange={(value) => setR((current) => ({ ...current, [key]: value }))} multiline={multiline} maxLength={5000} />
  );

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <section className="surface space-y-5 p-5">
        <h2 className="text-xl">{tr("Restaurant profile", "Ռեստորանի տվյալներ", "Профиль ресторана")}</h2>
        {l10nField("name", tr("Name", "Անվանում", "Название"))}
        {l10nField("description", tr("Short description (booking page)", "Կարճ նկարագրություն (ամրագրման էջ)", "Краткое описание (страница брони)"), true)}
        {l10nField("address", tr("Address", "Հասցե", "Адрес"))}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="r-phone">{tr("Phone", "Հեռախոս", "Телефон")}</Label><Input id="r-phone" value={r.phone} onChange={(e) => setR({ ...r, phone: e.target.value })} /></div>
          <div><Label htmlFor="r-email">{tr("Email", "Էլ. փոստ", "Эл. почта")}</Label><Input id="r-email" type="email" value={r.email} onChange={(e) => setR({ ...r, email: e.target.value })} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="r-lat">{tr('Latitude (weather, optional)','Լայնություն (եղանակ, ըստ ցանկության)','Широта (погода, необязательно)')}</Label><Input id="r-lat" type="number" min={-90} max={90} step="any" value={r.latitude??''} onChange={e=>setR({...r,latitude:e.target.value===''?null:Number(e.target.value)})}/></div><div><Label htmlFor="r-lon">{tr('Longitude (weather, optional)','Երկայնություն (եղանակ, ըստ ցանկության)','Долгота (погода, необязательно)')}</Label><Input id="r-lon" type="number" min={-180} max={180} step="any" value={r.longitude??''} onChange={e=>setR({...r,longitude:e.target.value===''?null:Number(e.target.value)})}/></div></div>
        <Button variant="solid" disabled={!dirty || save.isPending} onClick={() => save.mutate({ name: r.name, description: r.description, address: r.address, phone: r.phone, email: r.email,latitude:r.latitude??null,longitude:r.longitude??null })}><Save />{tr("Save", "Պահպանել", "Сохранить")}</Button>
      </section>

      <div className="space-y-5">
        <section className="surface space-y-3 p-5">
          <h2 className="text-xl">{tr("Logo", "Լոգո", "Логотип")}</h2>
          <div className="flex items-center gap-4">
            <div className="flex size-20 items-center justify-center overflow-hidden rounded-2xl border bg-secondary">
              {restaurant.logoUrl ? <img src={restaurant.logoUrl} alt="" className="size-full object-contain" /> : <ImagePlus className="size-6 text-muted-foreground" />}
            </div>
            <div className="flex flex-wrap gap-2">
              <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { upload("logo", e.target.files); e.target.value = ""; }} />
              <Button variant="outline" size="sm" disabled={uploading} onClick={() => logoRef.current?.click()}><Upload />{tr("Upload logo", "Վերբեռնել լոգո", "Загрузить логотип")}</Button>
              {restaurant.logoUrl && <Button variant="ghost" size="sm" onClick={() => save.mutate({ logoUrl: null })}><Trash2 />{tr("Remove", "Հեռացնել", "Удалить")}</Button>}
            </div>
          </div>
        </section>

        <section className="surface space-y-3 p-5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <h2 className="text-xl">{tr("Photos", "Լուսանկարներ", "Фотографии")}</h2>
            <input ref={photoRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { upload("photo", e.target.files); e.target.value = ""; }} />
            <Button variant="outline" size="sm" disabled={uploading} onClick={() => photoRef.current?.click()}><ImagePlus />{tr("Add photos", "Ավելացնել", "Добавить")}</Button>
          </div>
          <p className="text-xs text-muted-foreground">{tr("Shown at the top of your booking page (up to 8).", "Ցուցադրվում են ձեր ամրագրման էջի վերևում (մինչև 8)։", "Показываются вверху страницы бронирования (до 8).")}</p>
          {restaurant.photoUrls.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {restaurant.photoUrls.map((u) => (
                <div key={u} className="group relative aspect-[4/3] overflow-hidden rounded-xl border">
                  <img src={u} alt="" loading="lazy" className="size-full object-cover" />
                  <button aria-label={tr("Remove photo", "Հեռացնել", "Удалить фото")} onClick={() => save.mutate({ photoUrls: restaurant.photoUrls.filter((x) => x !== u) })} className="absolute right-1 top-1 rounded-full bg-card/90 p-1 text-destructive shadow-sm"><Trash2 className="size-3.5" /></button>
                </div>
              ))}
            </div>
          ) : <p className="rounded-xl bg-secondary/70 px-3 py-4 text-center text-sm text-muted-foreground">{tr("No photos yet — the booking page shows an illustration.", "Լուսանկարներ դեռ չկան — ամրագրման էջում ցույց է տրվում նկարազարդում։", "Фото пока нет — на странице брони показывается иллюстрация.")}</p>}
        </section>

        <section className="surface space-y-3 p-5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <h2 className="text-xl">{tr("Menu (optional)", "Մենյու (ըստ ցանկության)", "Меню (необязательно)")}</h2>
            <input ref={menuRef} type="file" accept="application/pdf,image/*" multiple className="hidden" onChange={(e) => { upload("menu", e.target.files); e.target.value = ""; }} />
            <Button variant="outline" size="sm" disabled={uploading} onClick={() => menuRef.current?.click()}><Upload />{tr("Upload menu", "Վերբեռնել մենյու", "Загрузить меню")}</Button>
          </div>
          <p className="text-xs text-muted-foreground">{tr("PDF or photos. Guests see a “Menu” button only when you upload one.", "PDF կամ լուսանկարներ։ Հյուրերը «Մենյու» կոճակը տեսնում են միայն վերբեռնելուց հետո։", "PDF или фото. Кнопка «Меню» появляется у гостей, только если вы его загрузили.")}</p>
          <ul className="space-y-1.5">
            {restaurant.menu.map((m) => (
              <li key={m.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-secondary/70 px-3 py-2 text-sm">
                <FileText className="size-4 text-primary" />
                <a href={m.url} target="_blank" rel="noreferrer" className="truncate hover:underline">{m.name}</a>
                <Button size="icon-xs" variant="ghost" aria-label={tr("Remove", "Հեռացնել", "Удалить")} onClick={() => save.mutate({ menu: restaurant.menu.filter((x) => x.id !== m.id) })}><Trash2 /></Button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
