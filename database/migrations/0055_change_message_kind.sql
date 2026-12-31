-- "Booking changed" message. Kept alone: a new enum value can't be used in the transaction that adds it.
alter type public.template_kind add value if not exists 'change';
