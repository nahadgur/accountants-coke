-- =====================================================================
-- Accountants.co.ke — Admin role + firm-claim review
-- =====================================================================
-- Adds the missing link in the claim flow: `firm_claims` rows were written
-- but nothing could ever read them (0003 grants INSERT only, with no SELECT
-- policy). This gives admins a way to review a claim and records what the
-- approval produced, so the trail from ICPAK register -> claim -> live firm
-- is auditable.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Admin flag
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_admin boolean not null default false;

-- A normal user must not be able to make themselves an admin. 0001 already
-- guards tier/subscription/verification; extend the same trigger function to
-- cover is_admin rather than adding a second trigger on the same table.
create or replace function public.prevent_tier_self_escalation()
returns trigger
language plpgsql
as $$
begin
  if auth.role() <> 'service_role' then
    if new.design_tier is distinct from old.design_tier
       or new.monthly_subscription_active is distinct from old.monthly_subscription_active
       or new.is_verified is distinct from old.is_verified
       or new.is_admin is distinct from old.is_admin then
      raise exception 'tier, subscription, verification and admin are managed by the platform only';
    end if;
  end if;
  return new;
end;
$$;

-- SECURITY DEFINER so the lookup is not itself filtered by RLS on `profiles`,
-- which would recurse when this is called from a profiles policy.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

revoke execute on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------
-- Claim review trail
-- ---------------------------------------------------------------------
alter table public.firm_claims
  add column if not exists firm_id     uuid references public.firms (id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references auth.users (id) on delete set null,
  add column if not exists review_note text;

create index if not exists firm_claims_created_idx
  on public.firm_claims (created_at desc);

-- Admins can read and action claims. Everyone else still has insert-only
-- access from 0003; claims hold contact details and must never be public.
create policy "firm_claims: admin read"
  on public.firm_claims for select
  using (public.is_admin());

create policy "firm_claims: admin update"
  on public.firm_claims for update
  using (public.is_admin())
  with check (public.is_admin());

grant select, update on public.firm_claims to authenticated;

-- ---------------------------------------------------------------------
-- Bootstrap the first admin
-- ---------------------------------------------------------------------
-- Run once, by hand, against your own account (service_role bypasses the
-- escalation trigger, so this must be executed in the SQL editor):
--
--   update public.profiles set is_admin = true
--   where id = (select id from auth.users where email = 'you@example.com');
