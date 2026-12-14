-- Disposable local Supabase only. No seed dependency.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-000000000001'), ('11111111-1111-4111-8111-000000000002');
insert into public.marketplace_admins(user_id) values ('11111111-1111-4111-8111-000000000002');
set local role authenticated;
do $$
declare
  owner_id uuid := '11111111-1111-4111-8111-000000000001';
  admin_id uuid := '11111111-1111-4111-8111-000000000002';
  application uuid;
  assigned uuid;
  services jsonb := '[{"kind":"counter","label":"Gate","fee":0,"start":"18:00","end":"19:00"}]';
begin
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  begin
    insert into public.partner_applications(kitchen_name, locality) values ('Admin', 'Dodhpur');
    raise exception 'Admin application accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', '{"is_anonymous":true}', true);
  begin
    insert into public.partner_applications(kitchen_name, locality) values ('Anonymous', 'Dodhpur');
    raise exception 'Anonymous application accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', '{"is_anonymous":false,"aal":"aal2"}', true);
  insert into public.partner_applications(kitchen_name, locality)
    values ('First application', 'Dodhpur') returning id into application;
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform public.review_partner_application(application, false);
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  assert exists (select from public.partner_applications
    where id = application and status = 'rejected' and kitchen_id is null);
  assert not exists (select from public.kitchen_staff where user_id = owner_id);

  for i in 1..2 loop
    insert into public.partner_applications(kitchen_name, locality, fulfillment)
      values ('Local test', 'Dodhpur', services) returning id into application;
    begin
      insert into public.partner_applications(kitchen_name, locality) values ('Duplicate', 'Dodhpur');
      raise exception 'Second pending application accepted';
    exception when unique_violation then null;
    end;
    begin
      perform public.review_partner_application(application, true);
      raise exception 'Owner approved own application';
    exception when insufficient_privilege then null;
    end;
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    perform public.review_partner_application(application, true);
    begin
      perform public.review_partner_application(application, true);
      raise exception 'Second approval accepted' using errcode = '23514';
    exception when raise_exception then
      assert sqlerrm = 'Application is unavailable for review';
    end;
    perform set_config('request.jwt.claim.sub', owner_id::text, true);
    select kitchen_id into strict assigned from public.partner_applications where id = application and status = 'approved';
    assert exists (select from public.kitchen_staff where kitchen_id = assigned and user_id = owner_id);
    assert exists (select from public.kitchen_fulfillment where kitchen_id = assigned and options = services);
  end loop;
  assert (select count(*) from public.kitchen_staff where user_id = owner_id) = 2;
end;
$$;
rollback;
\echo Partner onboarding passed
