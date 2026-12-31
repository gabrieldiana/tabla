-- 0026: labels tabla assigns from guest behaviour (Loyal guest, Cancels often, Frequent no-show,
-- Top spender, Books large groups, Hasn't returned, New guest).
-- Restaurants keep the on/off switch from 0015 and can now tune each rule's thresholds.
-- Repeat counts are never below 2, so a single cancellation or no-show never labels a guest.
-- The app decides which labels apply (src/lib/domain/auto-labels.ts) from the numbers below.

alter table public.booking_settings
  add column auto_label_rules jsonb not null default '{}'::jsonb;

-- Every threshold is optional (missing = recommended default) but must be a whole number in range.
create or replace function public._valid_auto_label_rules(_rules jsonb)
returns boolean language sql immutable set search_path = public as $$
  select jsonb_typeof(_rules) = 'object'
     and coalesce((
       select bool_and(case
                when v is null then true
                when jsonb_typeof(v) <> 'number' then false
                else (v::text)::numeric = trunc((v::text)::numeric) and (v::text)::numeric between lo and hi
              end)
         from (values
           ('{loyal,minVisits}', 2, 50), ('{loyal,withinDays}', 30, 730),
           ('{topSpender,topPercent}', 1, 50), ('{topSpender,minVisits}', 2, 50),
           ('{largeGroups,minParty}', 4, 60), ('{largeGroups,minTimes}', 2, 50),
           ('{lapsed,minVisits}', 2, 50), ('{lapsed,afterDays}', 30, 730),
           ('{frequentCanceller,minTimes}', 2, 50), ('{frequentNoShow,minTimes}', 2, 50)
         ) as limits(path, lo, hi)
         cross join lateral (select _rules #> path::text[] as v) x
     ), true)
     and coalesce((
       select bool_and(v is null or jsonb_typeof(v) = 'boolean')
         from unnest(array['newGuest', 'loyal', 'topSpender', 'largeGroups', 'lapsed', 'frequentCanceller', 'frequentNoShow']) as k
         cross join lateral (select _rules #> array[k, 'enabled'] as v) x
     ), true)
$$;

alter table public.booking_settings
  add constraint booking_settings_auto_label_rules_valid check (public._valid_auto_label_rules(auto_label_rules));

-- Same columns as before, plus the behaviour numbers the automatic labels need.
-- security_invoker keeps callers limited to their own restaurant's rows.
create or replace view public.guest_stats with (security_invoker = true) as
with base as (
  select g.id as guest_id,
         g.restaurant_id,
         count(*) filter (where r.status in ('completed', 'seated')) as visits,
         count(*) filter (where r.status = 'no_show') as no_shows,
         count(*) filter (where r.status = 'cancelled') as cancellations,
         count(*) filter (where r.status = 'confirmed' and r.starts_at > now()) as upcoming,
         max(r.starts_at) filter (where r.status in ('completed', 'seated') and r.starts_at <= now()) as last_visit,
         coalesce(sum(r.spend_amd) filter (where r.status in ('completed', 'seated')), 0) as total_spend_amd,
         count(*) filter (where r.status in ('completed', 'seated') and r.starts_at <= now()
                            and r.starts_at > now() - make_interval(days => coalesce((bs.auto_label_rules #>> '{loyal,withinDays}')::int, 180))) as loyal_visits,
         count(*) filter (where r.status in ('completed', 'seated')
                            and r.party_size >= coalesce((bs.auto_label_rules #>> '{largeGroups,minParty}')::int, 8)) as large_group_visits
    from public.guests g
    left join public.booking_settings bs on bs.restaurant_id = g.restaurant_id
    left join public.reservations r on r.guest_id = g.id
   group by g.id, g.restaurant_id, bs.auto_label_rules
)
select b.guest_id, b.restaurant_id, b.visits, b.no_shows, b.cancellations, b.upcoming, b.last_visit, b.total_spend_amd,
       b.loyal_visits,
       b.large_group_visits,
       -- Share of spending guests at this restaurant who spent more (0 = highest); null without spend.
       case when b.total_spend_amd > 0 then
         (rank() over (partition by b.restaurant_id, b.total_spend_amd > 0 order by b.total_spend_amd desc) - 1)::numeric
           / count(*) over (partition by b.restaurant_id, b.total_spend_amd > 0)
       end as spend_top_share
  from base b;

grant select on public.guest_stats to authenticated;
