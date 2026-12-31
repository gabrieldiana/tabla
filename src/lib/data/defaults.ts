import type { L10n, MessageTemplate, RestaurantSettings } from "@/lib/domain/types";

const l = (en: string, am: string, ru: string): L10n => ({ en, am, ru });

export const DEFAULT_TEMPLATES: MessageTemplate[] = [
  {
    kind: "confirmation",
    body: l(
      "Hi {name}! Your table at {restaurant} is booked for {date} at {time}, {party} guests. Manage your booking: {link}",
      "Բարև, {name}։ Ձեր սեղանը {restaurant}-ում ամրագրված է {date}, ժամը {time}, {party} հյուր։ Կառավարել ամրագրումը՝ {link}",
      "Здравствуйте, {name}! Ваш стол в {restaurant} забронирован на {date} в {time}, гостей: {party}. Управление бронью: {link}",
    ),
  },
  {
    kind: "change",
    body: l(
      "Your booking at {restaurant} has changed: {date} at {time}, {party} guests. Manage your booking: {link}",
      "Ձեր ամրագրումը {restaurant}-ում փոփոխվել է՝ {date}, ժամը {time}, {party} հյուր։ Կառավարել ամրագրումը՝ {link}",
      "Ваша бронь в {restaurant} изменена: {date} в {time}, гостей: {party}. Управление бронью: {link}",
    ),
  },
  {
    kind: "reminder",
    body: l(
      "Reminder: {restaurant} is expecting you {date} at {time} ({party} guests). Tap to confirm or cancel: {link}",
      "Հիշեցում․ {restaurant}-ը սպասում է Ձեզ {date}, ժամը {time} ({party} հյուր)։ Հաստատել կամ չեղարկել՝ {link}",
      "Напоминание: {restaurant} ждёт вас {date} в {time} (гостей: {party}). Подтвердить или отменить: {link}",
    ),
  },
  {
    kind: "cancellation",
    body: l(
      "Your booking at {restaurant} on {date} at {time} has been cancelled. We hope to see you another time!",
      "Ձեր ամրագրումը {restaurant}-ում {date}, ժամը {time}, չեղարկված է։ Սպասում ենք Ձեզ այլ անգամ։",
      "Ваша бронь в {restaurant} на {date} в {time} отменена. Будем рады видеть вас в другой раз!",
    ),
  },
  {
    kind: "review",
    body: l(
      "Thank you for dining with us, {name}! How was your evening at {restaurant}? {link}",
      "Շնորհակալություն այցի համար, {name}։ Ինչպե՞ս անցավ Ձեր երեկոն {restaurant}-ում։ {link}",
      "Спасибо, что были у нас, {name}! Как прошёл ваш вечер в {restaurant}? {link}",
    ),
  },
  {
    kind: "birthday",
    body: l(
      "Happy upcoming birthday, {name}! Celebrate at {restaurant} and enjoy a complimentary dessert on us. Book: {link}",
      "Շնորհավորում ենք մոտալուտ ծննդյան օրվա առթիվ, {name}։ Նշեք այն {restaurant}-ում, իսկ աղանդերը մեզանից է։ Ամրագրել՝ {link}",
      "С наступающим днём рождения, {name}! Отпразднуйте в {restaurant} — десерт за наш счёт. Забронировать: {link}",
    ),
  },
  {
    kind: "winback",
    body: l(
      "We miss you, {name}! Come back to {restaurant} this month — the first glass of wine is on us. Book: {link}",
      "Կարոտել ենք Ձեզ, {name}։ Այցելեք {restaurant} այս ամիս՝ առաջին բաժակ գինին մեզանից է։ Ամրագրել՝ {link}",
      "Мы скучаем, {name}! Приходите в {restaurant} в этом месяце — первый бокал вина за наш счёт. Забронировать: {link}",
    ),
  },
  {
    kind: "waitlist_ready",
    body: l(
      "Hi {name}! Your table for {party} at {restaurant} is ready. Please come to the host stand within 10 minutes.",
      "Բարև, {name}։ Ձեր սեղանը {party} անձի համար {restaurant}-ում պատրաստ է։ Խնդրում ենք մոտենալ ընդունարան 10 րոպեի ընթացքում։",
      "Здравствуйте, {name}! Ваш стол на {party} в {restaurant} готов. Пожалуйста, подойдите к хостес в течение 10 минут.",
    ),
  },
];

/** Settings a newly created restaurant starts with. */
export function defaultSettings(restaurantId: string): RestaurantSettings {
  const every = [0, 1, 2, 3, 4, 5, 6];
  return {
    shifts: [
      {
        id: `${restaurantId}-opening-hours`,
        restaurantId,
        name: l("Opening hours", "Աշխատանքային ժամեր", "Часы работы"),
        weekdays: every,
        start: "12:00",
        end: "23:30",
        lastSeating: "22:00",
        intervalMinutes: 15,
        maxCoversPerSlot: null,
      },
    ],
    specialDays: [],
    booking: {
      maxPartyOnline: 8,
      bookingWindowDays: 60,
      minNoticeMinutes: 60,
      defaultTurnMinutes: 120,
      turnTimes: [
        { minParty: 1, maxParty: 2, minutes: 90 },
        { minParty: 3, maxParty: 4, minutes: 120 },
        { minParty: 5, maxParty: 8, minutes: 150 },
        { minParty: 9, maxParty: 30, minutes: 180 },
      ],
      depositEnabled: false,
      depositFromParty: 10,
      depositPerGuestAmd: 5000,
      depositProvider: "idram",
    },
    notifications: {
      reminderLeadMinutes: 1440,
      secondReminderLeadMinutes: 120,
      channels: { whatsapp: true, sms: true, email: true },
      sendConfirmation: true,
      askToConfirm: true,
    },
    templates: DEFAULT_TEMPLATES,
    automations: [
      { kind: "birthday", enabled: true, days: 14 },
      { kind: "winback", enabled: true, days: 60 },
      { kind: "post_visit", enabled: true, days: 1 },
    ],
    team: [],
    imports: [],
  };
}
