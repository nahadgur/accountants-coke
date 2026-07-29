-- =====================================================================
-- Accountants.co.ke — Free trial on claim approval + subscription expiry
-- =====================================================================
-- An approved firm gets premium free for an introductory period, then has the
-- option to buy a year. Two things were missing to support that:
--
--   1. No way to tell a free trial from a paid subscription. Needed so the
--      "your free period is ending" email does not go to paying customers.
--   2. Nothing ever expires a subscription. `sync_profile_from_subscription`
--      only fires on INSERT/UPDATE of `subscriptions`, so once a row is active
--      the profile stays premium forever, even past `current_period_end`.
--      Without the sweep below, "free for 6 months" is free for good.
--
-- Deliberately NOT adding a 'trialing' enum value: `status = 'active'` with a
-- future `current_period_end` already means exactly "premium until this date",
-- and the existing sync trigger handles it untouched. `is_trial` records only
-- whether money changed hands.
-- =====================================================================

alter table public.subscriptions
  add column if not exists is_trial boolean not null default false,
  add column if not exists trial_ending_notified_at timestamptz;

-- The sweep scans on this; without it the cron does a seq scan every night.
create index if not exists subscriptions_period_end_idx
  on public.subscriptions (current_period_end)
  where status = 'active';

-- ---------------------------------------------------------------------
-- Expiry sweep
-- ---------------------------------------------------------------------
-- Flips lapsed subscriptions to 'canceled'. The existing
-- sync_profile_from_subscription trigger then clears
-- profiles.monthly_subscription_active, which is what
-- public_directory_profiles uses to unmask contact details — so a lapsed
-- listing loses its premium contact visibility automatically.
--
-- Returns the affected profile ids so the caller can email them.
create or replace function public.expire_subscriptions()
returns table (profile_id uuid, was_trial boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.subscriptions s
     set status = 'canceled'
   where s.status = 'active'
     and s.current_period_end is not null
     and s.current_period_end <= now()
  returning s.profile_id, s.is_trial;
end;
$$;

revoke execute on function public.expire_subscriptions() from anon, authenticated;

-- ---------------------------------------------------------------------
-- Trials due a "your free period is ending" nudge
-- ---------------------------------------------------------------------
-- Only unpaid trials, only once each (trial_ending_notified_at), and only
-- inside the window. Marks as notified in the same statement so a retried or
-- overlapping cron run cannot double-send.
create or replace function public.trials_ending_within(p_days integer)
returns table (profile_id uuid, ends_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  update public.subscriptions s
     set trial_ending_notified_at = now()
   where s.is_trial
     and s.status = 'active'
     and s.trial_ending_notified_at is null
     and s.current_period_end is not null
     and s.current_period_end > now()
     and s.current_period_end <= now() + make_interval(days => p_days)
  returning s.profile_id, s.current_period_end;
end;
$$;

revoke execute on function public.trials_ending_within(integer) from anon, authenticated;
