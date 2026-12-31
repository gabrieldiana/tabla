# tabla CRM upgrade: labels, segments, reviews, incidents, retention workflows

Built from your CRM feature list. Everything works on demo data in the preview, in Armenian, English and Russian. Messages stay switched off until your own WhatsApp, SMS and email providers are connected; screens show who would get each message.

## 1. Guest labels, reorganised to match the suggestion

- Label groups in Settings → Guest labels become: **Status**, **Dietary & allergies**, **Seating & service preferences**, **Occasions**, and a new **Incidents** group.
- Sample labels: Nut allergy, Vegan, Gluten-free · Prefers terrace, Window table, Loves dry Areni wine · VIP, Influencer · Bad food, Allergy missed, In-person complaint, Long wait.
- Labels tabla assigns automatically are renamed and retuned to match the segments (all thresholds stay editable, never below 2 repeats):
  - **First-time visitor**: no completed visit yet
  - **Regular**: 3+ visits in the last 60 days
  - **At risk**: a regular with no visit for 60 days and nothing booked
  - **Lapsed**: a regular with no visit for 90+ days
  - **High spender**: top 10% by **average check** (instead of total spend)
  - **Frequent no-show** and **Late canceller** (cancels within 24 hours of the booking, adjustable)
  - **Large groups** stays

## 2. Dynamic segments on Guests

- The filter row on Guests becomes live segments with counts: First-time, Regulars, At risk, Lapsed, High spenders, No-show / late-cancel risk, Birthdays this month, Anniversaries this month.
- The same segments are the audiences for Automations, so campaigns update as behaviour changes.

## 3. 360° guest profile

- Adds typical party size, cancellation rate and no-show rate next to visits, last visit and spend.
- Adds an **Incidents** block and a **Possible duplicates** card: profiles sharing an email or the same full name are suggested only; staff choose **Merge**, which moves bookings, notes, labels, reviews and incidents into one profile. Phone stays the identity; nothing merges automatically.

## 4. Pre-shift briefing (Today)

- "About today's guests" also flags guests with past incidents or low reviews, alongside VIPs, allergies, birthdays, anniversaries and first-timers.
- A **Print briefing** button gives a clean one-page sheet for the shift.

## 5. Reviews: Actions and Analytics

Reviews gets three tabs: **Reviews** · **Actions** · **Analytics**. The date filter applies to all three.

- **Actions (low-review alerts)**: every 1–3★ review instantly creates a follow-up: To do → Contacted → Resolved, with a note and who handled it, plus **Log as incident**. A bell in the top bar shows unread alerts. Settings chooses the star threshold, which roles get alerts, and whether the team also gets an email/WhatsApp alert (off until providers are connected).
- **Analytics (like Lumea)**: rating trend per week, highest- and lowest-rated zones and tables, food / service / atmosphere averages over time, share of low reviews by weekday and time of day, and most common review words across all three languages with filler words removed.
- **Public review routing**: Settings gets Google Maps and TripAdvisor links. After a 5★ review, the guest's thank-you screen offers buttons to post publicly. Lower ratings never see them.

## 6. Incidents (new left-menu item, right after Reviews)

- An incident is logged automatically whenever a host adds an Incidents-group label: in a guest note with `:label:`, on the profile, or from the booking panel. It can also come from **Log incident** on a booking, a profile or a low review.
- Each incident keeps the guest, visit and table (when known), type, description, severity (low / medium / high), status (open / resolved), resolution note and the staff member.
- The page shows counts by type and status, a date filter and a list filtered by open/resolved and type. Open incidents also appear on the guest profile and in the pre-shift briefing.

## 7. Automations: retention & marketing workflows

Ready-made workflows, each with an on/off switch, timing, channel (guest's preferred, WhatsApp, SMS or email), three-language text with AI translation, and "who would receive this today":

- **Thank you & feedback**: a few hours after the meal (default 3 h), with the private review link
- **Birthday offer** and **Anniversary offer**: 7–14 days before, with the booking link and a perk you write (e.g. complimentary dessert)
- **Win-back**: two steps at 60 and 90 days for regulars who went quiet
- **Event invitations**: one-off campaigns (e.g. wine tasting, live music) with event date, audience by interest labels and/or segments, schedule and preview count
- Only guests who agreed to offers get marketing messages. Your own custom notifications stay below these.

## Not in this round

- POS connection: spend stays as estimates until a POS is connected. Favourite dishes and drinks need it too.

## Technical details

- Domain modules in `src/lib/domain/`: `segments.ts`, `incidents.ts`, `review-actions.ts`, `review-analytics.ts` (Lumea-style word counts and rankings, now by zone and table), `campaigns.ts`, `guest-merge.ts`; extend `auto-labels.ts`, `automations.ts`, `types.ts` (`TagCategory` adds `incident`; `Reservation.cancelledAt`; `Restaurant.publicReviewLinks`).
- Repository + both adapters: `listIncidents/saveIncident/resolveIncident`, `listReviewActions/updateReviewAction`, `listCampaigns/saveCampaign`, `mergeGuests`, `findDuplicates`; demo seed gains incidents, low-review actions, campaigns and labels in the new groups.
- UI: `src/components/incidents/`, `src/components/reviews/` (Actions, Analytics), `src/components/automations/`, `/incidents` route, nav entry after Reviews, notification bell in `PortalShell`, review routing on `/r/$token`.
- Migrations 0030–0035: incident tag category + `incidents` table with RLS and a trigger that logs an incident when an incident-group label is attached; `review_actions` + trigger on low reviews (threshold from settings) and team alert outbox rows; `reservations.cancelled_at` set by trigger; updated `guest_stats` view (average check rank, 60-day regular window, at-risk/lapsed, late cancels) kept in step with the TypeScript defaults; `campaigns` table and win-back steps; `merge_guests()` RPC; public review link columns. Matching tests in `database/tests/`.
- Vitest: segment thresholds at their boundaries, late-cancel window, average-check ranking, incident creation from labels, low-review action threshold, 5★-only routing, birthday/anniversary 7–14-day windows, win-back 60/90 steps, event audience by labels and consent, merge moving every record.
- Playwright check of every new screen in am/en/ru at desktop and phone width.