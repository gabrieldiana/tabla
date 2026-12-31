# tabla — Restaurant Booking System + Guest CRM

**tabla** (lowercase wordmark, like lumea) is a tool for restaurant teams (owners, managers, hosts) to take reservations from every channel into one diary, run the floor during service, and own their guest data. No public marketplace: guests only reach a restaurant through that restaurant's own booking link or website widget. Same stack and conventions as Lumea, so you can export it and continue in VS Code with your own Supabase, Vercel and Resend.

The preview runs fully on a demo restaurant in Yerevan (tables, ~80 guests, two weeks of bookings), so you can click through everything before any backend exists.

## What you will be able to check

1. **Today (pre-shift briefing)** — covers per shift, arrivals timeline, alerts like "Armen S. — 8th visit, VIP, window seat, birthday today", allergies, large parties, unconfirmed bookings.
2. **Reservations** — Timeline (Gantt) view per table with drag-and-drop to move or swap tables, plus a list view with filters (status, channel, zone). "New booking" for phone calls: search the guest by name or phone, or create them on the spot.
3. **Floor view** — live plan of the room; tap a table to set status (Available, Seated, Mains, Bill dropped, Clearing), see time left, seat a walk-in, manage a waitlist.
4. **Floor plan editor** — drag-and-drop grid, optionally on top of an uploaded photo or drawing of the room: zones (Main hall, Terrace, VIP room, Non-smoking), tables with min/max seats and attributes (booth, high-top, wheelchair), and combinable tables (5 + 6 = 8-top).
5. **Guests (CRM)** — search by name and/or phone; profile with visits, no-shows, cancellations, last visit, spend (later from POS), tags (dietary, status, occasions), pinned notes, birthday/anniversary, full booking history, and channel preference. Add guests manually. One profile per phone number.
6. **Messages** — log of every confirmation and reminder sent to guests by WhatsApp, SMS or email, with delivery status and the guest's Confirm/Cancel reply. Guests book only through the restaurant's link or by calling; these channels send confirmations and reminders, they don't take booking requests.
7. **Automations** — birthday message N days before, win-back after N days without a visit, review request the morning after; each shows who would receive it. Sending stays off until your providers are connected.
8. **Analytics** — covers, no-show and cancellation rates, channel mix, repeat-guest rate, busiest slots; CSV export like Lumea.
9. **Settings** — restaurant profile in 3 languages, shifts (lunch/dinner), booking interval (15/30 min), turn times by party size, closed days, deposit rules (placeholder for Idram/Telcell/card), team members and roles, **reminder timeframe chosen by the restaurant** (e.g. 2h, 24h, or custom, plus optional second reminder), channels on/off, message templates per language, booking link + embed code, and **uploads**: logo and photos (shown on their booking page), menu as PDF or images (optional; shown to guests only if uploaded), existing guest list (spreadsheet import into the CRM, matched by phone), and a floor plan image to trace tables on.
10. **Guest booking page** (per restaurant, via its own link only) — restaurant logo and photos, menu if uploaded, pick date, party size and time, enter name + phone (no account), choose WhatsApp/SMS/email for confirmations; manage link to confirm or cancel.
11. **Platform console** (for you) — list of restaurants, create/suspend restaurants, view usage.

Everything is in Armenian, English and Russian with a language switch, Armenian by default.

## Look

White surfaces with deep green as the main colour (tableonline.fi feel), soft mint accents, warm amber only for alerts. Lumea's style carried over: pill-shaped buttons (outline-primary default, solid green for the main action), rounded soft-shadow cards, collapsible left sidebar in the portal, bottom navigation on phones/tablets for hosts. Illustrations in Lumea's style (soft hand-painted look, here in greens, cream and warm wood instead of pinks): generated table icons for each table type (round 2-top, square 4-top, long 6–8-top, booth, high-top, bar seat, sofa/lounge) used in the floor editor and floor view, plus empty-state and sign-in illustrations. The **tabla** wordmark sits in the sidebar, sign-in page and guest booking pages. Fonts: clean sans for text with Noto Sans Armenian, a refined serif for headings with Noto Serif Armenian.

## What gets prepared for your own Supabase (not connected)

- Full SQL migrations, numbered like Lumea's, ready for your Supabase project.
- Row-level security on every table, scoped per restaurant and per role.
- Booking rules enforced in the database (no double-booking of a table, including merged tables).
- Storage buckets and policies for logos, photos, menus and guest imports.
- Edge function stubs for sending WhatsApp, SMS and email (Resend) confirmations and reminders, a WhatsApp/SMS reply webhook for Confirm/Cancel, and a scheduled job script for reminders.
- `.env.example` with placeholders, and a README section "Connect your own backend" with step-by-step setup.

## Technical details

**Stack** — TanStack Start + React 19 + Tailwind v4 + shadcn/ui, TanStack Query, date-fns, zod, vitest. Same layout as Lumea: `src/routes`, `src/components`, `src/lib`, `drizzle/migrations/*.sql`, `supabase/functions`, `design/tokens.json` mirroring `styles.css`.

**Data layer** — `src/lib/data/` exposes one repository interface (reservations, guests, tables, settings, messages). Two adapters: `demo` (seeded data, persisted to localStorage, used when `VITE_SUPABASE_URL` is empty) and `supabase` (calls tables/RPCs from the migrations). Switching is automatic via env vars. Hand-written `types.ts` matching the schema; regenerate after connecting. The Supabase adapter is untested until your database exists.

**i18n** — `src/lib/i18n.tsx` with `t()` dictionary keys and `tr(en, am, ru)`, DB content in `*_am/_en/_ru` columns read via `pick()`, as in Lumea.

**Tables (public schema)**
```text
restaurants            name_am/en/ru, slug, timezone, contacts, logo, default_lang, suspended
restaurant_members     user_id, restaurant_id, role (owner | manager | host)
profiles, user_roles   staff accounts; platform_admin role for the console
zones, dining_tables   min/max seats, shape, x/y/w/h, rotation, attributes[], online_bookable
table_combinations     + table_combination_members (merge rules)
shifts                 weekdays, start/end, last seating, interval, max covers per slot
turn_time_rules        party size range -> minutes
special_days           closures / custom hours
guests                 restaurant_id + phone_e164 (unique), names, email, language,
                       birthday, anniversary, marketing consent, source
guest_tags, guest_tag_links, guest_notes
guest_stats (view)     visits, no-shows, cancellations, last visit, spend
reservations           guest_id, party_size, start/end, status (confirmed, seated,
                       completed, cancelled, no_show), source (online, phone, walk_in),
                       notify_channel (whatsapp | sms | email),
                       occasion, requests, deposit fields, manage_token
reservation_tables     reservation <-> table(s); exclusion constraint on time range
table_status_events    live floor status history
waitlist_entries
notification_settings  reminder_lead_minutes (default 1440), second reminder, channels,
                       require confirmation
message_templates      kind x channel x language
notification_outbox    scheduled sends (send_at, status, provider id, error)
message_replies        guest Confirm/Cancel replies from WhatsApp/SMS, linked to reservation
automations, automation_sends
media_uploads          kind: logo | photo | menu | floor_plan_image
guest_imports          spreadsheet import log (rows added, merged by phone, skipped)
payments               deposit placeholder (idram | telcell | card)
pos_orders             phase 2 placeholder (Syrve/iiko, R-Keeper)
reviews, activity_log
```

**Database functions** — `get_availability`, `create_reservation` (public; finds or creates the guest by phone, picks best single table then a combination, locks rows), `host_add_reservation`, `move_reservation`, `set_table_status`, `seat_walk_in`, `search_guests`, `upsert_guest`, `manage_reservation_by_token`, `import_guests`; trigger that enqueues confirmation + reminders using the restaurant's `reminder_lead_minutes`.

**Illustrations** — generated once as image files, stored as project assets, mapped per table shape in `src/lib/table-icons.ts`.

**Pure logic + tests** (`src/lib`, DOM-free, vitest): table assignment (single table, then combination), turn time by party size, slot generation with interval and last seating, reminder send time from lead time (skips if booking is sooner), phone normalisation and guest matching by phone only, guest status rules (regular, frequent no-show), guest-list import (phone normalisation, duplicate merge).

**AGENTS.md** — rules for the adapter switch, DB-enforced booking, i18n, phone-only guest matching.

## Build order

1. Scaffold app, theme, fonts, i18n, portal shell with sidebar and language switch; generate table icons and illustrations.
2. Demo data + data layer, pure logic with tests.
3. Floor plan editor, Floor view, Reservations timeline/list, New booking flow.
4. Guests CRM, Messages log, Today briefing.
5. Settings (incl. reminder timeframe, uploads, templates), Automations, Analytics.
6. Guest booking page + manage link, platform console.
7. SQL migrations, storage policies, edge function stubs, cron script, `.env.example`, README.
8. Click through every screen in the preview in all three languages.

## Optional ideas
- Taking booking requests by WhatsApp/SMS/email into an inbox.
- Reserve with Google and Instagram "Book" button integration.
- Phone app for hosts (Expo) reusing the same backend and tokens.
