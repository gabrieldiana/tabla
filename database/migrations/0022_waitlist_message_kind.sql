-- "Table ready" message for waitlist guests. On its own so the new value is committed
-- before 0023 uses it (Postgres cannot use a new enum value in the same transaction).
alter type public.template_kind add value if not exists 'waitlist_ready';
