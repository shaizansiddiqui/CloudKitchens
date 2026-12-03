alter table public.partner_applications
  drop constraint partner_applications_applicant_id_key;

create unique index partner_applications_one_pending_per_applicant
  on public.partner_applications (applicant_id)
  where status = 'pending';

create index partner_applications_applicant_history_idx
  on public.partner_applications (applicant_id, submitted_at desc);
