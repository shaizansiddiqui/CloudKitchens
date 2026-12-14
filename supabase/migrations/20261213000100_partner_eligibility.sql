-- Account membership applies even before a privileged MFA challenge.
alter policy applications_submit on public.partner_applications
  with check (
    applicant_id = (select auth.uid()) and status = 'pending' and kitchen_id is null
    and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
    and not exists (select from public.marketplace_admins where user_id = (select auth.uid()))
  );
