create view public.visible_meal_review_counts
with (security_invoker = true) as
select meal_id, count(*) as review_count
from public.visible_reviews
group by meal_id;

revoke all on public.visible_meal_review_counts from public, anon, authenticated;
grant select on public.visible_meal_review_counts to anon, authenticated, service_role;
