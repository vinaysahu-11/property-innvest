-- Initial PropVault Realty PostgreSQL schema migration
-- Mirrors the platform data model with Supabase Postgres best practices,
-- foreign-key indexes, numeric(14,2) currency columns, and RLS isolation.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Users & Investor Profiles
create table if not exists public.users (
  id bigint generated always as identity primary key,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null default 'Property Investor',
  mobile_number text not null unique,
  password_hash text not null,
  recovery_pin_hash text not null,
  referral_code text not null unique,
  referred_by bigint references public.users(id) on delete set null,
  referral_path bigint[] not null default '{}'::bigint[],
  wallet_balance numeric(14,2) not null default 0 check (wallet_balance >= 0),
  total_deposited numeric(14,2) not null default 0 check (total_deposited >= 0),
  total_withdrawn numeric(14,2) not null default 0 check (total_withdrawn >= 0),
  total_invested numeric(14,2) not null default 0 check (total_invested >= 0),
  total_earnings numeric(14,2) not null default 0 check (total_earnings >= 0),
  total_referral_commission numeric(14,2) not null default 0 check (total_referral_commission >= 0),
  bonus_balance numeric(14,2) not null default 0 check (bonus_balance >= 0),
  cleared_commission_balance numeric(14,2) not null default 0 check (cleared_commission_balance >= 0),
  pending_commission_balance numeric(14,2) not null default 0 check (pending_commission_balance >= 0),
  successful_referrals_count integer not null default 0 check (successful_referrals_count >= 0),
  referral_target_override integer check (referral_target_override is null or referral_target_override >= 0),
  bank_details jsonb not null default '{}'::jsonb,
  kyc jsonb not null default '{"status":"unverified"}'::jsonb,
  role text not null default 'user' check (role in ('user', 'admin')),
  username text unique,
  status text not null default 'active' check (status in ('active', 'suspended')),
  last_scratch_card_date text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists users_referred_by_idx on public.users (referred_by);
create index if not exists users_role_status_created_idx on public.users (role, status, created_at desc);
create index if not exists users_referral_path_gin_idx on public.users using gin (referral_path);

create or replace function private.current_app_user_id()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select id
  from public.users
  where auth_user_id = (select auth.uid())
  limit 1;
$$;

revoke all on function private.current_app_user_id() from public, anon;
grant execute on function private.current_app_user_id() to authenticated;

-- 2. Properties
create table if not exists public.properties (
  id bigint generated always as identity primary key,
  name text not null,
  location text not null,
  description text not null default '',
  category text not null default 'Residential' check (category in ('Featured', 'Residential', 'Commercial', 'Mixed-Use', 'Logistics')),
  price numeric(14,2) not null check (price >= 100),
  image_url text not null,
  documents jsonb not null default '[]'::jsonb,
  availability_status text not null default 'available' check (availability_status in ('available', 'limited', 'sold_out')),
  total_units integer not null default 500 check (total_units >= 1),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists properties_active_created_idx on public.properties (created_at desc) where not is_archived;

-- 3. Property Investment Plans
create table if not exists public.property_plans (
  id bigint generated always as identity primary key,
  code text not null unique,
  name text not null,
  subtitle text not null default 'Fractional Real Estate Plan',
  category text not null default 'Residential' check (category in ('Featured', 'Residential', 'Commercial', 'Mixed-Use', 'Logistics')),
  badge_text text not null default 'PROPERTY',
  location text not null,
  image_url text not null,
  property_id bigint references public.properties(id) on delete set null,
  investment_amount numeric(14,2) not null check (investment_amount >= 100),
  min_investment numeric(14,2) not null default 100 check (min_investment >= 100),
  max_investment numeric(14,2) not null default 500000 check (max_investment >= 100),
  duration_days integer not null check (duration_days >= 1),
  expected_daily_return numeric(14,2) not null check (expected_daily_return >= 0),
  expected_total_return numeric(14,2) not null check (expected_total_return >= 0),
  projected_annual_yield_percent numeric(8,2) not null default 14.50,
  payout_frequency text not null default 'Credited on cycle completion',
  risk_rating text not null default 'Moderate' check (risk_rating in ('Low-Moderate', 'Moderate', 'Growth')),
  total_units_available integer not null default 500 check (total_units_available >= 0),
  units_sold integer not null default 0 check (units_sold >= 0),
  is_featured boolean not null default false,
  is_active boolean not null default true,
  is_archived boolean not null default false,
  documents jsonb not null default '[]'::jsonb,
  highlights jsonb not null default '[]'::jsonb,
  property_overview text not null default '',
  legal_disclosure text not null default 'Projected rental yield figures are estimates based on current tenancy agreements and configured plan parameters.',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists property_plans_property_id_idx on public.property_plans (property_id);
create index if not exists property_plans_active_sort_idx on public.property_plans (sort_order, created_at) where is_active and not is_archived;
create index if not exists property_plans_category_active_idx on public.property_plans (category, sort_order, created_at) where is_active and not is_archived;

-- 4. Investments
create table if not exists public.investments (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  plan_id bigint not null references public.property_plans(id) on delete restrict,
  plan_snapshot jsonb not null default '{}'::jsonb,
  invested_amount numeric(14,2) not null check (invested_amount >= 100),
  start_date timestamptz not null,
  maturity_date timestamptz not null,
  status text not null default 'active' check (status in ('active', 'matured', 'cancelled')),
  days_credited integer not null default 0 check (days_credited >= 0),
  total_yield_credited numeric(14,2) not null default 0 check (total_yield_credited >= 0),
  last_credited_at timestamptz,
  matured_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists investments_plan_id_idx on public.investments (plan_id);
create index if not exists investments_user_created_idx on public.investments (user_id, created_at desc);
create index if not exists investments_user_status_created_idx on public.investments (user_id, status, created_at desc);
create index if not exists investments_status_created_idx on public.investments (status, created_at desc);

-- 5. Locked Bank Accounts
create table if not exists public.bank_accounts (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  account_code text not null unique,
  account_holder_name text not null,
  bank_name text not null,
  account_number text not null,
  account_number_masked text not null,
  account_number_last4 text not null,
  ifsc_code text not null,
  upi_id text not null default '',
  is_locked boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'bank_accounts_user_account_ifsc_unique'
      and conrelid = 'public.bank_accounts'::regclass
  ) then
    alter table public.bank_accounts
      add constraint bank_accounts_user_account_ifsc_unique unique (user_id, account_number, ifsc_code);
  end if;
end $$;

create index if not exists bank_accounts_user_id_idx on public.bank_accounts (user_id);

-- 6. Withdrawals
create table if not exists public.withdrawals (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  amount numeric(14,2) not null check (amount >= 200),
  fee_amount numeric(14,2) not null default 0 check (fee_amount >= 0),
  net_amount numeric(14,2) not null check (net_amount >= 1),
  bank_account_id bigint references public.bank_accounts(id) on delete set null,
  bank_snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'processing', 'approved', 'paid', 'rejected')),
  request_id text not null default '',
  reference_code text not null unique,
  idempotency_key text unique,
  utr_number text not null default '',
  transfer_date timestamptz,
  payment_proof_url text not null default '',
  approved_at timestamptz,
  paid_at timestamptz,
  remarks text not null default 'Pending review for bank transfer',
  status_timeline jsonb not null default '[]'::jsonb,
  processed_at timestamptz,
  eligibility_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists withdrawals_bank_account_id_idx on public.withdrawals (bank_account_id);
create index if not exists withdrawals_request_id_idx on public.withdrawals (request_id);
create index if not exists withdrawals_user_created_idx on public.withdrawals (user_id, created_at desc);
create index if not exists withdrawals_user_status_idx on public.withdrawals (user_id, status);
create index if not exists withdrawals_status_created_idx on public.withdrawals (status, created_at desc);

-- 7. Razorpay Recharge Orders
create table if not exists public.recharge_orders (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  amount numeric(14,2) not null check (amount >= 100),
  transaction_fee numeric(14,2) not null default 0 check (transaction_fee >= 0),
  gst_amount numeric(14,2) not null default 0 check (gst_amount >= 0),
  total_fee numeric(14,2) not null default 0 check (total_fee >= 0),
  payable_amount numeric(14,2) not null default 0 check (payable_amount >= 0),
  currency text not null default 'INR',
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  razorpay_signature text,
  receipt text not null,
  status text not null default 'created' check (status in ('created', 'paid', 'failed')),
  verified_at timestamptz,
  failure_reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recharge_orders_user_created_idx on public.recharge_orders (user_id, created_at desc);
create index if not exists recharge_orders_status_created_idx on public.recharge_orders (status, created_at desc);

-- 8. Verified Deposits Ledger
create table if not exists public.deposits (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  recharge_order_id bigint not null unique references public.recharge_orders(id) on delete restrict,
  razorpay_order_id text not null,
  razorpay_payment_id text not null unique,
  amount numeric(14,2) not null check (amount >= 1),
  transaction_fee numeric(14,2) not null default 0 check (transaction_fee >= 0),
  gst_amount numeric(14,2) not null default 0 check (gst_amount >= 0),
  payable_amount numeric(14,2) not null check (payable_amount >= 1),
  payment_method text not null default 'razorpay',
  status text not null default 'verified' check (status in ('verified', 'refunded')),
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists deposits_user_created_idx on public.deposits (user_id, created_at desc);

-- 9. Wallet Transactions
create table if not exists public.transactions (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  type text not null check (type in ('recharge', 'investment', 'yield', 'withdrawal_request', 'withdrawal_refund', 'referral_commission', 'scratch_bonus')),
  direction text not null check (direction in ('credit', 'debit')),
  amount numeric(14,2) not null check (amount >= 0),
  balance_after numeric(14,2) not null check (balance_after >= 0),
  status text not null default 'completed' check (status in ('completed', 'pending', 'failed', 'reversed')),
  title text not null,
  description text not null default '',
  reference_id text not null default '',
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists transactions_user_created_idx on public.transactions (user_id, created_at desc);
create index if not exists transactions_user_type_created_idx on public.transactions (user_id, type, created_at desc);
create index if not exists transactions_type_status_idx on public.transactions (type, status);
create index if not exists transactions_reference_id_idx on public.transactions (reference_id) where reference_id <> '';

-- 10. Promotional Bonus Ledger
create table if not exists public.bonus_ledger (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  type text not null check (type in ('signup_bonus', 'promo_credit', 'plan_usage', 'admin_adjustment', 'expiry')),
  direction text not null check (direction in ('credit', 'debit')),
  amount numeric(14,2) not null check (amount >= 0),
  balance_after numeric(14,2) not null check (balance_after >= 0),
  is_withdrawable boolean not null default false,
  description text not null,
  reference_id text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists bonus_ledger_signup_once_idx on public.bonus_ledger (user_id, type) where type = 'signup_bonus';
create index if not exists bonus_ledger_user_created_idx on public.bonus_ledger (user_id, created_at desc);

-- 11. Referrals
create table if not exists public.referrals (
  id bigint generated always as identity primary key,
  referrer_id bigint not null references public.users(id) on delete cascade,
  referred_user_id bigint not null unique references public.users(id) on delete cascade,
  referred_name text not null default 'Investor',
  referred_mobile_masked text not null default '',
  referral_code_used text not null,
  level integer not null default 1 check (level >= 1),
  status text not null default 'registered' check (status in ('registered', 'qualified')),
  qualifying_investment_id bigint references public.investments(id) on delete set null,
  qualifying_deposit_id bigint references public.deposits(id) on delete set null,
  qualifying_plan_name text not null default '',
  purchase_amount numeric(14,2) not null default 0 check (purchase_amount >= 0),
  deposit_amount numeric(14,2) not null default 0 check (deposit_amount >= 0),
  qualified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists referrals_referrer_status_created_idx on public.referrals (referrer_id, status, created_at desc);
create index if not exists referrals_qualifying_investment_idx on public.referrals (qualifying_investment_id);
create index if not exists referrals_qualifying_deposit_idx on public.referrals (qualifying_deposit_id);

-- 12. Referral Commissions (Current Workflow)
create table if not exists public.commissions (
  id bigint generated always as identity primary key,
  beneficiary_user_id bigint not null references public.users(id) on delete cascade,
  source_user_id bigint not null references public.users(id) on delete cascade,
  referral_id bigint references public.referrals(id) on delete set null,
  investment_id bigint references public.investments(id) on delete set null,
  deposit_id bigint references public.deposits(id) on delete set null,
  referral_name text not null,
  source_mobile_masked text not null default '',
  plan_name text not null default '',
  purchase_amount numeric(14,2) not null check (purchase_amount >= 0),
  level integer not null check (level in (1, 2, 3)),
  rate_percent numeric(6,2) not null check (rate_percent >= 0),
  commission_amount numeric(14,2) not null check (commission_amount >= 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by bigint references public.users(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text not null default '',
  credited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists commissions_uniq_investment_level_idx on public.commissions (beneficiary_user_id, investment_id, level) where investment_id is not null;
create unique index if not exists commissions_uniq_deposit_source_idx on public.commissions (beneficiary_user_id, source_user_id) where deposit_id is not null;
create index if not exists commissions_source_user_idx on public.commissions (source_user_id);
create index if not exists commissions_referral_id_idx on public.commissions (referral_id);
create index if not exists commissions_investment_id_idx on public.commissions (investment_id);
create index if not exists commissions_deposit_id_idx on public.commissions (deposit_id);
create index if not exists commissions_reviewed_by_idx on public.commissions (reviewed_by);
create index if not exists commissions_beneficiary_status_idx on public.commissions (beneficiary_user_id, status, created_at desc);
create index if not exists commissions_status_created_idx on public.commissions (status, created_at desc);

-- 13. Legacy Referral Commissions (Preserved for Historical Compatibility)
create table if not exists public.referral_commissions (
  id bigint generated always as identity primary key,
  beneficiary_user_id bigint not null references public.users(id) on delete cascade,
  source_user_id bigint not null references public.users(id) on delete cascade,
  source_mobile_masked text not null,
  investment_id bigint not null references public.investments(id) on delete cascade,
  level integer not null check (level in (1, 2, 3)),
  rate_percent numeric(6,2) not null,
  base_amount numeric(14,2) not null,
  commission_amount numeric(14,2) not null,
  status text not null default 'credited' check (status in ('credited', 'pending')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'referral_commissions_uniq_investment_level'
      and conrelid = 'public.referral_commissions'::regclass
  ) then
    alter table public.referral_commissions
      add constraint referral_commissions_uniq_investment_level unique (beneficiary_user_id, investment_id, level);
  end if;
end $$;

create index if not exists referral_commissions_source_user_idx on public.referral_commissions (source_user_id);
create index if not exists referral_commissions_investment_id_idx on public.referral_commissions (investment_id);

-- 14. Scratch Cards
create table if not exists public.scratch_cards (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  title text not null,
  subtitle text not null default 'Scratch to reveal your configured wallet reward',
  source_type text not null check (source_type in ('welcome', 'daily_checkin', 'investment_milestone', 'admin_campaign')),
  campaign_name text not null default '',
  reward_amount numeric(14,2) not null check (reward_amount >= 0),
  is_scratched boolean not null default false,
  scratched_at timestamptz,
  expires_at timestamptz not null,
  issue_date_key text not null default '',
  cycle_day integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists scratch_cards_user_source_date_idx on public.scratch_cards (user_id, source_type, issue_date_key);

-- 15. Announcements
create table if not exists public.announcements (
  id bigint generated always as identity primary key,
  title text not null,
  summary text not null,
  tag text not null default 'Update' check (tag in ('Update', 'New Property', 'Payout', 'Security')),
  is_pinned boolean not null default false,
  is_active boolean not null default true,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists announcements_active_pinned_idx on public.announcements (is_pinned desc, published_at desc) where is_active;

-- 16. User Notifications
create table if not exists public.user_notifications (
  id bigint generated always as identity primary key,
  title text not null,
  message text not null,
  type text not null default 'alert' check (type in ('announcement', 'alert', 'promo')),
  target_user_id bigint references public.users(id) on delete cascade,
  is_read boolean not null default false,
  is_active boolean not null default true,
  created_by bigint references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_notifications_target_created_idx on public.user_notifications (target_user_id, created_at desc) where is_active;
create index if not exists user_notifications_created_by_idx on public.user_notifications (created_by);

-- 17. Support Chat Conversations & Messages
create table if not exists public.chat_conversations (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  subject text not null default 'Help & Support',
  status text not null default 'active' check (status in ('active', 'resolved', 'closed')),
  last_message_text text not null default '',
  last_message_at timestamptz not null default now(),
  unread_by_user integer not null default 0 check (unread_by_user >= 0),
  unread_by_admin integer not null default 0 check (unread_by_admin >= 0),
  resolved_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_conversations_user_id_idx on public.chat_conversations (user_id);
create index if not exists chat_conversations_status_last_msg_idx on public.chat_conversations (status, last_message_at desc);

create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  conversation_id bigint not null references public.chat_conversations(id) on delete cascade,
  sender_id bigint not null references public.users(id) on delete cascade,
  sender_role text not null check (sender_role in ('user', 'admin')),
  message_type text not null default 'text' check (message_type in ('text', 'image')),
  text text not null default '',
  image_url text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_messages_conversation_created_idx on public.chat_messages (conversation_id, created_at asc);
create index if not exists chat_messages_sender_id_idx on public.chat_messages (sender_id);

-- 18. Platform Config & Admin Audit Logs (Server-only tables)
create table if not exists public.platform_configs (
  id bigint generated always as identity primary key,
  key text not null unique default 'default',
  referral_rates jsonb not null default '{"level1":10,"level2":5,"level3":2}'::jsonb,
  referral_disclosure text not null default 'Refer unlimited friends to earn ₹15 per verified referral deposit. Once your first property plan completes its duration, 5 verified referral deposits unlock bank withdrawals.',
  signup_bonus_settings jsonb not null default '{"enabled":true,"amount":50,"withdrawable":false}'::jsonb,
  min_deposit_amount numeric(14,2) not null default 250 check (min_deposit_amount >= 1),
  referral_target_settings jsonb not null default '{"requiredReferrals":5,"enforceForWithdrawal":true,"requireFirstPlanCompletion":true}'::jsonb,
  commission_settings jsonb not null default '{"mode":"flat_deposit","flatCommissionAmount":15,"requireAdminApproval":false,"eligiblePlanMinAmount":199}'::jsonb,
  scratch_card_settings jsonb not null default '{"welcomeBonus":25,"milestoneBonus":50,"dailyRewardTiers":[2,3,5,7,9,11,13,15,18,20],"expiryDays":7}'::jsonb,
  withdrawal_counter integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id bigint generated always as identity primary key,
  admin_id bigint not null references public.users(id) on delete restrict,
  admin_identifier text not null,
  action text not null,
  target_type text not null default '',
  target_id text not null default '',
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  ip_address text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_admin_id_idx on public.admin_audit_logs (admin_id);
create index if not exists admin_audit_logs_action_idx on public.admin_audit_logs (action);
create index if not exists admin_audit_logs_created_at_idx on public.admin_audit_logs (created_at desc);

-- Updated-at triggers across all tables (idempotent without DROP)
do $$
declare
  tbl text;
  trig_name text;
begin
  foreach tbl in array array[
    'users', 'properties', 'property_plans', 'investments', 'bank_accounts',
    'withdrawals', 'recharge_orders', 'deposits', 'transactions', 'bonus_ledger',
    'referrals', 'commissions', 'referral_commissions', 'scratch_cards',
    'announcements', 'user_notifications', 'chat_conversations', 'chat_messages',
    'platform_configs', 'admin_audit_logs'
  ]
  loop
    trig_name := format('trg_%s_set_updated_at', tbl);
    if not exists (
      select 1 from pg_trigger
      where tgname = trig_name
        and tgrelid = format('public.%I', tbl)::regclass
    ) then
      execute format(
        'create trigger %I before update on public.%I for each row execute function private.set_updated_at();',
        trig_name, tbl
      );
    end if;
  end loop;
end $$;

-- Security: Enable RLS and restrict privileges on every table in public
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'users', 'properties', 'property_plans', 'investments', 'bank_accounts',
    'withdrawals', 'recharge_orders', 'deposits', 'transactions', 'bonus_ledger',
    'referrals', 'commissions', 'referral_commissions', 'scratch_cards',
    'announcements', 'user_notifications', 'chat_conversations', 'chat_messages',
    'platform_configs', 'admin_audit_logs'
  ]
  loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('revoke all on table public.%I from anon, authenticated;', tbl);
  end loop;
end $$;

-- Least-privilege read grants + idempotent RLS policies
grant select on table public.properties to anon, authenticated;
grant select on table public.property_plans to anon, authenticated;
grant select on table public.announcements to anon, authenticated;
grant select on table public.users to authenticated;
grant select on table public.investments to authenticated;
grant select on table public.bank_accounts to authenticated;
grant select on table public.withdrawals to authenticated;
grant select on table public.recharge_orders to authenticated;
grant select on table public.deposits to authenticated;
grant select on table public.transactions to authenticated;
grant select on table public.bonus_ledger to authenticated;
grant select on table public.referrals to authenticated;
grant select on table public.commissions to authenticated;
grant select on table public.referral_commissions to authenticated;
grant select on table public.scratch_cards to authenticated;
grant select on table public.user_notifications to authenticated;
grant select on table public.chat_conversations to authenticated;
grant select on table public.chat_messages to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'properties' and policyname = 'properties_public_read') then
    create policy properties_public_read on public.properties for select to anon, authenticated using (not is_archived);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'property_plans' and policyname = 'property_plans_public_read') then
    create policy property_plans_public_read on public.property_plans for select to anon, authenticated using (is_active and not is_archived);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'announcements' and policyname = 'announcements_public_read') then
    create policy announcements_public_read on public.announcements for select to anon, authenticated using (is_active);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'users' and policyname = 'users_select_own') then
    create policy users_select_own on public.users for select to authenticated using (auth_user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'investments' and policyname = 'investments_select_own') then
    create policy investments_select_own on public.investments for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bank_accounts' and policyname = 'bank_accounts_select_own') then
    create policy bank_accounts_select_own on public.bank_accounts for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'withdrawals' and policyname = 'withdrawals_select_own') then
    create policy withdrawals_select_own on public.withdrawals for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'recharge_orders' and policyname = 'recharge_orders_select_own') then
    create policy recharge_orders_select_own on public.recharge_orders for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'deposits' and policyname = 'deposits_select_own') then
    create policy deposits_select_own on public.deposits for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'transactions' and policyname = 'transactions_select_own') then
    create policy transactions_select_own on public.transactions for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bonus_ledger' and policyname = 'bonus_ledger_select_own') then
    create policy bonus_ledger_select_own on public.bonus_ledger for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'referrals' and policyname = 'referrals_select_own') then
    create policy referrals_select_own on public.referrals for select to authenticated using (referrer_id = (select private.current_app_user_id()) or referred_user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'commissions' and policyname = 'commissions_select_own') then
    create policy commissions_select_own on public.commissions for select to authenticated using (beneficiary_user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'referral_commissions' and policyname = 'referral_commissions_select_own') then
    create policy referral_commissions_select_own on public.referral_commissions for select to authenticated using (beneficiary_user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'scratch_cards' and policyname = 'scratch_cards_select_own') then
    create policy scratch_cards_select_own on public.scratch_cards for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'user_notifications' and policyname = 'user_notifications_select_own') then
    create policy user_notifications_select_own on public.user_notifications for select to authenticated using (is_active and (target_user_id is null or target_user_id = (select private.current_app_user_id())));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'chat_conversations' and policyname = 'chat_conversations_select_own') then
    create policy chat_conversations_select_own on public.chat_conversations for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'chat_messages' and policyname = 'chat_messages_select_own') then
    create policy chat_messages_select_own on public.chat_messages for select to authenticated using (
      exists (
        select 1
        from public.chat_conversations c
        where c.id = chat_messages.conversation_id
          and c.user_id = (select private.current_app_user_id())
      )
    );
  end if;
end $$;
