import type {
  AutomationKind,
  FloorElementKind,
  SeatingMode,
  ReviewAspect,
  Channel,
  OutboxStatus,
  ReservationSource,
  ReservationStatus,
  Role,
  TableShape,
  TableStatus,
  TagCategory,
  TemplateKind,
} from "@/lib/domain/types";
import type { GuestBadge } from "@/lib/domain/guests";
import type { Tri } from "@/lib/i18n";

// Every label is [English, Armenian, Russian].

/** Walk-in or incident guest with no saved name, phone or profile. */
export const ANONYMOUS_GUEST_LABEL: Tri = ["Anonymous guest", "Անանուն հյուր", "Анонимный гость"];

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, Tri> = {
  confirmed: ["Confirmed", "Հաստատված", "Подтверждена"],
  seated: ["Seated", "Նստած", "Гости за столом"],
  completed: ["Completed", "Ավարտված", "Завершена"],
  cancelled: ["Cancelled", "Չեղարկված", "Отменена"],
  no_show: ["No-show", "Չներկայանալ", "Не пришли"],
};

export const TABLE_STATUS_LABEL: Record<TableStatus, Tri> = {
  available: ["Available", "Ազատ", "Свободен"],
  seated: ["Seated", "Նստած", "Гости сели"],
  mains: ["Main course", "Հիմնական ուտեստ", "Основное блюдо"],
  bill: ["Bill dropped", "Հաշիվը տրված է", "Счёт выдан"],
  clearing: ["Clearing", "Մաքրվում է", "Уборка"],
};

export const SOURCE_LABEL: Record<ReservationSource, Tri> = {
  online: ["Online", "Առցանց", "Онлайн"],
  phone: ["Phone", "Զանգ", "Звонок"],
  walk_in: ["Walk-in", "Առանց ամրագրման", "Без брони"],
};

export const CHANNEL_LABEL: Record<Channel, Tri> = {
  whatsapp: ["WhatsApp", "WhatsApp", "WhatsApp"],
  sms: ["SMS", "SMS", "SMS"],
  email: ["Email", "Էլ. փոստ", "Эл. почта"],
};

export const SHAPE_LABEL: Record<TableShape, Tri> = {
  round2: ["Round · 2", "Կլոր · 2", "Круглый · 2"],
  square4: ["Square · 4", "Քառակուսի · 4", "Квадратный · 4"],
  round6: ["Round · 6", "Կլոր · 6", "Круглый · 6"],
  long8: ["Long · 8", "Երկար · 8", "Длинный · 8"],
  booth: ["Booth", "Բազմոց-սեղան", "Диванная зона"],
  hightop: ["High-top", "Բարձր սեղան", "Высокий стол"],
  lounge: ["Lounge", "Լաունջ", "Лаунж"],
};

export const ELEMENT_LABEL: Record<FloorElementKind, Tri> = {
  wall: ["Wall", "Պատ", "Стена"],
  window: ["Window", "Պատուհան", "Окно"],
  door: ["Door", "Դուռ", "Дверь"],
  bar: ["Bar counter", "Բարի վահանակ", "Барная стойка"],
  terrace: ["Terrace border", "Տեռասի սահման", "Граница террасы"],
  pillar: ["Pillar", "Սյուն", "Колонна"],
  plant: ["Plant", "Բույս", "Растение"],
  stage: ["Stage", "Բեմ", "Сцена"],
  service: ["Kitchen / service", "Խոհանոց / սպասարկում", "Кухня / сервис"],
};

export const SEATING_MODE_LABEL: Record<
  SeatingMode,
  { title: Tri; level: Tri; who: Tri; how: Tri }
> = {
  covers: {
    level: ["Level 1", "Մակարդակ 1", "Уровень 1"],
    title: ["Seats only", "Միայն տեղեր", "Только места"],
    how: [
      "Tell Tabla your total seats and how many new guests you can welcome every 30 minutes. No tables to set up.",
      "Նշեք ընդհանուր տեղերը և քանի նոր հյուր կարող եք ընդունել յուրաքանչյուր 30 րոպեում։ Սեղաններ պետք չեն։",
      "Укажите общее число мест и сколько новых гостей вы принимаете каждые 30 минут. Столы не нужны.",
    ],
    who: [
      "Cafés, fast-casual, banquet halls, going live in 5 minutes",
      "Սրճարաններ, արագ սնունդ, բանկետային սրահներ, մեկնարկ 5 րոպեում",
      "Кафе, фаст-кэжуал, банкетные залы, запуск за 5 минут",
    ],
  },
  tables: {
    level: ["Level 2", "Մակարդակ 2", "Уровень 2"],
    title: ["Table list", "Սեղանների ցուցակ", "Список столов"],
    how: [
      "List your tables by zone with their seats. Exact table assignment, turn times and combinable tables — no drawing.",
      "Նշեք սեղաններն ըստ գոտիների և տեղերի։ Ճշգրիտ սեղաններ, զբաղվածության ժամ և միացվող սեղաններ՝ առանց գծագրի։",
      "Перечислите столы по зонам с местами. Точные столы, время посадки и объединение — без рисования.",
    ],
    who: ["", "", ""],
  },
  floor: {
    level: ["Level 3", "Մակարդակ 3", "Уровень 3"],
    title: ["Floor map", "Սրահի քարտեզ", "Карта зала"],
    how: [
      "Draw each room: walls, windows, bar, terrace borders, booths and exact table shapes. Hosts see the live map.",
      "Գծեք յուրաքանչյուր սրահ՝ պատեր, պատուհաններ, բար, տեռասի սահմաններ և սեղանների ձևեր։ Հոստեսները տեսնում են ուղիղ քարտեզը։",
      "Нарисуйте каждый зал: стены, окна, бар, границы террасы и формы столов. Хостес видят живую карту.",
    ],
    who: ["", "", ""],
  },
};

export const TABLE_ATTRIBUTES: Record<string, Tri> = {
  window: ["Window", "Պատուհանի մոտ", "У окна"],
  booth: ["Booth", "Բազմոց", "Диван"],
  high_top: ["High-top", "Բարձր", "Высокий"],
  wheelchair: ["Wheelchair accessible", "Հասանելի սայլակով", "Для колясок"],
  quiet: ["Quiet corner", "Հանգիստ անկյուն", "Тихий угол"],
  view: ["City view", "Քաղաքի տեսարան", "Вид на город"],
};

export const TAG_CATEGORY_LABEL: Record<TagCategory, Tri> = {
  incident: ["Incidents", "Միջադեպեր", "Инциденты"],
  status: ["Status", "Կարգավիճակ", "Статус"],
  dietary: ["Dietary & allergies", "Սննդային կարիքներ և ալերգիաներ", "Питание и аллергии"],
  preference: [
    "Seating & service preferences",
    "Նստատեղի և սպասարկման նախասիրություններ",
    "Предпочтения по посадке и обслуживанию",
  ],
  occasion: ["Occasions", "Առիթներ", "Поводы"],
};

export const BADGE_LABEL: Record<GuestBadge, Tri> = {
  at_risk: ["At risk", "Կորցնելու վտանգ", "Под риском ухода"],
  new: ["First-time visitor", "Առաջին այցի հյուր", "Первый визит"],
  loyal: ["Regular", "Մշտական հյուր", "Постоянный гость"],
  top_spender: ["High spender", "Բարձր ծախսով հյուր", "Высокий чек"],
  large_groups: ["Books large groups", "Մեծ խմբեր է ամրագրում", "Большие компании"],
  lapsed: ["Lapsed", "Վաղուց չի վերադարձել", "Неактивный гость"],
  frequent_canceller: ["Late canceller", "Ուշ է չեղարկում", "Поздно отменяет"],
  frequent_no_show: ["Frequent no-show", "Հաճախ չի ներկայանում", "Часто не приходит"],
};

export const TEMPLATE_KIND_LABEL: Record<TemplateKind, Tri> = {
  confirmation: ["Booking confirmation", "Ամրագրման հաստատում", "Подтверждение брони"],
  change: ["Booking changed", "Ամրագրման փոփոխություն", "Изменение брони"],
  reminder: ["Reminder", "Հիշեցում", "Напоминание"],
  cancellation: ["Cancellation", "Չեղարկում", "Отмена"],
  review: ["Review request", "Կարծիքի հարցում", "Просьба об отзыве"],
  birthday: ["Birthday", "Ծննդյան օր", "День рождения"],
  winback: ["We miss you", "Կարոտել ենք", "Мы скучаем"],
  waitlist_ready: [
    "Waitlist: table ready",
    "Սպասման ցուցակ․ սեղանը պատրաստ է",
    "Лист ожидания: стол готов",
  ],
};

export const OUTBOX_STATUS_LABEL: Record<OutboxStatus, Tri> = {
  scheduled: ["Scheduled", "Պլանավորված", "Запланировано"],
  sent: ["Sent", "Ուղարկված", "Отправлено"],
  delivered: ["Delivered", "Առաքված", "Доставлено"],
  failed: ["Failed", "Չհաջողվեց", "Ошибка"],
  skipped: ["Skipped", "Բաց թողնված", "Пропущено"],
};

export const AUTOMATION_LABEL: Record<AutomationKind, Tri> = {
  birthday: ["Birthday greeting", "Ծննդյան շնորհավորանք", "Поздравление с днём рождения"],
  winback: ["We miss you", "Կարոտել ենք", "Мы скучаем"],
  post_visit: ["Review after the visit", "Կարծիք այցից հետո", "Отзыв после визита"],
};

export const ROLE_LABEL: Record<Role, Tri> = {
  owner: ["Owner", "Սեփականատեր", "Владелец"],
  manager: ["Manager", "Մենեջեր", "Менеджер"],
  host: ["Host", "Հոստես", "Хостес"],
};

export const WEEKDAY_SHORT: readonly Tri[] = [
  ["Sun", "Կիր", "Вс"],
  ["Mon", "Երկ", "Пн"],
  ["Tue", "Երք", "Вт"],
  ["Wed", "Չրք", "Ср"],
  ["Thu", "Հնգ", "Чт"],
  ["Fri", "Ուրբ", "Пт"],
  ["Sat", "Շբթ", "Сб"],
];

export const OCCASIONS: Record<string, Tri> = {
  birthday: ["Birthday", "Ծննդյան օր", "День рождения"],
  anniversary: ["Anniversary", "Տարեդարձ", "Годовщина"],
  business: ["Business dinner", "Գործնական ընթրիք", "Деловой ужин"],
  date: ["Date night", "Ռոմանտիկ ընթրիք", "Свидание"],
  family: ["Family celebration", "Ընտանեկան տոն", "Семейный праздник"],
};

export const REVIEW_ASPECT_LABEL: Record<ReviewAspect, Tri> = {
  food: ["Food", "Ուտեստներ", "Кухня"],
  service: ["Service", "Սպասարկում", "Обслуживание"],
  ambience: ["Atmosphere", "Մթնոլորտ", "Атмосфера"],
};
