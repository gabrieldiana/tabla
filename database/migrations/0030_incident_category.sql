-- Apply separately before 0031, so PostgreSQL can use the committed enum value.
alter type public.tag_category add value if not exists 'incident';
