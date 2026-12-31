# Tabla WhatsApp templates

Tabla sends from the **Lumea WhatsApp number** for now, so guests see "Lumea" as the sender.
Every body names Tabla. Meta has no Armenian templates: Armenian-language guests get the English one.

All five are submitted in **English (`en`)** and **Russian (`ru`)** to the Lumea WhatsApp
Business account and were **In review** at submission. Check WhatsApp Manager → Message
templates for approval, and that Meta has not changed a category.

| Template | Category | When |
|---|---|---|
| `tabla_booking_confirmation` | Utility | Booking made (online or by the host) |
| `tabla_booking_changed` | Utility | Time or party size changed |
| `tabla_booking_cancelled` | Utility | Booking cancelled |
| `tabla_booking_reminder` | Utility | N hours before, chosen by the restaurant (Settings → Messages); the text names no number of hours |
| `tabla_otp` | Authentication, copy code button, 5-minute expiry | Guest sign-in and restaurant owner phone verification |

Parameters: `{{1}}` restaurant, `{{2}}` date, `{{3}}` time (restaurant's time zone), `{{4}}` party size, `{{5}}` link.

Sample values for Meta review: `Areni House`, `20/11/2026`, `19:00`, `4`, `https://example.com/m/abc123`.

## tabla_booking_confirmation

```text
Your table is booked with Tabla.

Restaurant: {{1}}
Date: {{2}}
Time: {{3}}
Guests: {{4}}

Manage your booking: {{5}}

See you soon!
```

```text
Ваш стол забронирован через Tabla.

Ресторан: {{1}}
Дата: {{2}}
Время: {{3}}
Гостей: {{4}}

Управление бронью: {{5}}

До встречи!
```

## tabla_booking_changed

```text
Your Tabla booking has been updated.

Restaurant: {{1}}
Date: {{2}}
Time: {{3}}
Guests: {{4}}

Manage your booking: {{5}}

See you soon!
```

```text
Ваша бронь в Tabla изменена.

Ресторан: {{1}}
Дата: {{2}}
Время: {{3}}
Гостей: {{4}}

Управление бронью: {{5}}

До встречи!
```

## tabla_booking_cancelled

No rebooking link: Meta classifies rebooking wording as Marketing.

```text
Your Tabla booking has been cancelled.

Restaurant: {{1}}
Date: {{2}}
Time: {{3}}
Guests: {{4}}

Thank you for using Tabla.
```

```text
Ваша бронь в Tabla отменена.

Ресторан: {{1}}
Дата: {{2}}
Время: {{3}}
Гостей: {{4}}

Спасибо, что пользуетесь Tabla.
```

## tabla_booking_reminder

```text
A reminder of your upcoming table booked with Tabla.

Restaurant: {{1}}
Date: {{2}}
Time: {{3}}
Guests: {{4}}

Confirm or cancel: {{5}}

See you soon!
```

```text
Напоминаем о вашей брони через Tabla.

Ресторан: {{1}}
Дата: {{2}}
Время: {{3}}
Гостей: {{4}}

Подтвердить или отменить: {{5}}

До встречи!
```

## tabla_otp

Meta writes the Authentication text itself ("{{1}} is your verification code…"), with the
security recommendation and a copy code button. Nothing to type.

## Switching delivery on

1. Templates approved in both languages.
2. Edge function `supabase/functions/whatsapp` deployed with **Verify JWT off** and secrets
   `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (same values as Lumea), `WHATSAPP_SITE_URL`
   (the public app address; links must open for guests, so localhost is not enough) and
   `SEND_SMS_HOOK_SECRET`.
3. Codes: Supabase → Authentication → Hooks → Send SMS → HTTPS
   `https://lzcokwkxlyeopvnpyapz.supabase.co/functions/v1/whatsapp`; generate the secret there and
   save it as `SEND_SMS_HOOK_SECRET`. Enable Authentication → Sign In / Providers → Phone.
   Then set `VITE_PHONE_OTP=true` to ask restaurant owners to verify their phone at registration.
4. Booking messages: `update public.whatsapp_delivery set enabled_from = now();`
   Only messages queued after that moment are sent, so old or demo rows never go out.
