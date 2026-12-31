# Smarter analytics, predictions, guest waitlist, paid events and branches

All screens and messages in Armenian, English and Russian. Preview keeps running on demo data; every database change ships as numbered SQL after 0046 with matching checks. Messages and payments are prepared but not sent or charged until the owner connects WhatsApp/SMS and Idram/Telcell/card providers.

## 1. Analytics → Booking analytics: four new insights

- **Earnings per seat hour (RevPASH):** a table × time-slot heat map showing what each seat-hour earned, which slots sit empty, and "small party on a big table" cases (e.g. 2 guests on a 4-top), with the seats lost to that.
- **Booking sources:** where bookings come from (Instagram, Google Maps, Facebook, website, other link, phone, walk-in) with bookings, guests and no-show rate per source. Restaurants get ready-made links per source to copy, e.g. their booking link tagged for Instagram.
- **Turn-time reality check:** configured visit length vs actual average stay by weekday and time band (e.g. Friday evening: set 90 min, actual 130 min), with a one-click jump to the visit-length settings. Uses the visit times recorded since the last update; shows "not enough visits yet" below 5 visits.
- All cards follow the page's date range and offer CSV export.

## 2. Analytics → Customer analysis: labels vs ratings and spending

- For each label, the average review rating and average check, compared with the restaurant average, for the selected period.
- The same view by zone ("Terrace 4.9★, Main hall 3.8★") with the most common words in that zone's low reviews (e.g. noise, waiting).
- Shows only groups with enough reviews to mean something (minimum 3).

## 3. New Advanced analytics section (predictions)

- **No-show risk:** every upcoming booking gets a quiet Low / Medium / High badge in the booking list, timeline and booking panel, based on the guest's no-show/late-cancel history, how far ahead they booked, party size and forecast weather. Hovering shows the reasons. Restaurants choose the High-risk action in Settings: off, extra reminder, request reconfirmation, or request a deposit. Default is off; ordinary bookings never require reconfirmation. A risk badge alone does not cancel a booking or change its confirmed status. Deposit requests remain unavailable until a payment provider is connected; reminder and reconfirmation delivery waits for messaging setup.
- **Demand and staffing forecast:** for the next 14 days, expected guests per day and per 2-hour block compared with a normal day ("Friday +22%"), from recent pacing, bookings already made and weather. Restaurants set "guests one waiter can handle", and the forecast suggests extra staff for the rush window.
- **Lapsed regulars:** a list of regulars past their own usual gap ("Armen usually comes every 14 days; it's been 21"), with a one-tap personalised "We miss you" WhatsApp message that staff can edit before sending. Works alongside the existing 60/90-day win-back automation.
- Predictions are calculated from the restaurant's own data, so the forecasts need no AI credits; AI only optionally polishes the "We miss you" wording.

## 4. Waitlist: guests join from their phone

- On the restaurant's booking page, when the chosen time is full, guests can **Join the waitlist** with name, phone, party size and preferred zone.
- They get a private page with their place in line and estimated wait, updated live, and can leave the line.
- The "table ready" SMS/WhatsApp goes out as soon as a host marks a fitting table **Clearing** (not only once it is fully free). Hosts still seat them by hand.
- Estimated wait comes from the queue ahead and actual visit lengths.

## 5. Reviews: reputation shield

- Keep a private manager follow-up and alert for 1–3 star reviews. The current public-review eligibility helper accepts only 5 stars.
- Change: show those buttons for **4 and 5 stars**.

## 6. Events: deposits, pre-orders and ticketed evenings

- **Group deposit and pre-order link:** for a large booking or event, hosts create one link where the organiser pays a deposit (Idram, Telcell or card) and picks shared starters and wines. Staff see Paid / Unpaid and the pre-order list on the booking.
- A simple **pre-order menu** in Settings (item, category, price, available yes/no), separate from the uploaded menu files.
- **Ticketed / minimum-spend evenings:** restaurants publish an evening (jazz, wine tasting, DJ) with seat options such as "Table near the stage: 15,000 AMD minimum spend per person" or a ticket price and number of seats. Guests book it from the booking page; sold-out options close automatically.
- Deposit rules per event: amount per guest or fixed, refund deadline. Cancelling before the deadline marks the deposit for refund.

## 7. Branches and restaurant groups

- A group can hold several venues or branches of the same restaurant, each with its own control panel (tables, hours, staff, settings, booking link).
- Guests are recognised across the group by phone number: one shared guest list with bookings and visit history from every branch, and a "VIP at Areni Wine Bar — first visit here" badge. The owner decides per group whether staff notes, labels and incidents are shared, with a separate switch for each category. These categories stay private to their originating branch unless enabled; shared records show which branch created them.
- Owners can switch between branches from the top bar and see group-wide totals in Analytics. Staff can operate only branches they belong to; cross-branch guest information is limited to the categories the group owner permits, never private branch settings or unrelated records.
- Demo data gets a second Areni House branch to show this.

## Build order

```text
1 Booking sources + turn-time check
2 RevPASH + label/zone correlations
3 4–5 star prompt + guest waitlist with Clearing ping
4 Advanced analytics: risk badge, forecast, lapsed regulars
5 Events: pre-order menu, deposits, ticketed evenings
6 Branches and group guest list        (largest change)
```

## Technical details

- **Sources:** extend booking source with an `entry_channel` (instagram, google_maps, facebook, website, other, phone, walk_in), set from a `?src=` parameter on `/b/$slug`; existing `source` keeps meaning online/phone/walk-in. Analytics in `src/lib/domain/analytics.ts`.
- **RevPASH:** revenue from recorded `spendAmd` (staff-entered until POS is connected); unknown spend is shown as "no spend recorded", not zero. Seat-hours from opening hours × table seats; new `src/lib/domain/revpash.ts`.
- **Correlations:** `src/lib/domain/label-insights.ts` joins labels/zones to reviews and spend; minimum-sample rule tested.
- **Risk score:** `src/lib/domain/no-show-risk.ts`, a transparent points model (history, lead time, party size, weather) with tested thresholds; restaurant-configurable high-risk action (off by default), with tests for each action and provider availability; weather from Open-Meteo (free, no key), fetched server-side and cached per restaurant/day, with a no-weather fallback.
- **Forecast:** `src/lib/domain/forecast.ts`, weekday baseline from the last 8 weeks × current pacing × weather factor; `guestsPerWaiter` booking setting.
- **Lapsed regulars:** per-guest median visit gap; alert when the current gap exceeds 1.5× the median and there are at least 3 visits; message logged in Messages with a new type.
- **Waitlist:** public token functions `join_public_waitlist`, `get_public_waitlist_entry`, `leave_public_waitlist`; guest route `/w/$token`; the table-ready trigger and `tableFreeFor` accept `clearing`; both demo and SQL paths updated together.
- **Reviews:** `publicReviewEligible` → rating ≥ 4.
- **Events/payments:** tables `menu_items`, `payment_requests` (provider idram/telcell/card, status pending/paid/refund_due/refunded, provider ref placeholder), `pre_orders`, `event_offers` (ticket or min-spend, price, capacity); payment link route `/p/$token`; provider calls stubbed behind an adapter until keys exist; webhook routes verify signatures when added.
- **Branches:** `restaurant_groups`, `restaurants.group_id`; group guest identity `group_guests` keyed by normalized phone linking per-branch guest rows; group-level sharing switches for notes, labels and incidents; membership-checked RPCs enforce both branch access and the owner’s sharing policy; disabling a category removes cross-branch visibility without deleting the original records; HQ can create groups. Test each category enabled/disabled and isolation between unrelated groups.
- Migrations 0047+ with `database/tests/` checks; `database-coverage.test.ts` must stay green; unit tests for every new rule; Playwright checks in all three languages including phone layout.

## Optional ideas

- POS connection so seat-hour earnings use real bills instead of staff-entered spend.
- Automatic deposit request for parties above a chosen size.
