# Events, analytics and dynamic table management

## Goals and agreed choices

- Add an Events section for online, phone and in-person event bookings, with whole-restaurant or selected-table-group blocking for a specified guest count.
- Restaurants choose manual confirmation, automatic confirmation or confirmation based on party size for online events.
- No event pricing, deposits or minimum-spend fields for now.
- Split Analytics into Booking analytics, Reviews and Customer analysis. Keep review analytics on the Reviews page too.
- Give hosts live visit extensions, early departure, warnings about upcoming bookings, suggested table swaps and recommendations based on actual visit lengths.
- Optionally offer shorter online visits with explicit guest acceptance.
- Keep Armenian, English and Russian updated together. Use demo data in preview and ship SQL for the owner's own infrastructure; do not enable Lovable Cloud.

## Verified starting points

- Analytics currently contains booking charts and guest-label insights; Reviews already imports a reusable ReviewAnalytics section.
- Booking settings include default visit duration and party-size duration rules. Available slots currently check a full-duration visit against table assignments and closures.
- Reservations have planned start/end times but no actual seated/departed timestamps in the inspected reservation type or migrations.
- A Guests left action and manual table reassignment editor already exist. Reassignment suggestions currently rank tables by size, not by upcoming-booking availability.
- Exported migrations currently run through 0041_staff_booking_sources.sql.

## 1. Establish shared capacity and visit rules

Create shared availability rules for regular bookings, confirmed events and live visits. Support table-based and cover-based seating without double-counting guests.

- Keep planned booking times separate from actual seating/departure times and live expected departure.
- Preserve confirmed bookings; an extension must never silently overwrite a conflicting future reservation.
- Check closures, opening hours, booking-window limits, clearing time and capacity at selection and again at final confirmation.
- Use restaurant-local dates and times for all new event and duration rules. Trace existing booking conversions and correct any affected paths so device location does not change the chosen restaurant time.

## 2. Add Events

Add Events to the left menu with date filtering, status filtering and event details.

Staff can create an event with name, date, start/end time, guest count, contact details, source, notes and either the whole restaurant or selected tables. Whole-restaurant blocks cover all restaurant capacity during the event, including tables added later. Selected-table blocks reserve every chosen table for the full interval.

Online guests reach an event option through the restaurant's own booking link, not a marketplace. Require name and valid phone number; keep internal notes and table choices private.

Add restaurant settings for:

- Manual approval for every online event.
- Auto-confirmation for every eligible online event.
- Auto-confirmation up to a restaurant-set guest count; larger parties require approval.

Proposed pending-request behavior: pending events do not block inventory. Clearly tell guests that a request is not confirmed. Approval rechecks capacity atomically; auto-confirmation succeeds only when capacity is available. Staff can approve, decline, edit or cancel; confirmed events block ordinary booking availability and appear on Reservations and Floor with a distinct event marker.

Prepare confirmation/status messages in the Messages log, without pretending email, SMS or WhatsApp delivery is connected.

## 3. Separate Analytics

Add three internal tabs with URL-preserved selection and date filters; changing tabs or filters must not jump to the top.

- **Booking analytics:** existing booking counts, daily bars, cancellation/no-show lines, sources and arrival-time analysis. Preserve the current chart denominators and exports.
- **Reviews:** reuse the same review analytics as the Reviews page, with matching review-submission-date filtering and metrics in both places.
- **Customer analysis:** guest labels, behaviour, repeat visits, preferences and restaurant-specific marketing consent. Keep anonymous visits out of named guest profiles and preference metrics.

Make populations clear where a metric counts bookings rather than guests. Share booking-outcome counts where headline cards and charts currently use different filters, keeping denominator differences explicit rather than silently changing them.

## 4. Manage live visit time

Record actual seating and departure times on staff actions. Do not invent historical timestamps for completed visits.

- Add quick extension choices, plus a custom expected departure, to the seated booking details and Floor actions.
- Before extending into the next reservation, show the affected booking and suitable alternatives. Do not save an overlapping future assignment; staff can first apply a valid table swap.
- Finish early through the existing departure action, releasing every table assigned to the visit consistently. Respect Available versus Clearing and trigger waitlist matching only when tables actually become available.
- For an overstay, show the next booking at risk and rank replacement tables or combinations that remain free for its entire visit. Offer a staff-confirmed swap, never an automatic move.
- Handle departure and extensions consistently through Reservations and Floor, including combined-table bookings and confirmed event blocks.

## 5. Learn actual visit lengths

Use only completed visits with valid actual seating/departure timestamps. Group recommendations by party size and weekday, show sample count and observed duration, and withhold suggestions when evidence is insufficient.

Show recommended hold times in booking settings. Staff explicitly apply them to duration rules; never change restaurant settings automatically. Keep estimated spending and unrelated guest behaviour out of duration recommendations.

## 6. Offer shorter visits safely

Add an off-by-default setting, a restaurant-set minimum acceptable visit length and a clearing buffer. Keep ordinary full-length availability unchanged when disabled.

When enabled, offer a shorter slot only when a suitable table has a safe gap that meets the configured minimum, accounts for neighbouring bookings/events and leaves the clearing buffer. Prefer a full-length assignment whenever one is available.

Show the actual duration and required departure time before online confirmation. Require a separate acceptance checkbox for shorter visits and save the accepted duration, departure deadline and acceptance timestamp on the booking. Revalidate at submission so a changed gap cannot create a conflicting booking or silently change what the guest accepted. Show the shorter-visit agreement to staff and on the guest's booking details.

## Technical details

- Add an Events UI module and domain rules, repository methods and matched demo/own-infrastructure implementations.
- Add numbered SQL migrations after 0041 for events, confirmation settings, capacity blocks, visit timestamps and shorter-visit settings/acceptance fields. Include membership-checked writes and narrow public token functions; do not expose restaurant-private guest data.
- Use one capacity model per runtime for slot selection, confirmation, event approval, reassignment and visit extension. Keep final database conflict checks atomic to prevent simultaneous confirmations claiming the same tables.
- Share new visit-completion logic within each adapter across booking and Floor actions, including all assigned tables and waitlist effects.
- Extend the existing reassignment editor rather than creating a second unrelated assignment flow.
- Keep new actual timestamps nullable for existing records. Preserve planned times for reporting and communications.
- Reuse ReviewAnalytics in both locations and separate Analytics sections without duplicating metric calculations.
- Add all required tables, functions and policies to exported migrations and extend database-coverage checks. No live database connection or message provider is required for preview.
- Create the implementation task list when build mode begins; plan mode changes only this plan and project memories.

## Validation and acceptance

Add matched application and SQL tests for:

- Whole-restaurant/table-group event blocks, cancellation release, manual approval, auto-confirmation and guest-count threshold boundaries.
- Pending requests not blocking capacity, approval conflicts and simultaneous confirmation attempts.
- Extensions, early departure and combined-table release through both Reservations and Floor; waitlist notices only after availability.
- Table-swap candidates respecting the next booking's full duration, clearing state, capacity, closures and events.
- Duration recommendations using valid observed visits only, with insufficient-data and outlier cases.
- Shorter visits disabled/enabled, minimum duration, clearing buffers, full-length preference, required acceptance and changed availability at submission.
- Regular booking-window and closure boundaries through both picker and submission, plus restaurant/device time-zone round trips.
- Booking/review/customer analytics populations, including cancelled, future and anonymous visits.

Verify the running preview in all three languages and on desktop/phone layouts: event creation and approval, ordinary booking blocked by an event, guest shorter-visit acceptance, live extension warnings, staff-confirmed swaps, early departure and all Analytics tabs. Run application tests and exported SQL checks; diagnose the previously reported broader SQL permission failure before claiming the whole database suite passes. Clearly report anything that cannot be exercised without the owner's connected infrastructure or delivery providers.