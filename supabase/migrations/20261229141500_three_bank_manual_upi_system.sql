-- Three-Bank Manual UPI Payment Management System Migration
-- Preserves all existing tables, users, balances, and historical Razorpay records.

-- 1. Three-Bank Receiving UPI Accounts (separate from public.bank_accounts which holds user payout accounts)
create table if not exists public.upi_bank_accounts (
  id bigint generated always as identity primary key,
  slot_number integer not null unique check (slot_number in (1, 2, 3)),
  display_name text not null,
  bank_name text not null default '',
  account_holder text not null default '',
  upi_id text not null default '',
  qr_image_path text not null default '',
  is_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.upi_bank_accounts (slot_number, display_name)
values
  (1, 'Bank 1'),
  (2, 'Bank 2'),
  (3, 'Bank 3')
on conflict (slot_number) do nothing;

-- 2. Payment Settings (Singleton pointing to the single currently active receiving UPI bank)
create table if not exists public.payment_settings (
  id bigint generated always as identity primary key,
  key text not null unique default 'default',
  active_bank_id bigint references public.upi_bank_accounts(id) on delete set null,
  updated_by bigint references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payment_settings_active_bank_id_idx
  on public.payment_settings (active_bank_id);
create index if not exists payment_settings_updated_by_idx
  on public.payment_settings (updated_by);

insert into public.payment_settings (key)
values ('default')
on conflict (key) do nothing;

-- 3. Immutable Payment Intents (locks the active bank snapshot when a user initiates UPI payment)
create table if not exists public.upi_payment_intents (
  id bigint generated always as identity primary key,
  request_code text not null unique,
  user_id bigint not null references public.users(id) on delete cascade,
  plan_id bigint references public.property_plans(id) on delete set null,
  plan_name text not null default '',
  amount numeric(14,2) not null check (amount >= 1),
  bank_account_id bigint not null references public.upi_bank_accounts(id) on delete restrict,
  slot_number integer not null check (slot_number in (1, 2, 3)),
  bank_display_name text not null default '',
  bank_name text not null,
  account_holder text not null default '',
  receiving_upi_id text not null,
  qr_image_path text not null default '',
  upi_link text not null default '',
  status text not null default 'initiated' check (status in ('initiated', 'submitted', 'cancelled')),
  manual_payment_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists upi_payment_intents_user_status_created_idx
  on public.upi_payment_intents (user_id, status, created_at desc);
create index if not exists upi_payment_intents_bank_account_id_idx
  on public.upi_payment_intents (bank_account_id);
create index if not exists upi_payment_intents_plan_id_idx
  on public.upi_payment_intents (plan_id);

-- 4. Manual UPI Payment Submissions
create table if not exists public.manual_payments (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  intent_id bigint references public.upi_payment_intents(id) on delete set null,
  transaction_id text not null unique,
  plan_id bigint references public.property_plans(id) on delete set null,
  plan_name text not null default '',
  amount numeric(14,2) not null check (amount >= 1),
  bank_account_id bigint references public.upi_bank_accounts(id) on delete set null,
  slot_number integer not null check (slot_number in (1, 2, 3)),
  bank_display_name text not null default '',
  bank_name text not null,
  account_holder text not null default '',
  receiving_upi_id text not null,
  qr_image_path text not null default '',
  utr_number text not null,
  normalized_utr text not null,
  screenshot_path text not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  verified_by bigint references public.users(id) on delete set null,
  verified_at timestamptz,
  rejection_reason text not null default '',
  admin_note text not null default '',
  deposit_id bigint references public.deposits(id) on delete set null,
  investment_id bigint references public.investments(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists manual_payments_active_utr_unique_idx
  on public.manual_payments (normalized_utr)
  where status in ('pending', 'verified');

create index if not exists manual_payments_user_created_idx
  on public.manual_payments (user_id, created_at desc);
create index if not exists manual_payments_status_created_idx
  on public.manual_payments (status, created_at desc);
create index if not exists manual_payments_bank_status_created_idx
  on public.manual_payments (bank_account_id, status, created_at desc);
create index if not exists manual_payments_slot_status_created_idx
  on public.manual_payments (slot_number, status, created_at desc);
create index if not exists manual_payments_verified_at_idx
  on public.manual_payments (verified_at desc)
  where status = 'verified';
create index if not exists manual_payments_intent_id_idx on public.manual_payments (intent_id);
create index if not exists manual_payments_plan_id_idx on public.manual_payments (plan_id);
create index if not exists manual_payments_verified_by_idx on public.manual_payments (verified_by);
create index if not exists manual_payments_deposit_id_idx on public.manual_payments (deposit_id);
create index if not exists manual_payments_investment_id_idx on public.manual_payments (investment_id);

-- 5. Payment Audit Logs (Immutable trail of manual payment submissions and admin actions)
create table if not exists public.payment_audit_logs (
  id bigint generated always as identity primary key,
  payment_id bigint not null references public.manual_payments(id) on delete cascade,
  admin_id bigint references public.users(id) on delete set null,
  actor_role text not null default 'admin' check (actor_role in ('user', 'admin')),
  action text not null,
  previous_status text not null default '',
  new_status text not null,
  note text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists payment_audit_logs_payment_created_idx
  on public.payment_audit_logs (payment_id, created_at desc);
create index if not exists payment_audit_logs_admin_id_idx
  on public.payment_audit_logs (admin_id);

-- 6. Extend public.deposits non-destructively to support verified Manual UPI deposits alongside historical Razorpay deposits
alter table public.deposits
  alter column recharge_order_id drop not null,
  alter column razorpay_order_id drop not null,
  alter column razorpay_payment_id drop not null;

alter table public.deposits
  add column if not exists manual_payment_id bigint references public.manual_payments(id) on delete restrict,
  add column if not exists utr_number text,
  add column if not exists normalized_utr text,
  add column if not exists bank_account_id bigint references public.upi_bank_accounts(id) on delete set null,
  add column if not exists bank_name text not null default '',
  add column if not exists receiving_upi_id text not null default '';

create unique index if not exists deposits_manual_payment_id_unique_idx
  on public.deposits (manual_payment_id)
  where manual_payment_id is not null;

create unique index if not exists deposits_normalized_utr_unique_idx
  on public.deposits (normalized_utr)
  where normalized_utr is not null;

create index if not exists deposits_bank_account_id_idx
  on public.deposits (bank_account_id)
  where bank_account_id is not null;

-- Updated-at triggers on mutable new tables
do $$
declare
  tbl text;
  trig_name text;
begin
  foreach tbl in array array[
    'upi_bank_accounts', 'payment_settings', 'upi_payment_intents', 'manual_payments'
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

-- 7. Security & RLS Policies (least privilege; service_role manages writes & admin ops)
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'upi_bank_accounts', 'payment_settings', 'upi_payment_intents', 'manual_payments', 'payment_audit_logs'
  ]
  loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('revoke all on table public.%I from anon, authenticated;', tbl);
  end loop;
end $$;

grant select on table public.upi_payment_intents to authenticated;
grant select on table public.manual_payments to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'upi_bank_accounts' and policyname = 'upi_bank_accounts_service_only') then
    create policy upi_bank_accounts_service_only on public.upi_bank_accounts for all to anon, authenticated using (false) with check (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'payment_settings' and policyname = 'payment_settings_service_only') then
    create policy payment_settings_service_only on public.payment_settings for all to anon, authenticated using (false) with check (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'payment_audit_logs' and policyname = 'payment_audit_logs_service_only') then
    create policy payment_audit_logs_service_only on public.payment_audit_logs for all to anon, authenticated using (false) with check (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'upi_payment_intents' and policyname = 'upi_payment_intents_select_own') then
    create policy upi_payment_intents_select_own on public.upi_payment_intents for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'manual_payments' and policyname = 'manual_payments_select_own') then
    create policy manual_payments_select_own on public.manual_payments for select to authenticated using (user_id = (select private.current_app_user_id()));
  end if;
end $$;

-- 8. Dedicated Storage Buckets: public read-only payment-qr-codes & strictly private payment-screenshots
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'payment-qr-codes',
    'payment-qr-codes',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  ),
  (
    'payment-screenshots',
    'payment-screenshots',
    false,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
  )
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'propvault_payment_qr_read'
  ) then
    create policy propvault_payment_qr_read
      on storage.objects
      for select
      to anon, authenticated
      using (bucket_id = 'payment-qr-codes');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'propvault_payment_screenshots_select_own'
  ) then
    create policy propvault_payment_screenshots_select_own
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'payment-screenshots'
        and (storage.foldername(name))[1] = (select private.current_app_user_id())::text
      );
  end if;
end $$;

-- 9. Atomic RPC Functions for Three-Bank Switching, Intent Snapshots, Submissions, Verification & Analytics

-- 9a. Switch Active Receiving UPI Bank
create or replace function public.rpc_switch_active_upi_bank(
  p_slot_number integer,
  p_admin_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bank public.upi_bank_accounts%rowtype;
  v_settings public.payment_settings%rowtype;
  v_now timestamptz := now();
begin
  insert into public.payment_settings (key) values ('default') on conflict (key) do nothing;

  select * into v_settings
  from public.payment_settings
  where key = 'default'
  for update;

  select * into v_bank
  from public.upi_bank_accounts
  where slot_number = p_slot_number
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Bank slot not found.');
  end if;

  if not v_bank.is_enabled then
    return jsonb_build_object('ok', false, 'status', 400, 'message', format('%s is currently Inactive. Enable it before setting it as Active Payment Account.', v_bank.display_name));
  end if;

  if btrim(v_bank.bank_name) = '' or btrim(v_bank.account_holder) = '' or btrim(v_bank.upi_id) = '' then
    return jsonb_build_object('ok', false, 'status', 400, 'message', format('Please configure Bank Name, Account Holder Name, and UPI ID for %s first.', v_bank.display_name));
  end if;

  update public.payment_settings
  set
    active_bank_id = v_bank.id,
    updated_by = p_admin_id,
    updated_at = v_now
  where id = v_settings.id
  returning * into v_settings;

  return jsonb_build_object(
    'ok', true,
    'status', 200,
    'bank', to_jsonb(v_bank),
    'settings', to_jsonb(v_settings)
  );
end;
$$;

-- 9b. Create Locked Payment Request Snapshot
create or replace function public.rpc_create_upi_payment_intent(
  p_user_id bigint,
  p_amount numeric,
  p_plan_id bigint default null,
  p_request_code text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user public.users%rowtype;
  v_settings public.payment_settings%rowtype;
  v_bank public.upi_bank_accounts%rowtype;
  v_plan public.property_plans%rowtype;
  v_intent public.upi_payment_intents%rowtype;
  v_final_amount numeric(14,2);
  v_plan_name text := '';
  v_req_code text;
begin
  select * into v_user
  from public.users
  where id = p_user_id and role = 'user'
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Account not found.');
  end if;

  if v_user.status = 'suspended' then
    return jsonb_build_object('ok', false, 'status', 403, 'message', 'Your account is suspended.');
  end if;

  select * into v_settings
  from public.payment_settings
  where key = 'default'
  for share;

  if not found or v_settings.active_bank_id is null then
    return jsonb_build_object('ok', false, 'status', 503, 'message', 'No active UPI payment bank is configured right now. Please contact support.');
  end if;

  select * into v_bank
  from public.upi_bank_accounts
  where id = v_settings.active_bank_id and is_enabled = true
  for share;

  if not found or btrim(v_bank.upi_id) = '' or btrim(v_bank.bank_name) = '' then
    return jsonb_build_object('ok', false, 'status', 503, 'message', 'Selected UPI receiving bank is currently inactive. Please try again shortly.');
  end if;

  v_final_amount := round(p_amount::numeric, 2);

  if p_plan_id is not null then
    select * into v_plan
    from public.property_plans
    where id = p_plan_id and is_active = true and is_archived = false;

    if not found then
      return jsonb_build_object('ok', false, 'status', 404, 'message', 'Selected property plan is not available.');
    end if;

    if v_plan.units_sold >= v_plan.total_units_available then
      return jsonb_build_object('ok', false, 'status', 409, 'message', 'All units for this property plan are currently subscribed.');
    end if;

    v_final_amount := round(v_plan.investment_amount::numeric, 2);
    v_plan_name := v_plan.name;
  end if;

  if v_final_amount < 1 then
    return jsonb_build_object('ok', false, 'status', 400, 'message', 'Invalid payment amount.');
  end if;

  v_req_code := coalesce(
    nullif(btrim(coalesce(p_request_code, '')), ''),
    'REQ' || to_char(now(), 'YYMMDDHH24MISS') || lpad(floor(random() * 900 + 100)::integer::text, 3, '0')
  );

  insert into public.upi_payment_intents (
    request_code, user_id, plan_id, plan_name, amount,
    bank_account_id, slot_number, bank_display_name, bank_name, account_holder,
    receiving_upi_id, qr_image_path, status
  )
  values (
    v_req_code,
    p_user_id,
    case when p_plan_id is not null then v_plan.id else null end,
    v_plan_name,
    v_final_amount,
    v_bank.id,
    v_bank.slot_number,
    v_bank.display_name,
    v_bank.bank_name,
    v_bank.account_holder,
    v_bank.upi_id,
    coalesce(v_bank.qr_image_path, ''),
    'initiated'
  )
  returning * into v_intent;

  return jsonb_build_object(
    'ok', true,
    'status', 201,
    'intent', to_jsonb(v_intent)
  );
end;
$$;

-- 9c. Submit Manual UPI Payment (retains original intent bank snapshot strictly; enforces unique UTR)
create or replace function public.rpc_submit_manual_payment(
  p_user_id bigint,
  p_intent_id bigint,
  p_utr_number text,
  p_normalized_utr text,
  p_screenshot_path text,
  p_transaction_id text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user public.users%rowtype;
  v_intent public.upi_payment_intents%rowtype;
  v_mp public.manual_payments%rowtype;
  v_txn_id text;
begin
  select * into v_user
  from public.users
  where id = p_user_id and role = 'user'
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Account not found.');
  end if;

  if v_user.status = 'suspended' then
    return jsonb_build_object('ok', false, 'status', 403, 'message', 'Your account is suspended.');
  end if;

  if length(coalesce(p_normalized_utr, '')) < 6 or length(coalesce(p_normalized_utr, '')) > 35 then
    return jsonb_build_object('ok', false, 'status', 400, 'message', 'Enter a valid UTR / UPI Reference Number (6–35 alphanumeric characters).');
  end if;

  if btrim(coalesce(p_screenshot_path, '')) = '' then
    return jsonb_build_object('ok', false, 'status', 400, 'message', 'Payment screenshot proof is required.');
  end if;

  select * into v_intent
  from public.upi_payment_intents
  where id = p_intent_id and user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Payment request session not found. Please initiate a new UPI payment.');
  end if;

  if v_intent.status = 'submitted' then
    return jsonb_build_object('ok', false, 'status', 409, 'message', 'This payment request has already been submitted for verification.');
  end if;

  if v_intent.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'status', 400, 'message', 'This payment request was cancelled. Please start a new payment request.');
  end if;

  if exists (
    select 1 from public.manual_payments
    where normalized_utr = p_normalized_utr and status in ('pending', 'verified')
  ) or exists (
    select 1 from public.deposits
    where normalized_utr = p_normalized_utr
  ) then
    return jsonb_build_object('ok', false, 'status', 409, 'message', format('UTR %s has already been submitted or verified in the system.', btrim(p_utr_number)));
  end if;

  v_txn_id := coalesce(
    nullif(btrim(coalesce(p_transaction_id, '')), ''),
    'UPI' || to_char(now(), 'YYMMDDHH24MISS') || lpad(floor(random() * 9000 + 1000)::integer::text, 4, '0')
  );

  begin
    insert into public.manual_payments (
      user_id, intent_id, transaction_id, plan_id, plan_name, amount,
      bank_account_id, slot_number, bank_display_name, bank_name, account_holder,
      receiving_upi_id, qr_image_path, utr_number, normalized_utr, screenshot_path, status
    )
    values (
      p_user_id,
      v_intent.id,
      v_txn_id,
      v_intent.plan_id,
      v_intent.plan_name,
      v_intent.amount,
      v_intent.bank_account_id,
      v_intent.slot_number,
      v_intent.bank_display_name,
      v_intent.bank_name,
      v_intent.account_holder,
      v_intent.receiving_upi_id,
      v_intent.qr_image_path,
      btrim(p_utr_number),
      p_normalized_utr,
      btrim(p_screenshot_path),
      'pending'
    )
    returning * into v_mp;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'status', 409, 'message', format('UTR %s has already been submitted or verified.', btrim(p_utr_number)));
  end;

  update public.upi_payment_intents
  set
    status = 'submitted',
    manual_payment_id = v_mp.id
  where id = v_intent.id;

  insert into public.payment_audit_logs (
    payment_id, admin_id, actor_role, action, previous_status, new_status, note, metadata
  )
  values (
    v_mp.id,
    null,
    'user',
    'SUBMITTED',
    '',
    'pending',
    format('Submitted payment ₹%s with UTR %s to %s (%s)', trim(to_char(v_mp.amount, 'FM999,999,990.00')), v_mp.utr_number, v_mp.bank_name, v_mp.receiving_upi_id),
    jsonb_build_object(
      'transactionId', v_mp.transaction_id,
      'intentId', v_intent.id,
      'bankAccountId', v_mp.bank_account_id,
      'slotNumber', v_mp.slot_number,
      'planId', v_mp.plan_id,
      'utrNumber', v_mp.utr_number
    )
  );

  return jsonb_build_object(
    'ok', true,
    'status', 201,
    'payment', to_jsonb(v_mp)
  );
end;
$$;

-- 9d. Atomic Admin Manual Payment Approval (Independent Verification + Credit / Plan Activation + Audit Log + Referral Commission)
create or replace function public.rpc_approve_manual_payment(
  p_payment_id bigint,
  p_admin_id bigint,
  p_note text,
  p_flat_commission numeric,
  p_min_deposit numeric,
  p_require_admin_approval boolean,
  p_commission_mode text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_mp public.manual_payments%rowtype;
  v_user public.users%rowtype;
  v_referrer public.users%rowtype;
  v_plan public.property_plans%rowtype;
  v_inv public.investments%rowtype;
  v_deposit public.deposits%rowtype;
  v_referral public.referrals%rowtype;
  v_now timestamptz := now();
  v_new_balance numeric(14,2);
  v_ref_balance numeric(14,2);
  v_note text;
  v_plan_activated boolean := false;
  v_investment_id bigint := null;
  v_plan_snapshot jsonb;
  v_maturity timestamptz;
  v_masked_mobile text;
  v_comm_status text;
  v_qualified_count integer;
begin
  select * into v_mp
  from public.manual_payments
  where id = p_payment_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Payment record not found.');
  end if;

  if v_mp.status = 'verified' then
    return jsonb_build_object('ok', false, 'status', 409, 'message', 'This payment has already been verified and credited.');
  end if;

  if v_mp.status = 'rejected' then
    return jsonb_build_object('ok', false, 'status', 409, 'message', 'Rejected payments cannot be approved.');
  end if;

  if exists (
    select 1 from public.manual_payments
    where normalized_utr = v_mp.normalized_utr
      and status = 'verified'
      and id <> v_mp.id
  ) or exists (
    select 1 from public.deposits
    where normalized_utr = v_mp.normalized_utr
  ) then
    return jsonb_build_object('ok', false, 'status', 409, 'message', format('Duplicate UTR %s is already verified on another transaction.', v_mp.utr_number));
  end if;

  v_note := coalesce(
    nullif(btrim(coalesce(p_note, '')), ''),
    format('Verified against %s (%s) statement · UTR %s', v_mp.bank_name, v_mp.receiving_upi_id, v_mp.utr_number)
  );

  select * into v_user
  from public.users
  where id = v_mp.user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Investor user record not found.');
  end if;

  -- Record verified deposit first so FK references cleanly
  insert into public.deposits (
    user_id, manual_payment_id, utr_number, normalized_utr,
    bank_account_id, bank_name, receiving_upi_id,
    amount, transaction_fee, gst_amount, payable_amount,
    payment_method, status, verified_at
  )
  values (
    v_mp.user_id, v_mp.id, v_mp.utr_number, v_mp.normalized_utr,
    v_mp.bank_account_id, v_mp.bank_name, v_mp.receiving_upi_id,
    v_mp.amount, 0, 0, v_mp.amount,
    'manual_upi', 'verified', v_now
  )
  returning * into v_deposit;

  v_new_balance := v_user.wallet_balance + v_mp.amount;

  update public.users
  set
    wallet_balance = v_new_balance,
    total_deposited = total_deposited + v_mp.amount
  where id = v_user.id
  returning * into v_user;

  insert into public.transactions (
    user_id, type, direction, amount, balance_after, status, title, description, reference_id, meta
  )
  values (
    v_mp.user_id,
    'recharge',
    'credit',
    v_mp.amount,
    v_new_balance,
    'completed',
    format('Verified UPI Payment · %s', v_mp.bank_name),
    format('Txn %s · UTR %s · %s', v_mp.transaction_id, v_mp.utr_number, v_mp.receiving_upi_id),
    v_mp.transaction_id,
    jsonb_build_object(
      'manualPaymentId', v_mp.id,
      'depositId', v_deposit.id,
      'bankAccountId', v_mp.bank_account_id,
      'slotNumber', v_mp.slot_number,
      'bankName', v_mp.bank_name,
      'receivingUpiId', v_mp.receiving_upi_id,
      'utrNumber', v_mp.utr_number,
      'verifiedByAdmin', p_admin_id
    )
  );

  -- If payment was for a specific Property Plan, activate plan immediately using verified funds
  if v_mp.plan_id is not null then
    select * into v_plan
    from public.property_plans
    where id = v_mp.plan_id
      and is_active = true
      and is_archived = false
    for update;

    if found
       and v_plan.units_sold < v_plan.total_units_available
       and v_new_balance >= v_plan.investment_amount
       and round(v_plan.investment_amount::numeric, 2) = round(v_mp.amount::numeric, 2) then

      v_new_balance := v_new_balance - v_plan.investment_amount;

      update public.users
      set
        wallet_balance = v_new_balance,
        total_invested = total_invested + v_plan.investment_amount
      where id = v_user.id
      returning * into v_user;

      update public.property_plans
      set units_sold = units_sold + 1
      where id = v_plan.id;

      v_maturity := v_now + (v_plan.duration_days || ' days')::interval;
      v_plan_snapshot := jsonb_build_object(
        'name', v_plan.name,
        'location', v_plan.location,
        'imageUrl', v_plan.image_url,
        'durationDays', v_plan.duration_days,
        'expectedDailyReturn', v_plan.expected_daily_return,
        'expectedTotalReturn', v_plan.expected_total_return,
        'payoutFrequency', v_plan.payout_frequency
      );

      insert into public.investments (
        user_id, plan_id, plan_snapshot, invested_amount,
        start_date, maturity_date, status, days_credited, total_yield_credited
      )
      values (
        v_user.id, v_plan.id, v_plan_snapshot, v_plan.investment_amount,
        v_now, v_maturity, 'active', 0, 0
      )
      returning * into v_inv;

      v_investment_id := v_inv.id;
      v_plan_activated := true;

      insert into public.transactions (
        user_id, type, direction, amount, balance_after, status, title, description, reference_id, meta
      )
      values (
        v_user.id,
        'investment',
        'debit',
        v_plan.investment_amount,
        v_new_balance,
        'completed',
        format('Invested in %s', v_plan.name),
        format('%s · %s-day cycle · Activated from UPI %s', v_plan.location, v_plan.duration_days, v_mp.transaction_id),
        v_inv.id::text,
        jsonb_build_object('planId', v_plan.id, 'investmentId', v_inv.id, 'manualPaymentId', v_mp.id)
      );
    else
      v_note := v_note || ' (Plan allocation unavailable at approval; verified amount credited to wallet balance)';
    end if;
  end if;

  update public.manual_payments
  set
    status = 'verified',
    verified_by = p_admin_id,
    verified_at = v_now,
    admin_note = v_note,
    deposit_id = v_deposit.id,
    investment_id = v_investment_id
  where id = v_mp.id
  returning * into v_mp;

  insert into public.payment_audit_logs (
    payment_id, admin_id, actor_role, action, previous_status, new_status, note, metadata
  )
  values (
    v_mp.id,
    p_admin_id,
    'admin',
    'APPROVED',
    'pending',
    'verified',
    v_note,
    jsonb_build_object(
      'depositId', v_deposit.id,
      'investmentId', v_investment_id,
      'planActivated', v_plan_activated,
      'amount', v_mp.amount,
      'utrNumber', v_mp.utr_number,
      'bankAccountId', v_mp.bank_account_id,
      'bankName', v_mp.bank_name,
      'receivingUpiId', v_mp.receiving_upi_id
    )
  );

  insert into public.user_notifications (title, message, type, target_user_id, created_by)
  values (
    format('Payment %s Verified', v_mp.transaction_id),
    case
      when v_plan_activated then format('Your UPI payment of ₹%s (UTR %s) was verified and plan "%s" is now active.', trim(to_char(v_mp.amount, 'FM999,999,990')), v_mp.utr_number, v_mp.plan_name)
      else format('Your UPI payment of ₹%s (UTR %s) was verified and credited to your wallet balance.', trim(to_char(v_mp.amount, 'FM999,999,990')), v_mp.utr_number)
    end,
    'alert',
    v_mp.user_id,
    p_admin_id
  );

  -- Referral deposit commission check (identical verified-deposit criteria)
  if p_commission_mode = 'flat_deposit'
     and v_user.referred_by is not null
     and v_user.referred_by <> v_user.id
     and v_mp.amount >= p_min_deposit
     and p_flat_commission > 0 then

    select * into v_referrer
    from public.users
    where id = v_user.referred_by
    for update;

    if found then
      v_masked_mobile := case
        when length(v_user.mobile_number) >= 7 then substr(v_user.mobile_number, 1, 3) || '****' || right(v_user.mobile_number, 3)
        else v_user.mobile_number
      end;

      insert into public.referrals (
        referrer_id, referred_user_id, referred_name, referred_mobile_masked, referral_code_used, level, status
      )
      values (
        v_referrer.id, v_user.id, coalesce(nullif(v_user.full_name, ''), 'Investor'),
        v_masked_mobile, coalesce(nullif(v_referrer.referral_code, ''), 'DIRECT'), 1, 'registered'
      )
      on conflict (referred_user_id) do nothing;

      select * into v_referral
      from public.referrals
      where referred_user_id = v_user.id
      for update;

      if not exists (
        select 1 from public.commissions
        where beneficiary_user_id = v_referrer.id
          and source_user_id = v_user.id
          and deposit_id is not null
      ) then
        if v_referral.status <> 'qualified' then
          update public.referrals
          set
            status = 'qualified',
            qualifying_deposit_id = v_deposit.id,
            qualifying_plan_name = coalesce(nullif(v_mp.plan_name, ''), 'Verified UPI Deposit'),
            purchase_amount = greatest(purchase_amount, v_mp.amount),
            deposit_amount = greatest(deposit_amount, v_mp.amount),
            qualified_at = coalesce(qualified_at, v_now)
          where id = v_referral.id;
        end if;

        v_comm_status := case when p_require_admin_approval then 'pending' else 'approved' end;

        insert into public.commissions (
          beneficiary_user_id, source_user_id, referral_id, deposit_id,
          referral_name, source_mobile_masked, plan_name, purchase_amount,
          level, rate_percent, commission_amount, status, credited_at
        )
        values (
          v_referrer.id,
          v_user.id,
          v_referral.id,
          v_deposit.id,
          coalesce(nullif(v_user.full_name, ''), 'Partner'),
          v_masked_mobile,
          format('Verified UPI Deposit (Min ₹%s+)', trim(to_char(p_min_deposit, 'FM999,999,990'))),
          v_mp.amount,
          1,
          0,
          p_flat_commission,
          v_comm_status,
          case when p_require_admin_approval then null else v_now end
        );

        select count(*)::integer into v_qualified_count
        from public.referrals
        where referrer_id = v_referrer.id and status = 'qualified';

        if p_require_admin_approval then
          update public.users
          set
            pending_commission_balance = pending_commission_balance + p_flat_commission,
            successful_referrals_count = greatest(successful_referrals_count, v_qualified_count)
          where id = v_referrer.id;

          insert into public.transactions (
            user_id, type, direction, amount, balance_after, status, title, description, reference_id, meta
          )
          values (
            v_referrer.id,
            'referral_commission',
            'credit',
            p_flat_commission,
            v_referrer.wallet_balance,
            'pending',
            'Referral Bonus Pending Approval',
            format('From %s verified UPI deposit · Pending review', coalesce(nullif(v_user.full_name, ''), 'Partner')),
            v_deposit.id::text,
            jsonb_build_object('depositId', v_deposit.id, 'sourceUserId', v_user.id, 'level', 1)
          );
        else
          v_ref_balance := v_referrer.wallet_balance + p_flat_commission;

          update public.users
          set
            wallet_balance = v_ref_balance,
            cleared_commission_balance = cleared_commission_balance + p_flat_commission,
            total_referral_commission = total_referral_commission + p_flat_commission,
            total_earnings = total_earnings + p_flat_commission,
            successful_referrals_count = greatest(successful_referrals_count, v_qualified_count)
          where id = v_referrer.id;

          insert into public.transactions (
            user_id, type, direction, amount, balance_after, status, title, description, reference_id, meta
          )
          values (
            v_referrer.id,
            'referral_commission',
            'credit',
            p_flat_commission,
            v_ref_balance,
            'completed',
            'Referral Deposit Reward',
            format('₹%s earned from %s verified deposit', trim(to_char(p_flat_commission, 'FM999,999,990')), coalesce(nullif(v_user.full_name, ''), 'Partner')),
            v_deposit.id::text,
            jsonb_build_object('depositId', v_deposit.id, 'sourceUserId', v_user.id, 'level', 1)
          );
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', 200,
    'payment', to_jsonb(v_mp),
    'deposit', to_jsonb(v_deposit),
    'investment', case when v_plan_activated then to_jsonb(v_inv) else null end,
    'planActivated', v_plan_activated,
    'walletBalance', v_new_balance
  );
end;
$$;

-- 9e. Atomic Admin Manual Payment Rejection (never credits balances)
create or replace function public.rpc_reject_manual_payment(
  p_payment_id bigint,
  p_admin_id bigint,
  p_reason text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_mp public.manual_payments%rowtype;
  v_now timestamptz := now();
  v_reason text;
begin
  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if v_reason is null then
    return jsonb_build_object('ok', false, 'status', 400, 'message', 'Rejection reason is required.');
  end if;

  select * into v_mp
  from public.manual_payments
  where id = p_payment_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Payment record not found.');
  end if;

  if v_mp.status <> 'pending' then
    return jsonb_build_object('ok', false, 'status', 409, 'message', format('Payment is already finalized (%s).', v_mp.status));
  end if;

  update public.manual_payments
  set
    status = 'rejected',
    verified_by = p_admin_id,
    verified_at = v_now,
    rejection_reason = v_reason,
    admin_note = v_reason
  where id = v_mp.id
  returning * into v_mp;

  insert into public.payment_audit_logs (
    payment_id, admin_id, actor_role, action, previous_status, new_status, note, metadata
  )
  values (
    v_mp.id,
    p_admin_id,
    'admin',
    'REJECTED',
    'pending',
    'rejected',
    v_reason,
    jsonb_build_object('amount', v_mp.amount, 'utrNumber', v_mp.utr_number, 'bankName', v_mp.bank_name)
  );

  insert into public.user_notifications (title, message, type, target_user_id, created_by)
  values (
    format('Payment %s Rejected', v_mp.transaction_id),
    format('Your UPI payment submission of ₹%s (UTR %s) could not be verified: %s', trim(to_char(v_mp.amount, 'FM999,999,990')), v_mp.utr_number, v_reason),
    'alert',
    v_mp.user_id,
    p_admin_id
  );

  return jsonb_build_object(
    'ok', true,
    'status', 200,
    'payment', to_jsonb(v_mp)
  );
end;
$$;

-- 9f. Database-level Bank Collection Analytics Aggregation
create or replace function public.rpc_admin_bank_collection_analytics(
  p_bank_id bigint default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_tz text default 'Asia/Kolkata'
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_active_bank_id bigint;
  v_now_local timestamp := now() at time zone coalesce(nullif(p_tz, ''), 'Asia/Kolkata');
  v_today_start timestamptz := (date_trunc('day', v_now_local) at time zone coalesce(nullif(p_tz, ''), 'Asia/Kolkata'));
  v_yesterday_start timestamptz := ((date_trunc('day', v_now_local) - interval '1 day') at time zone coalesce(nullif(p_tz, ''), 'Asia/Kolkata'));
  v_week_start timestamptz := (date_trunc('week', v_now_local) at time zone coalesce(nullif(p_tz, ''), 'Asia/Kolkata'));
  v_month_start timestamptz := (date_trunc('month', v_now_local) at time zone coalesce(nullif(p_tz, ''), 'Asia/Kolkata'));
  v_year_start timestamptz := (date_trunc('year', v_now_local) at time zone coalesce(nullif(p_tz, ''), 'Asia/Kolkata'));
  v_tz text := coalesce(nullif(p_tz, ''), 'Asia/Kolkata');
  v_daily_start timestamptz;
  v_daily_end timestamptz;
  v_bank_cards jsonb;
  v_overall jsonb;
  v_daily_series jsonb;
  v_monthly_series jsonb;
begin
  select active_bank_id into v_active_bank_id
  from public.payment_settings
  where key = 'default'
  limit 1;

  v_daily_end := coalesce(p_to, now());
  v_daily_start := greatest(
    coalesce(p_from, (date_trunc('day', v_now_local) - interval '13 days') at time zone v_tz),
    v_daily_end - interval '90 days'
  );

  -- 1. All 3 Bank Summary Cards (filtered by date window; matches selected bank if p_bank_id provided)
  with scoped_date as (
    select
      mp.*,
      case when mp.status = 'verified' then coalesce(mp.verified_at, mp.created_at) else mp.created_at end as effective_at
    from public.manual_payments mp
    where (p_from is null or (case when mp.status = 'verified' then coalesce(mp.verified_at, mp.created_at) else mp.created_at end) >= p_from)
      and (p_to is null or (case when mp.status = 'verified' then coalesce(mp.verified_at, mp.created_at) else mp.created_at end) <= p_to)
  ),
  agg as (
    select
      coalesce(sd.bank_account_id, 0) as bank_id_key,
      sd.slot_number,
      count(*)::integer as total_submissions,
      count(*) filter (where sd.status = 'verified')::integer as verified_count,
      count(*) filter (where sd.status = 'pending')::integer as pending_count,
      count(*) filter (where sd.status = 'rejected')::integer as rejected_count,
      coalesce(sum(sd.amount) filter (where sd.status = 'verified'), 0) as total_received,
      coalesce(sum(sd.amount) filter (where sd.status = 'pending'), 0) as pending_amount,
      coalesce(sum(sd.amount) filter (where sd.status = 'rejected'), 0) as rejected_amount
    from scoped_date sd
    group by coalesce(sd.bank_account_id, 0), sd.slot_number
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id::text,
    'bankId', b.id,
    'slotNumber', b.slot_number,
    'displayName', b.display_name,
    'bankName', b.bank_name,
    'accountHolder', b.account_holder,
    'upiId', b.upi_id,
    'isEnabled', b.is_enabled,
    'isActive', (b.id = v_active_bank_id),
    'matchesFilter', (p_bank_id is null or b.id = p_bank_id),
    'totalSubmissions', coalesce(a.total_submissions, 0),
    'verifiedCount', coalesce(a.verified_count, 0),
    'pendingCount', coalesce(a.pending_count, 0),
    'rejectedCount', coalesce(a.rejected_count, 0),
    'totalReceived', coalesce(a.total_received, 0),
    'pendingAmount', coalesce(a.pending_amount, 0),
    'rejectedAmount', coalesce(a.rejected_amount, 0)
  ) order by b.slot_number asc), '[]'::jsonb)
  into v_bank_cards
  from public.upi_bank_accounts b
  left join agg a on (a.bank_id_key = b.id or (a.bank_id_key = 0 and a.slot_number = b.slot_number));

  -- 2. Overall Collection Summary (respecting bank + date filter) + Calendar Period Totals (respecting bank filter)
  with bank_filtered as (
    select
      mp.*,
      case when mp.status = 'verified' then coalesce(mp.verified_at, mp.created_at) else mp.created_at end as effective_at
    from public.manual_payments mp
    where (p_bank_id is null or mp.bank_account_id = p_bank_id)
  ),
  date_filtered as (
    select *
    from bank_filtered bf
    where (p_from is null or bf.effective_at >= p_from)
      and (p_to is null or bf.effective_at <= p_to)
  )
  select jsonb_build_object(
    'totalCollection', coalesce((select sum(amount) from date_filtered where status = 'verified'), 0),
    'totalSubmissions', coalesce((select count(*)::integer from date_filtered), 0),
    'totalVerifiedCount', coalesce((select count(*)::integer from date_filtered where status = 'verified'), 0),
    'totalPendingCount', coalesce((select count(*)::integer from date_filtered where status = 'pending'), 0),
    'totalPendingAmount', coalesce((select sum(amount) from date_filtered where status = 'pending'), 0),
    'totalRejectedCount', coalesce((select count(*)::integer from date_filtered where status = 'rejected'), 0),
    'totalRejectedAmount', coalesce((select sum(amount) from date_filtered where status = 'rejected'), 0),
    'todayCollection', coalesce((select sum(amount) from bank_filtered where status = 'verified' and effective_at >= v_today_start), 0),
    'yesterdayCollection', coalesce((select sum(amount) from bank_filtered where status = 'verified' and effective_at >= v_yesterday_start and effective_at < v_today_start), 0),
    'thisWeekCollection', coalesce((select sum(amount) from bank_filtered where status = 'verified' and effective_at >= v_week_start), 0),
    'thisMonthCollection', coalesce((select sum(amount) from bank_filtered where status = 'verified' and effective_at >= v_month_start), 0),
    'thisYearCollection', coalesce((select sum(amount) from bank_filtered where status = 'verified' and effective_at >= v_year_start), 0)
  )
  into v_overall;

  -- 3. Daily Payment Collection Chart (verified payments in IST day buckets)
  with days as (
    select generate_series(
      date_trunc('day', v_daily_start at time zone v_tz)::date,
      date_trunc('day', v_daily_end at time zone v_tz)::date,
      interval '1 day'
    )::date as day_date
  ),
  daily_agg as (
    select
      (coalesce(mp.verified_at, mp.created_at) at time zone v_tz)::date as day_date,
      coalesce(sum(mp.amount), 0) as amount,
      count(*)::integer as count
    from public.manual_payments mp
    where mp.status = 'verified'
      and (p_bank_id is null or mp.bank_account_id = p_bank_id)
      and coalesce(mp.verified_at, mp.created_at) >= v_daily_start
      and coalesce(mp.verified_at, mp.created_at) <= v_daily_end
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'dateKey', to_char(d.day_date, 'YYYY-MM-DD'),
    'date', to_char(d.day_date, 'DD Mon'),
    'amount', coalesce(da.amount, 0),
    'count', coalesce(da.count, 0)
  ) order by d.day_date asc), '[]'::jsonb)
  into v_daily_series
  from days d
  left join daily_agg da on da.day_date = d.day_date;

  -- 4. Monthly Collection Trend (last 6 months in IST)
  with months as (
    select generate_series(
      date_trunc('month', v_now_local)::date - interval '5 months',
      date_trunc('month', v_now_local)::date,
      interval '1 month'
    )::date as month_date
  ),
  monthly_agg as (
    select
      date_trunc('month', coalesce(mp.verified_at, mp.created_at) at time zone v_tz)::date as month_date,
      coalesce(sum(mp.amount), 0) as amount,
      count(*)::integer as count
    from public.manual_payments mp
    where mp.status = 'verified'
      and (p_bank_id is null or mp.bank_account_id = p_bank_id)
      and coalesce(mp.verified_at, mp.created_at) >= ((date_trunc('month', v_now_local) - interval '5 months') at time zone v_tz)
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'monthKey', to_char(m.month_date, 'YYYY-MM'),
    'month', to_char(m.month_date, 'Mon YY'),
    'amount', coalesce(ma.amount, 0),
    'count', coalesce(ma.count, 0)
  ) order by m.month_date asc), '[]'::jsonb)
  into v_monthly_series
  from months m
  left join monthly_agg ma on ma.month_date = m.month_date;

  return jsonb_build_object(
    'activeBankId', case when v_active_bank_id is null then null else v_active_bank_id::text end,
    'bankCards', v_bank_cards,
    'overall', v_overall,
    'dailyCollection', v_daily_series,
    'monthlyTrend', v_monthly_series
  );
end;
$$;

-- Restrict RPC execution strictly to service_role
revoke all on function public.rpc_switch_active_upi_bank(integer, bigint) from public, anon, authenticated;
grant execute on function public.rpc_switch_active_upi_bank(integer, bigint) to service_role;

revoke all on function public.rpc_create_upi_payment_intent(bigint, numeric, bigint, text) from public, anon, authenticated;
grant execute on function public.rpc_create_upi_payment_intent(bigint, numeric, bigint, text) to service_role;

revoke all on function public.rpc_submit_manual_payment(bigint, bigint, text, text, text, text) from public, anon, authenticated;
grant execute on function public.rpc_submit_manual_payment(bigint, bigint, text, text, text, text) to service_role;

revoke all on function public.rpc_approve_manual_payment(bigint, bigint, text, numeric, numeric, boolean, text) from public, anon, authenticated;
grant execute on function public.rpc_approve_manual_payment(bigint, bigint, text, numeric, numeric, boolean, text) to service_role;

revoke all on function public.rpc_reject_manual_payment(bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.rpc_reject_manual_payment(bigint, bigint, text) to service_role;

revoke all on function public.rpc_admin_bank_collection_analytics(bigint, timestamptz, timestamptz, text) from public, anon, authenticated;
grant execute on function public.rpc_admin_bank_collection_analytics(bigint, timestamptz, timestamptz, text) to service_role;
