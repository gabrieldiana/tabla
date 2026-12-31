import { Info, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useI18n } from "@/lib/i18n";

/** Shared explanation of label origins, available by click or keyboard. */
export function LabelGuide() {
  const { tr } = useI18n();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={tr("About guest labels", "Հյուրերի պիտակների մասին", "О метках гостей")}
        >
          <Info aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={tr(
          "Three types of guest labels",
          "Հյուրերի պիտակների երեք տեսակ",
          "Три типа меток гостей",
        )}
        className="max-h-[min(32rem,var(--radix-popover-content-available-height))] w-96 max-w-[calc(100vw-2rem)] space-y-4 overflow-y-auto"
      >
        <h2 className="text-lg">
          {tr(
            "Three types of guest labels",
            "Հյուրերի պիտակների երեք տեսակ",
            "Три типа меток гостей",
          )}
        </h2>
        <div className="space-y-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
            <Sparkles aria-hidden="true" className="size-3" />
            {tr("Behavioural · by Tabla", "Վարքագծային · Tabla-ից", "Поведенческие · от Tabla")}
          </span>
          <p className="text-sm text-muted-foreground">
            {tr(
              "Tabla assigns these automatically from booking and visit history, such as Regular or Late canceller. Repeated-behaviour labels require a pattern, not a single incident. They use Tabla green and a sparkle. Adjust the rules in Automatic by Tabla.",
              "Tabla-ն դրանք նշանակում է ավտոմատ՝ ամրագրումների և այցերի պատմությունից, օրինակ՝ «Մշտական հյուր» կամ «Ուշ է չեղարկում»։ Կրկնվող վարքագծի պիտակները պահանջում են օրինաչափություն, ոչ թե մեկ դեպք։ Դրանք Tabla-ի կանաչ գույնով են և փայլի նշանով։ Կանոնները փոխեք «Ավտոմատ՝ Tabla-ից» բաժնում։",
              "Tabla назначает их автоматически по истории броней и визитов, например «Постоянный гость» или «Поздно отменяет». Метки повторяющегося поведения требуют закономерности, а не одного случая. Они зелёные, в цвете Tabla, со значком искры. Правила меняются в разделе «Автоматически от Tabla».",
            )}
          </p>
        </div>
        <div className="space-y-2">
          <span className="inline-flex rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-semibold text-info">
            {tr(
              "Generic · restaurant-wide",
              "Ընդհանուր · ռեստորանի համար",
              "Общие · для ресторана",
            )}
          </span>
          <p className="text-sm text-muted-foreground">
            {tr(
              "Your restaurant creates these in Settings and staff assign them to guests, such as VIP, influencer or allergies. Choose their colors in Settings; Tabla green and amber are reserved for the other two types.",
              "Ռեստորանը դրանք ստեղծում է Կարգավորումներում, իսկ աշխատակիցները նշանակում են հյուրերին՝ օրինակ VIP, ինֆլուենսեր կամ ալերգիաներ։ Գույներն ընտրեք Կարգավորումներում․ Tabla-ի կանաչը և սաթագույնը նախատեսված են մյուս երկու տեսակների համար։",
              "Ресторан создаёт их в настройках, а сотрудники назначают гостям: например VIP, инфлюенсер или аллергии. Цвета выбираются в настройках; зелёный Tabla и янтарный зарезервированы для двух других типов.",
            )}
          </p>
        </div>
        <div className="space-y-2">
          <span className="inline-flex rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-foreground">
            {tr("Custom · from notes", "Հատուկ · նշումներից", "Особые · из заметок")}
          </span>
          <p className="text-sm text-muted-foreground">
            {tr(
              "Type :oat milk: in a guest note and save it to create and assign a custom label. New note labels are always amber, even when shared restaurant-wide. All three types are counted in Guest labels analytics.",
              "Հյուրի նշման մեջ գրեք :վարսակի կաթ: և պահպանեք՝ հատուկ պիտակ ստեղծելու ու նշանակելու համար։ Նոր նշման պիտակները միշտ սաթագույն են, նույնիսկ երբ ընդհանուր են ռեստորանի համար։ Բոլոր երեք տեսակները հաշվվում են հյուրերի պիտակների վերլուծությունում։",
              "Напишите :овсяное молоко: в заметке о госте и сохраните, чтобы создать и назначить особую метку. Новые метки из заметок всегда янтарные, даже если доступны всему ресторану. Все три типа учитываются в аналитике меток гостей.",
            )}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
