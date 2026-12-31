-- Removed tables are kept (inactive) for booking history, so only active tables need unique labels.
-- Deferred to commit so two tables can also swap labels in one save.
alter table public.dining_tables drop constraint if exists dining_tables_restaurant_id_label_key;
alter table public.dining_tables drop constraint if exists dining_tables_active_label;
alter table public.dining_tables add constraint dining_tables_active_label
  exclude using btree (restaurant_id with =, label with =) where (active) deferrable initially deferred;
