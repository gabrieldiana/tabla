import { TranslatedFields } from "@/components/app/TranslatedFields";
import { getRouteApi } from "@tanstack/react-router";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Check, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { AutoLabelSettings } from "./AutoLabelSettings";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TagChip } from "@/components/app/Badges";
import { LabelGuide } from "@/components/app/LabelGuide";
import { confirmDialog } from "@/components/app/ConfirmHost";
import { repo } from "@/lib/data";
import { tagsQuery, useWrite } from "@/lib/data/queries";
import type { GuestTag, L10n } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { TAG_CATEGORY_LABEL } from "@/lib/labels";

export function GuestStatusSettings() {
  const { tr, pick, tl } = useI18n();
  const { data: tags } = useSuspenseQuery(tagsQuery());
  const search = getRouteApi("/_portal/settings").useSearch();
  const navigate = getRouteApi("/_portal/settings").useNavigate();
  const scope = search.labelScope === "auto" ? "auto" : "restaurant";
  const setScope = (value: string) =>
    navigate({
      to: ".",
      search: (prev) => ({ ...prev, labelScope: value === "auto" ? value : undefined }),
    });
  // Labels typed in guest notes for one guest stay on that guest and in Analytics, not in this list.
  const visibleTags = tags.filter((tag) => !tag.guestId);
  const [category, setCategory] = useState<GuestTag["category"]>("status");
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState<L10n>({ en: "", am: "", ru: "" });
  const [color, setColor] = useState<GuestTag["color"]>("blue");
  const clear = () => {
    setEditing(null);
    setName({ en: "", am: "", ru: "" });
    setColor("blue");
    setCategory("status");
  };
  const save = useWrite(
    (tag: Omit<GuestTag, "id" | "restaurantId">) =>
      editing ? repo().updateTag(editing, tag) : repo().createTag(tag),
    tr("Guest label saved", "Հյուրի պիտակը պահպանված է", "Метка гостя сохранена"),
  );
  const remove = useWrite(
    (id: string) => repo().deleteTag(id),
    tr("Guest label removed", "Հյուրի պիտակը հեռացված է", "Метка гостя удалена"),
  );
  const fallback = name.am.trim() || name.en.trim() || name.ru.trim();
  const colors = [
    {
      value: "red",
      name: tr("Red", "Կարմիր", "Красный"),
      style: "bg-destructive-soft text-destructive",
      dot: "bg-destructive",
    },
    {
      value: "blue",
      name: tr("Blue", "Կապույտ", "Синий"),
      style: "bg-info-soft text-info",
      dot: "bg-info",
    },
    {
      value: "neutral",
      name: tr("Neutral", "Չեզոք", "Нейтральный"),
      style: "bg-secondary text-secondary-foreground",
      dot: "bg-muted-foreground",
    },
  ] as const;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1">
        <h2 className="text-lg">{tr("Guest labels", "Հյուրերի պիտակներ", "Метки гостей")}</h2>
        <LabelGuide />
      </div>
      <Tabs
        value={scope}
        onValueChange={(v) => {
          setScope(v);
          clear();
        }}
      >
        <TabsList className="grid h-auto w-full grid-cols-1 gap-1 rounded-2xl sm:grid-cols-2">
          <TabsTrigger value="restaurant" className="whitespace-normal">
            {tr("Restaurant-wide", "Ամբողջ ռեստորանի համար", "Для ресторана")}
          </TabsTrigger>
          <TabsTrigger value="auto" className="gap-1.5 whitespace-normal">
            <Sparkles aria-hidden="true" className="size-3.5" />
            {tr("Automatic by Tabla", "Ավտոմատ՝ Tabla-ից", "Автоматически от Tabla")}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {scope === "auto" ? (
        <AutoLabelSettings />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tr(
              "Reusable labels for any guest, such as VIP, influencer or allergies. Labels typed in a guest note, like :oat milk:, stay on that guest and are counted in Analytics.",
              "Կրկնակի օգտագործվող պիտակներ ցանկացած հյուրի համար՝ VIP, ինֆլուենսեր կամ ալերգիաներ։ Հյուրի նշման մեջ գրված պիտակները, օրինակ՝ :վարսակի կաթ:, մնում են այդ հյուրի էջում և հաշվվում են Վերլուծությունում։",
              "Общие метки для любых гостей: VIP, инфлюенсер или аллергии. Метки из заметки о госте, например :овсяное молоко:, остаются у этого гостя и учитываются в аналитике.",
            )}
          </p>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="surface space-y-3 p-5">
              <h2 className="text-xl">
                {tr("Your guest labels", "Ձեր հյուրերի պիտակները", "Ваши метки гостей")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {tr(
                  "Manage statuses, dietary needs, preferences, occasions and incident labels. Add, edit or remove any label here; assign labels when editing a guest.",
                  "Կառավարեք կարգավիճակները, սննդային պահանջները, նախասիրությունները, առիթները և միջադեպերի պիտակները։ Այստեղ ավելացրեք, խմբագրեք կամ հեռացրեք ցանկացած պիտակ, իսկ հյուրի տվյալները խմբագրելիս նշանակեք դրանք։",
                  "Управляйте статусами, питанием, предпочтениями, поводами и метками инцидентов. Добавляйте, изменяйте или удаляйте любые метки здесь, назначайте их при редактировании гостя.",
                )}
              </p>
              {!visibleTags.length && (
                <p className="rounded-2xl bg-secondary p-4 text-sm">
                  {tr(
                    "No custom labels. Guest profiles and visit history still work.",
                    "Պիտակներ չկան։ Հյուրերի էջերը և այցելությունների պատմությունը շարունակում են գործել։",
                    "Своих меток нет. Профили и история визитов доступны.",
                  )}
                </p>
              )}
              <ul className="divide-y">
                {visibleTags.map((tag) => (
                  <li key={tag.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0 space-y-1">
                      <TagChip tag={tag} />
                      <span className="block text-xs text-muted-foreground">
                        {tl(TAG_CATEGORY_LABEL[tag.category])}
                      </span>
                    </div>
                    <span className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={tr(
                          `Edit ${pick(tag.name)}`,
                          `Խմբագրել ${pick(tag.name)}`,
                          `Изменить ${pick(tag.name)}`,
                        )}
                        onClick={() => {
                          setEditing(tag.id);
                          setName({ ...tag.name });
                          setColor(
                            tag.color === "green"
                              ? "blue"
                              : tag.color === "amber"
                                ? "neutral"
                                : tag.color,
                          );
                          setCategory(tag.category);
                        }}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={remove.isPending || save.isPending}
                        aria-label={tr(
                          `Remove ${pick(tag.name)}`,
                          `Հեռացնել ${pick(tag.name)}`,
                          `Удалить ${pick(tag.name)}`,
                        )}
                        onClick={async () => {
                          if (
                            await confirmDialog({
                              title: tr(
                                `Remove ${pick(tag.name)}?`,
                                `Հեռացնե՞լ ${pick(tag.name)}։`,
                                `Удалить ${pick(tag.name)}?`,
                              ),
                              description: tr(
                                "This removes the label from all guests at your restaurant. Their profiles, bookings and notes stay unchanged.",
                                "Պիտակը կհեռացվի ձեր բոլոր հյուրերից։ Էջերը, ամրագրումները և նշումները չեն փոխվի։",
                                "Метка будет удалена у всех гостей вашего ресторана. Профили, брони и заметки останутся.",
                              ),
                              danger: true,
                            })
                          )
                            remove.mutate(tag.id, {
                              onSuccess: () => {
                                if (editing === tag.id) clear();
                              },
                            });
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                {tr(
                  "Labels such as Regular or Late canceller are given by Tabla from booking history. Find them under Automatic by Tabla.",
                  "«Հավատարիմ հյուր» կամ «Հաճախ չեղարկում է» պիտակները Tabla-ն տալիս է ամրագրումների պատմությունից։ Դրանք գտեք «Ավտոմատ՝ Tabla-ից» բաժնում։",
                  "Метки вроде «Постоянный гость» или «Часто отменяет» назначает Tabla по истории броней. Они в разделе «Автоматически от Tabla».",
                )}
              </p>
            </section>
            <section className="surface space-y-4 p-5">
              <h2 className="text-xl">
                {editing
                  ? tr("Edit guest label", "Խմբագրել հյուրի պիտակը", "Изменить метку гостя")
                  : tr("Add guest label", "Ավելացնել հյուրի պիտակ", "Добавить метку гостя")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {tr(
                  "Enter a name in any language. Missing translations use that name.",
                  "Մուտքագրեք անունը որևէ լեզվով։ Չթարգմանված լեզուներում կօգտագործվի նույն անունը։",
                  "Введите название на любом языке. Для отсутствующих переводов используется это название.",
                )}
              </p>
              <TranslatedFields
                key={editing ?? "new"}
                id="status"
                label={tr("Label name", "Պիտակի անուն", "Название метки")}
                value={name}
                onChange={setName}
                maxLength={60}
              />
              <div>
                <Label htmlFor="label-category">{tr("Category", "Կատեգորիա", "Категория")}</Label>
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as GuestTag["category"])}
                >
                  <SelectTrigger id="label-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(["status", "dietary", "preference", "occasion", "incident"] as const).map(
                      (c) => (
                        <SelectItem key={c} value={c}>
                          {tl(TAG_CATEGORY_LABEL[c])}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium">
                  {tr("Label color", "Պիտակի գույն", "Цвет метки")}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {colors.map((option) => (
                    <Button
                      key={option.value}
                      variant="ghost"
                      size="sm"
                      aria-pressed={color === option.value}
                      onClick={() => setColor(option.value)}
                      className={`${option.style} hover:opacity-90 ${color === option.value ? "ring-2 ring-primary ring-offset-2" : ""}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-3 shrink-0 rounded-full ${option.dot}`}
                      />
                      {option.name}
                      {color === option.value && <Check aria-hidden="true" className="size-3.5" />}
                    </Button>
                  ))}
                </div>
                <TagChip
                  tag={{
                    id: "preview",
                    restaurantId: "",
                    category,
                    color,
                    name: {
                      am:
                        name.am.trim() ||
                        fallback ||
                        tr("Label preview", "Պիտակի նախադիտում", "Предпросмотр метки"),
                      en:
                        name.en.trim() ||
                        fallback ||
                        tr("Label preview", "Պիտակի նախադիտում", "Предпросмотр метки"),
                      ru:
                        name.ru.trim() ||
                        fallback ||
                        tr("Label preview", "Պիտակի նախադիտում", "Предпросмотр метки"),
                    },
                  }}
                />
              </fieldset>
              <div className="flex gap-2">
                <Button
                  variant="solid"
                  disabled={!fallback || save.isPending || remove.isPending}
                  onClick={() =>
                    save.mutate(
                      {
                        name: {
                          am: name.am.trim() || fallback,
                          en: name.en.trim() || fallback,
                          ru: name.ru.trim() || fallback,
                        },
                        color,
                        category,
                        guestId: null,
                      },
                      { onSuccess: clear },
                    )
                  }
                >
                  <Plus />
                  {editing
                    ? tr("Save label", "Պահպանել պիտակը", "Сохранить метку")
                    : tr("Add label", "Ավելացնել պիտակ", "Добавить метку")}
                </Button>
                {editing && (
                  <Button variant="ghost" onClick={clear}>
                    {tr("Cancel", "Չեղարկել", "Отмена")}
                  </Button>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
