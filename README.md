# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS

## Custom guest notifications (own infrastructure)

The Automations page lets restaurant managers create multiple rules with their own
name, trigger, delay, channel and Armenian/English/Russian text. The preview stores
rules in demo data and shows eligible messages; it never sends or runs a scheduler.
Apply `database/migrations/0016_custom_guest_notifications.sql` to your own database
with the preceding migrations. It adds manager-only rule writes and the trusted
`queue_custom_guest_notifications(timestamptz)` queue function. Invoke that function
from your own trusted worker once your provider delivery is connected. No schedule
is installed or enabled by this change. Set `app.public_url` to your real site.

Before-booking delays are measured from the booking start; completed-visit delays
from the visit end. Cancelled/no-show bookings are excluded. Occasion messages
use the restaurant's local date and chosen clock time. Return-visit rules require
2+ visits and no upcoming booking, firing on the exact day threshold once per
absence. Occasions and return-visit messages always require marketing consent.
Channel availability and guest contact details are checked. Sends are deduplicated
per rule, guest and booking/occasion/absence. Pausing, changing or deleting a rule
cancels unsent messages; already queued events are not resent. Your delivery worker
must recheck current consent, channel availability, rule state, reservation status
and timing before calling a provider; process only scheduled outbox rows, not skipped
rows. Missed days are not backfilled, and preview counts include messages eligible
at any time today rather than only those due now. Queueing and actual delivery are
separate: connecting a database alone does not activate delivery.

## Guest reviews and optional guest accounts (own infrastructure)

- After a visit is marked completed, `database/migrations/0017_guest_reviews_and_accounts.sql` queues one review request in `notification_outbox`, on the channel the booking used (WhatsApp, SMS or email). Timing comes from the restaurant's "Review after the visit" automation: 0 days = 2 hours after the visit, N days = 10:00 restaurant time. Your sender delivers it like other outbox messages.
- The message links to `/r/<token>`. Only a hash of the token is stored; it allows one review of that visit for 30 days and nothing else. Reviews are private to the restaurant team.
- Guest accounts are optional. Turn on **Authentication → Providers → Phone** in your Supabase project with an SMS provider (Twilio can also send the code by WhatsApp). The app calls `signInWithOtp` / `verifyOtp`, then `ensure_guest_account()`; bookings are matched by the verified phone number.
- Check it on a scratch database: run the migrations, then `database/tests/guest_reviews.sql`.


## Seating levels and AI room plans (own infrastructure)

- **Seating setup** offers three levels: **Seats only** (total seats and new guests per 15/30/60-minute pacing window), **Table list** (zones, table seat ranges and combinations, no drawing), or **Floor map** (drag, resize, duplicate, snap, undo/redo, zoom/pan, walls, windows, doors, bar, terrace, pillars, plants, stage and service areas). Switching levels preserves the tables.
- The live Floor uses a seat counter, table cards or the visual map. Seats-only reservations have no table IDs; the Reservations list and details keep them visible. If you later switch back to tables, they are also shown above the timeline rather than disappearing.
- Apply all numbered migrations, including `database/migrations/0018_seating_levels_and_room_elements.sql`. Run `database/tests/seating_levels.sql` on a scratch copy: it checks public and host bookings, pacing, capacity, reopening cancelled visits, private room elements and switching levels. Cover-based writes lock the settings row to avoid overselling the last seats; hosts can exceed the arrival pacing limit, never the total seats. Table-list and floor-map modes use the same table assignment and combination rules.
- **Create with AI** accepts a photo or drawing of one room. Images are resized in the browser before the server function sends them to the Lovable AI Gateway with `@lovable.dev/ai-gateway`. The generated layout is a suggestion, not a measured architectural plan: review table counts, seats, entrances and paths, choose replace/add for that zone, then Save changes.
- AI uses the server-side `LOVABLE_API_KEY`. After export, set that secret on your server; never give it a `VITE_` prefix. For staff checks, set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` server-side to the same project as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. When configured, the AI function verifies the bearer session and requires an owner/manager membership. With no Supabase configured, the preview is a public demo and AI is available without a real account.
- Uploads continue through the existing repository Storage upload when your own Supabase is connected; the demo stores them in the browser. No Lovable Cloud setup was enabled.

## tabla HQ (own infrastructure)

HQ is reserved for accounts with `platform_admin` in `public.user_roles`. Restaurant `owner`, `manager`, and `host` roles never grant HQ access. Open `/hq` for the separate tabla-admin sign-in. The restaurant demo signs in without platform privileges; `/hq` has a clearly labelled separate synthetic admin demo only when the demo adapter is in use. There is no production demo bypass.

Apply migration `0019_tabla_hq.sql` after the earlier numbered migrations. It adds private support settings, admin activity, pricing plans and restaurant subscriptions, plus guarded HQ RPCs with explicit platform-role checks. Anonymous execution is revoked. Restaurant owners cannot change the suspension flag even through a direct table update. The HQ RPCs provide actual per-restaurant counts in the connected adapter, not zero placeholders. Run `database/tests/hq.sql` on a scratch database to verify role enforcement, settings, audit records, plans and suspension protection.

To grant the first admin after export, use your trusted database administration tool to add the existing authenticated user's UUID to `public.user_roles` with role `platform_admin`. Do not alter `auth.users` or place admin checks in profile fields, browser storage, or email-name matching. Only your trusted operator grants this role; no restaurant UI can do it.

Pricing starts empty; enter your real plan names, AMD prices and monthly/yearly intervals in HQ. Subscriptions are tracked manually; no charges are created. Revenue is an explicitly labelled monthly forecast from active, priced subscriptions, with annual prices divided by 12. It excludes trial, paused, past-due and unpriced subscriptions. Collected payments are not connected and are not reported as zero or as forecast revenue. Payment-provider integration waits for your own infrastructure.

Staff directory is read-only, contains restaurant team accounts, and does not expose guest notes or grant platform-admin roles. Support contacts are saved for the tabla team; no outbound messages or public marketplace are enabled.

## AI translations (own infrastructure)

Three-language field groups have **Translate with AI**: zone names in both zone dialogs and the floor editor, restaurant name/description/address, guest statuses, message templates, custom notification messages and HQ restaurant names. Enter text in Armenian, English or Russian; the last edited box is the source. The other two translations are replaced and the original is preserved. Review the result, then use the form's existing Apply/Save action. No translation is sent merely by typing or opening a form. Use template placeholders, not actual guest personal details, in AI requests.

The server uses the Lovable AI Gateway SDK and `openai/gpt-6.1-sol`, with strict structured output. It checks field-length limits and unchanged `{placeholders}`, including repeated placeholders; failed, filtered, incomplete or invalid results do not replace the fields. After export, set `LOVABLE_API_KEY` on the server as for AI seating. No additional database migration is needed: translations use the existing multilingual columns. Once your own Supabase is configured, server-side bearer verification permits restaurant owners/managers and tabla platform admins to translate, without granting restaurant staff HQ access. No Lovable Cloud setup was enabled.

## Restaurant registration (own infrastructure)

Restaurants register themselves at `/business` with basic details (restaurant name, owner name, email, phone, password); existing teams can sign in there too. Apply migration `0020_restaurant_self_registration.sql` after the earlier ones. The browser signs the owner up with Supabase Auth (email + password) and stores the details in user metadata; on the first signed-in visit, `register_restaurant()` creates the restaurant, a free booking link name (numbered when taken), one daily opening schedule and the owner membership. It is idempotent and only reads the caller's own metadata. With email confirmation on, the owner sees "Check your email"; the link returns to `/settings`, where registration completes and the setup guide opens. Set your site URL and `/settings` redirect in Supabase Auth. Run `database/tests/registration.sql` on a scratch database to check it.

## Waitlist (own infrastructure)

Apply `0022_waitlist_message_kind.sql` and then `0023_waitlist_tables_and_messages.sql` (separate files: Postgres must commit the new `waitlist_ready` message kind before it is used). Waiting guests are saved to a guest profile by phone number, can be assigned a zone or table, and can ask for a WhatsApp/SMS "table ready" message. Hosts send it from the Waitlist page (`notify_waitlist_entry`), and a trigger on `table_live_status` sends it automatically to the longest-waiting fitting guest when a table is marked available, unless a booking needs that table within the party's turn time. `seat_waitlist_entry` seats the guest as a walk-in at the chosen tables. Messages land in `notification_outbox` like every other message; your messaging worker delivers them. The text is editable per language under Settings → Messages ("Waitlist: table ready"). Run `database/tests/waitlist.sql` on a scratch database to check it.

## CRM upgrade: incidents, review recovery and retention

Apply all migrations through **0035**, committing **0030** before 0031 (the new incident category is a PostgreSQL enum value). `database/tests/crm_upgrade.sql` checks incident creation, low-review follow-ups, regular and average-check calculations, consent-aware birthday/anniversary queues, duplicate prevention, cancellation boundaries and guest merging. All records in the preview are synthetic; do not use the browser demo for real guest or allergy data.

- **Incidents:** private team records linked to a guest and, when known, a visit/table. Incident-category labels automatically create an open record; the profile, booking sheet and Reviews Actions can also log one. Staff resolve records with a note. Today includes incident/low-review flags and Print briefing.
- **Reviews:** Reviews / Actions / Analytics tabs share the review-date range. A 1–3★ review creates a recovery task; thresholds and recipient roles are editable in Settings → Reviews & alerts. `staff_alert_outbox` holds **blocked** email/WhatsApp alerts until a trusted sender is connected. Five-star reviews show optional configured public links; feedback is never copied or posted automatically.
- **Retention:** five ready-made workflows plus one-off event invitations. Thank-you/feedback defaults to 3 hours after completion and replaces, rather than duplicates, the old review-request automation. Birthday/anniversary offers allow 7–14 days. Win-back has distinct 60/90-day steps. Marketing requires consent. Event audiences use any selected interest label **and** any selected live segment.
- **Segments:** recommended regular threshold is 3 visits in 60 days; at-risk is 60 days without a visit, lapsed 90+ days, with no upcoming booking. High spender ranks recorded average check, not lifetime spend. Late cancellations default to 24 hours; historical rows without a cancellation timestamp are not guessed. Thresholds remain configurable.
- **Merge:** managers confirm identity themselves. The RPC locks both profiles, retains the target phone, combines labels, moves all history, conservatively intersects marketing consent, and removes the source. Guest-account identities remain separate and are not merged.

### Scheduled queue after export

The `crm-retention` App Workflow prepares blocked campaign records **hourly**, only after publishing. It processes up to 100 restaurants per run in batches of 10. Without own-infrastructure secrets it safely does nothing; it never reads the demo browser data or sends messages. Configure server-only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the trusted queue, never a `VITE_` version of the privileged key. The separate browser client continues using only your publishable key. Apply migrations and connect your own sender before unblocking any delivery. `queue_crm_batch` is service-role-only; staff cannot run cross-restaurant batches.

When exporting to your own hosting rather than Lovable, call the same queue from your trusted scheduler. The App Workflow schedule itself is hosted by Lovable. A sender must check consent again before delivery, honour the restaurant's enabled channels, resolve relative booking/review links against your real public domain, and use the unique campaign/guest/event key to avoid duplicate sends. Existing transactional review requests use the normal notification outbox. No POS or messaging provider is connected by this upgrade.


## Smarter management: migrations 0047–0049

- Booking analytics: source-specific links, seat-hour earnings from recorded bills, configured vs observed turn time; Customer analysis: label/zone correlations (three-record minimum).
- Advanced analytics: transparent no-show risk, 14-day demand/staff estimates and consent-aware lapsed-regular messages. Forecasts are estimates, not guarantees. High-risk action defaults off; reminder/reconfirmation requests queue automatically once and never cancel bookings. Deposits remain disabled pending real payment integration.
- Guest waitlist `/w/$token`: token-only join/status/leave, no public contact or staff notes, with early Clearing notifications and no duplicate notice when Clearing becomes available. Hosts still seat manually.
- Event commerce: structured menu, group deposit/pre-order link `/p/$token`, ticket/minimum-spend offers within event capacity. Unpaid seat requests expire after 30 minutes. Payments are never fabricated or manually marked paid. A trusted provider integration must verify settlement and refund results before updating payment status.
- Restaurant groups: HQ connects existing venues. Branch switcher lists only actual memberships. Group guest reads share identity/history and apply separate owner-controlled notes/labels/incidents switches; private branch settings remain isolated.
- Optional weather: add restaurant coordinates and server-only `OPEN_METEO_API_KEY` for a commercial Open-Meteo connection after export. No guest data is sent. Without configuration or on failure, forecasts safely omit weather. Provider docs specify a commercial API key and the customer-prefixed endpoint; do not deploy commercial use against the free endpoint.
- Apply all numbered migrations and run `database/tests/growth_management.sql` plus the existing SQL checks on a scratch database. The app continues using synthetic browser demo data here; no live infrastructure or provider was connected.
