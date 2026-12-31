<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Guest accounts are separate from restaurant staff sign-in (own repository methods, own session); guest-facing pages (`/b`, `/m`, `/r`, `/account`) only call public token/account functions and never read restaurant-private data such as notes, tags or other guests — keeps reviews and CRM data private.
- Database changes live as numbered SQL files in `database/migrations/` with checks in `database/tests/` — the owner runs them on their own Supabase after export.

- Seating UI lives in `src/components/seating/`, with rules in `src/lib/domain/seating.ts`; AI calls live in `src/lib/ai/` as server functions using the Gateway SDK, with staff-session verification when own Supabase is connected — keeps drawing, booking rules and paid AI separate.

- Platform administration UI lives in `src/components/hq/`; HQ data actions require the platform-admin role and use guarded SQL RPCs in the own-infrastructure adapter, not restaurant-manager permissions, so restaurant staff cannot administer tabla.
- Waitlist UI lives in `src/components/waitlist/` with matching rules in `src/lib/domain/waitlist.ts`; automatic "table ready" messages fire on Clearing (or available when Clearing was skipped), once per clearing cycle (demo adapter and the `table_live_status` trigger in SQL) — keeps preview and own-database behaviour the same.
- Restaurant self-registration lives on `/business` (`src/components/business/`); in own infrastructure it signs up with Supabase Auth and creates the restaurant through `register_restaurant()`, which reads only the signed-in user's own metadata and grants owner membership, never platform admin — keeps signup open without widening table access.

- CRM modules use `src/components/incidents/`, `src/components/reviews/` and `src/components/automations/`, with rules in `src/lib/domain/`; own-infrastructure CRM writes use membership-checked SQL RPCs and delivery remains blocked until providers are configured — keeps sensitive guest history private and preview behavior aligned with export.
- Every table, view, function and storage bucket the own-Supabase adapter uses must exist in `database/migrations/` (enforced by `src/test/database-coverage.test.ts`); new data features ship their migration in the same change — so connecting the owner's Supabase needs no extra setup.

- Event UI lives in `src/components/events/` with capacity rules in `src/lib/domain/events.ts`; actual visit timing lives in `src/lib/domain/visit-time.ts`, with matched numbered SQL and public token-only event functions — keeps event inventory and private staff data separate.

- Group UI lives in `src/components/groups/`; cross-branch CRM reads use owner-selected sharing projections in both adapters, never broad group RLS, so branch settings and unshared notes remain private.
- Growth analytics rules live in `src/lib/domain/growth-analytics.ts`; event commerce and token waitlist models live in `restaurant-growth.ts`, with numbered SQL parity checks, so forecasts and payment placeholders stay explicit and testable.
