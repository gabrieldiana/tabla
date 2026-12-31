-- Hourly retention queue, run by the database itself (Supabase Cron). It only queues
-- blocked messages; nothing is delivered until a messaging provider is connected.
create extension if not exists pg_cron;

select cron.schedule('tabla-retention-hourly', '0 * * * *', $job$
  select set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select public.queue_crm_batch(batch_offset) from generate_series(0, 90, 10) as batch_offset;
$job$);
