-- PropVault Realty migration: Special Account support, security hardening,
-- Storage buckets, and atomic service_role financial RPC functions.

-- 1. Add Special Account fields on public.users
alter table public.users
  add column if not exists is_special_account boolean not null default false,
  add column if not exists special_account_enabled_at timestamptz,
  add column if not exists special_account_note text not null default '';

create index if not exists users_is_special_account_idx
  on public.users (is_special_account)
  where is_special_account;

-- 2. Resolve Supabase security advisor lints cleanly
do $$
begin
  if exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname = 'rls_auto_enable'
  ) then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'platform_configs'
      and policyname = 'platform_configs_service_only'
  ) then
    create policy platform_configs_service_only
      on public.platform_configs
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'admin_audit_logs'
      and policyname = 'admin_audit_logs_service_only'
  ) then
    create policy admin_audit_logs_service_only
      on public.admin_audit_logs
      for all
      to anon, authenticated
      using (false)
      with check (false);
  end if;
end $$;

-- 3. Create Supabase Storage buckets for uploaded property assets, chat images & withdrawal proofs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'property-assets',
    'property-assets',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
  ),
  (
    'chat-images',
    'chat-images',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  ),
  (
    'withdrawal-proofs',
    'withdrawal-proofs',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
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
      and policyname = 'propvault_public_assets_read'
  ) then
    create policy propvault_public_assets_read
      on storage.objects
      for select
      to anon, authenticated
      using (bucket_id in ('property-assets', 'chat-images', 'withdrawal-proofs'));
  end if;
end $$;

-- 4. Atomic Postgres Financial RPC Functions (service_role only)

-- 4a. Atomic Plan Investment
create or replace function public.rpc_invest_in_plan(
  p_user_id bigint,
  p_plan_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user public.users%rowtype;
  v_plan public.property_plans%rowtype;
  v_inv public.investments%rowtype;
  v_now timestamptz := now();
  v_maturity timestamptz;
  v_new_balance numeric(14,2);
  v_snapshot jsonb;
begin
  select * into v_user
  from public.users
  where id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Account not found.');
  end if;

  if v_user.status = 'suspended' then
    return jsonb_build_object('ok', false, 'status', 403, 'message', 'Your account is suspended.');
  end if;

  select * into v_plan
  from public.property_plans
  where id = p_plan_id and is_active = true and is_archived = false
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Selected property plan is not available.');
  end if;

  if v_plan.units_sold >= v_plan.total_units_available then
    return jsonb_build_object('ok', false, 'status', 409, 'message', 'All units for this property allocation are currently subscribed.');
  end if;

  if v_user.wallet_balance < v_plan.investment_amount then
    return jsonb_build_object(
      'ok', false,
      'status', 400,
      'message', format('Insufficient wallet balance. You need ₹%s to invest in this plan.', trim(to_char(v_plan.investment_amount, 'FM999,999,990')))
    );
  end if;

  v_new_balance := v_user.wallet_balance - v_plan.investment_amount;

  update public.users
  set
    wallet_balance = v_new_balance,
    total_invested = total_invested + v_plan.investment_amount
  where id = p_user_id;

  update public.property_plans
  set units_sold = units_sold + 1
  where id = p_plan_id;

  v_maturity := v_now + (v_plan.duration_days || ' days')::interval;
  v_snapshot := jsonb_build_object(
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
    p_user_id, p_plan_id, v_snapshot, v_plan.investment_amount,
    v_now, v_maturity, 'active', 0, 0
  )
  returning * into v_inv;

  insert into public.transactions (
    user_id, type, direction, amount, balance_after, status, title, description, reference_id, meta
  )
  values (
    p_user_id,
    'investment',
    'debit',
    v_plan.investment_amount,
    v_new_balance,
    'completed',
    format('Invested in %s', v_plan.name),
    format('%s · %s-day cycle', v_plan.location, v_plan.duration_days),
    v_inv.id::text,
    jsonb_build_object('planId', v_plan.id, 'investmentId', v_inv.id)
  );

  return jsonb_build_object(
    'ok', true,
    'status', 201,
    'investment', to_jsonb(v_inv),
    'walletBalance', v_new_balance
  );
end;
$$;

-- 4b. Atomic Investment Maturity Settlement
create or replace function public.rpc_settle_matured_investment(
  p_user_id bigint,
  p_investment_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_inv public.investments%rowtype;
  v_user public.users%rowtype;
  v_now timestamptz := now();
  v_duration integer;
  v_daily numeric(14,2);
  v_expected_total numeric(14,2);
  v_claimable_days integer;
  v_claimable_amount numeric(14,2);
  v_new_balance numeric(14,2);
begin
  select * into v_inv
  from public.investments
  where id = p_investment_id and user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Investment record not found.');
  end if;

  if v_inv.status <> 'active' then
    return jsonb_build_object(
      'ok', true,
      'investment', to_jsonb(v_inv),
      'creditedAmount', 0,
      'creditedDays', 0,
      'isMaturedByTime', true
    );
  end if;

  v_duration := greatest(1, coalesce((v_inv.plan_snapshot->>'durationDays')::integer, 1));
  v_daily := coalesce((v_inv.plan_snapshot->>'expectedDailyReturn')::numeric, 0);
  v_expected_total := coalesce(
    (v_inv.plan_snapshot->>'expectedTotalReturn')::numeric,
    v_daily * v_duration
  );

  if v_now < v_inv.maturity_date then
    return jsonb_build_object(
      'ok', true,
      'investment', to_jsonb(v_inv),
      'creditedAmount', 0,
      'creditedDays', 0,
      'isMaturedByTime', false
    );
  end if;

  v_claimable_days := greatest(0, v_duration - coalesce(v_inv.days_credited, 0));
  v_claimable_amount := case
    when v_claimable_days > 0 then greatest(0, v_expected_total - coalesce(v_inv.total_yield_credited, 0))
    else 0
  end;

  update public.investments
  set
    days_credited = coalesce(days_credited, 0) + v_claimable_days,
    total_yield_credited = coalesce(total_yield_credited, 0) + v_claimable_amount,
    last_credited_at = v_now,
    status = 'matured',
    matured_at = v_now
  where id = v_inv.id
  returning * into v_inv;

  select * into v_user from public.users where id = p_user_id for update;
  v_new_balance := v_user.wallet_balance + v_claimable_amount;

  update public.users
  set
    wallet_balance = v_new_balance,
    total_earnings = total_earnings + v_claimable_amount
  where id = p_user_id;

  if v_claimable_amount > 0 then
    insert into public.transactions (
      user_id, type, direction, amount, balance_after, status, title, description, reference_id, meta
    )
    values (
      p_user_id,
      'yield',
      'credit',
      v_claimable_amount,
      v_new_balance,
      'completed',
      format('Cycle Completed Payout — %s', coalesce(v_inv.plan_snapshot->>'name', 'Plan')),
      format('Full %s-day cycle completed (%s/%s days settled)', v_duration, v_inv.days_credited, v_duration),
      v_inv.id::text,
      jsonb_build_object('investmentId', v_inv.id, 'daysCredited', v_claimable_days, 'totalDaysCredited', v_inv.days_credited)
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'investment', to_jsonb(v_inv),
    'creditedAmount', v_claimable_amount,
    'creditedDays', v_claimable_days,
    'walletBalance', v_new_balance,
    'isMaturedByTime', true
  );
end;
$$;

-- 4c. Atomic Recharge Verification + Deposit-Only Referral Reward
create or replace function public.rpc_verify_recharge_and_credit(
  p_order_id text,
  p_payment_id text,
  p_signature text,
  p_flat_commission numeric,
  p_min_deposit numeric,
  p_require_admin_approval boolean,
  p_commission_mode text,
  p_reconciled_by_admin bigint default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order public.recharge_orders%rowtype;
  v_user public.users%rowtype;
  v_referrer public.users%rowtype;
  v_deposit public.deposits%rowtype;
  v_referral public.referrals%rowtype;
  v_now timestamptz := now();
  v_new_balance numeric(14,2);
  v_ref_balance numeric(14,2);
  v_tx_title text;
  v_comm_status text;
  v_masked_mobile text;
  v_qualified_count integer;
begin
  select * into v_order
  from public.recharge_orders
  where razorpay_order_id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Recharge order not found.');
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object('ok', false, 'status', 409, 'message', 'This payment has already been verified and credited.');
  end if;

  if exists (select 1 from public.recharge_orders where razorpay_payment_id = p_payment_id) then
    return jsonb_build_object('ok', false, 'status', 409, 'message', 'This Razorpay payment ID has already been processed.');
  end if;

  update public.recharge_orders
  set
    status = 'paid',
    razorpay_payment_id = p_payment_id,
    razorpay_signature = coalesce(nullif(p_signature, ''), razorpay_signature),
    verified_at = v_now
  where id = v_order.id
  returning * into v_order;

  select * into v_user
  from public.users
  where id = v_order.user_id
  for update;

  v_new_balance := v_user.wallet_balance + v_order.amount;

  update public.users
  set
    wallet_balance = v_new_balance,
    total_deposited = total_deposited + v_order.amount
  where id = v_user.id
  returning * into v_user;

  insert into public.deposits (
    user_id, recharge_order_id, razorpay_order_id, razorpay_payment_id,
    amount, transaction_fee, gst_amount, payable_amount,
    payment_method, status, verified_at
  )
  values (
    v_order.user_id, v_order.id, v_order.razorpay_order_id, p_payment_id,
    v_order.amount, v_order.transaction_fee, v_order.gst_amount,
    greatest(1, coalesce(nullif(v_order.payable_amount, 0), v_order.amount)),
    'razorpay', 'verified', v_now
  )
  on conflict (razorpay_payment_id) do update set status = 'verified'
  returning * into v_deposit;

  v_tx_title := case
    when p_reconciled_by_admin is not null then 'Wallet Recharge (Admin Razorpay Reconcile)'
    else 'Wallet Recharge via Razorpay'
  end;

  insert into public.transactions (
    user_id, type, direction, amount, balance_after, status, title, description, reference_id, meta
  )
  values (
    v_order.user_id,
    'recharge',
    'credit',
    v_order.amount,
    v_new_balance,
    'completed',
    v_tx_title,
    format('Payment %s verified · Net wallet credit', p_payment_id),
    p_payment_id,
    jsonb_build_object(
      'razorpayOrderId', v_order.razorpay_order_id,
      'razorpayPaymentId', p_payment_id,
      'transactionFee', v_order.transaction_fee,
      'gstAmount', v_order.gst_amount,
      'totalFee', v_order.total_fee,
      'payableAmount', v_order.payable_amount,
      'reconciledByAdmin', p_reconciled_by_admin
    )
  );

  -- Referral commission strictly after verified deposit >= minDepositAmount
  if p_commission_mode = 'flat_deposit'
     and v_user.referred_by is not null
     and v_user.referred_by <> v_user.id
     and v_order.amount >= p_min_deposit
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
            qualifying_plan_name = 'Verified Deposit',
            purchase_amount = greatest(purchase_amount, v_order.amount),
            deposit_amount = greatest(deposit_amount, v_order.amount),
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
          format('Verified Deposit (Min ₹%s+)', trim(to_char(p_min_deposit, 'FM999,999,990'))),
          v_order.amount,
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
            format('From %s deposit · Pending review', coalesce(nullif(v_user.full_name, ''), 'Partner')),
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
    'order', to_jsonb(v_order),
    'deposit', to_jsonb(v_deposit),
    'walletBalance', v_new_balance
  );
end;
$$;

-- 4d. Atomic Manual Withdrawal Creation
create or replace function public.rpc_create_withdrawal(
  p_user_id bigint,
  p_bank_account_id bigint,
  p_amount numeric,
  p_fee_percent numeric,
  p_from_bonus numeric,
  p_idempotency_key text,
  p_eligibility_snapshot jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user public.users%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_existing public.withdrawals%rowtype;
  v_wd public.withdrawals%rowtype;
  v_now timestamptz := now();
  v_from_wallet numeric(14,2);
  v_fee numeric(14,2);
  v_net numeric(14,2);
  v_counter integer;
  v_req_id text;
  v_ref_code text;
  v_new_wallet numeric(14,2);
  v_new_bonus numeric(14,2);
  v_bank_snapshot jsonb;
begin
  if p_idempotency_key is not null and btrim(p_idempotency_key) <> '' then
    select * into v_existing
    from public.withdrawals
    where user_id = p_user_id and idempotency_key = p_idempotency_key
    limit 1;

    if found then
      return jsonb_build_object('ok', true, 'idempotent', true, 'status', 200, 'withdrawal', to_jsonb(v_existing));
    end if;
  end if;

  select * into v_user
  from public.users
  where id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'message', 'Account not found.');
  end if;

  select * into v_bank
  from public.bank_accounts
  where id = p_bank_account_id and user_id = p_user_id;

  if not found then
    return jsonb_build_object('ok', false, 'status', 400, 'message', 'Selected bank account was not found.');
  end if;

  select * into v_existing
  from public.withdrawals
  where user_id = p_user_id
    and amount = p_amount
    and status = 'pending'
    and created_at >= (v_now - interval '15 seconds')
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', false,
      'status', 409,
      'message', format('A withdrawal request (%s) for this amount was just submitted.', coalesce(nullif(v_existing.request_id, ''), v_existing.reference_code))
    );
  end if;

  v_from_wallet := p_amount - coalesce(p_from_bonus, 0);
  if v_user.wallet_balance < v_from_wallet or v_user.bonus_balance < coalesce(p_from_bonus, 0) then
    return jsonb_build_object('ok', false, 'status', 400, 'message', 'Insufficient eligible withdrawable balance for this withdrawal.');
  end if;

  v_fee := round((p_amount * p_fee_percent) / 100.0);
  v_net := p_amount - v_fee;
  v_new_wallet := v_user.wallet_balance - v_from_wallet;
  v_new_bonus := v_user.bonus_balance - coalesce(p_from_bonus, 0);

  update public.users
  set
    wallet_balance = v_new_wallet,
    bonus_balance = v_new_bonus,
    total_withdrawn = total_withdrawn + p_amount
  where id = p_user_id;

  insert into public.platform_configs (key, withdrawal_counter)
  values ('default', 1)
  on conflict (key) do update
  set withdrawal_counter = public.platform_configs.withdrawal_counter + 1
  returning withdrawal_counter into v_counter;

  v_req_id := 'WD' || lpad(v_counter::text, 3, '0');
  v_ref_code := v_req_id || '-' || right((extract(epoch from v_now) * 1000)::bigint::text, 6);

  if coalesce(p_from_bonus, 0) > 0 then
    insert into public.bonus_ledger (
      user_id, type, direction, amount, balance_after, is_withdrawable, description, reference_id
    )
    values (
      p_user_id,
      'admin_adjustment',
      'debit',
      p_from_bonus,
      v_new_bonus,
      true,
      format('Authorized bonus portion used in withdrawal %s', v_req_id),
      v_ref_code
    );
  end if;

  v_bank_snapshot := jsonb_build_object(
    'accountCode', v_bank.account_code,
    'accountHolderName', v_bank.account_holder_name,
    'accountNumberMasked', v_bank.account_number_masked,
    'accountNumberLast4', v_bank.account_number_last4,
    'ifscCode', v_bank.ifsc_code,
    'bankName', v_bank.bank_name,
    'upiId', coalesce(v_bank.upi_id, '')
  );

  insert into public.withdrawals (
    user_id, bank_account_id, amount, fee_amount, net_amount, bank_snapshot,
    status, request_id, reference_code, idempotency_key,
    eligibility_snapshot, remarks, status_timeline
  )
  values (
    p_user_id,
    v_bank.id,
    p_amount,
    v_fee,
    v_net,
    v_bank_snapshot,
    'pending',
    v_req_id,
    v_ref_code,
    nullif(btrim(coalesce(p_idempotency_key, '')), ''),
    p_eligibility_snapshot,
    'Submitted for review & bank transfer',
    jsonb_build_array(
      jsonb_build_object(
        'status', 'pending',
        'label', 'Pending Review',
        'note', format('Requested ₹%s to %s (%s). Funds reserved.', trim(to_char(p_amount, 'FM999,999,990')), v_bank.bank_name, v_bank.account_number_masked),
        'timestamp', v_now
      )
    )
  )
  returning * into v_wd;

  insert into public.transactions (
    user_id, type, direction, amount, balance_after, status, title, description, reference_id, meta
  )
  values (
    p_user_id,
    'withdrawal_request',
    'debit',
    p_amount,
    v_new_wallet,
    'pending',
    format('Withdrawal %s · %s', v_req_id, v_bank.bank_name),
    format('Ref %s · A/C %s (%s)', v_ref_code, v_bank.account_number_masked, v_bank.ifsc_code),
    v_ref_code,
    jsonb_build_object('withdrawalId', v_wd.id, 'requestId', v_req_id, 'netAmount', v_net, 'feeAmount', v_fee)
  );

  return jsonb_build_object(
    'ok', true,
    'status', 201,
    'withdrawal', to_jsonb(v_wd),
    'walletBalance', v_new_wallet
  );
end;
$$;

-- 4e. Atomic Withdrawal Rejection & Refund
create or replace function public.rpc_reject_withdrawal(
  p_withdrawal_id bigint,
  p_remarks text,
  p_admin_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_wd public.withdrawals%rowtype;
  v_user public.users%rowtype;
  v_now timestamptz := now();
  v_note text;
  v_new_balance numeric(14,2);
begin
  v_note := coalesce(nullif(btrim(coalesce(p_remarks, '')), ''), 'Rejected by administrator — reserved amount refunded to wallet');

  select * into v_wd
  from public.withdrawals
  where id = p_withdrawal_id and status in ('pending', 'processing', 'approved')
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 409, 'message', 'Withdrawal request not found or already finalized.');
  end if;

  update public.withdrawals
  set
    status = 'rejected',
    remarks = v_note,
    processed_at = v_now,
    status_timeline = coalesce(status_timeline, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'status', 'rejected',
        'label', 'Rejected (Refunded to Wallet)',
        'note', v_note,
        'timestamp', v_now
      )
    )
  where id = v_wd.id
  returning * into v_wd;

  select * into v_user from public.users where id = v_wd.user_id for update;
  v_new_balance := v_user.wallet_balance + v_wd.amount;

  update public.users
  set
    wallet_balance = v_new_balance,
    total_withdrawn = greatest(0, total_withdrawn - v_wd.amount)
  where id = v_wd.user_id;

  update public.transactions
  set status = 'reversed'
  where reference_id = v_wd.reference_code and user_id = v_wd.user_id;

  insert into public.transactions (
    user_id, type, direction, amount, balance_after, status, title, description, reference_id, meta
  )
  values (
    v_wd.user_id,
    'withdrawal_refund',
    'credit',
    v_wd.amount,
    v_new_balance,
    'completed',
    format('Withdrawal Refund (%s)', coalesce(nullif(v_wd.request_id, ''), v_wd.reference_code)),
    v_wd.remarks,
    v_wd.reference_code,
    jsonb_build_object('withdrawalId', v_wd.id)
  );

  insert into public.user_notifications (title, message, type, target_user_id, created_by)
  values (
    format('Withdrawal %s Rejected', coalesce(nullif(v_wd.request_id, ''), v_wd.reference_code)),
    format('₹%s was refunded to your wallet. Note: %s', trim(to_char(v_wd.amount, 'FM999,999,990')), v_note),
    'alert',
    v_wd.user_id,
    p_admin_id
  );

  return jsonb_build_object('ok', true, 'status', 200, 'withdrawal', to_jsonb(v_wd), 'walletBalance', v_new_balance);
end;
$$;

-- 4f. Atomic Scratch Card Reveal & Credit
create or replace function public.rpc_reveal_scratch_card(
  p_user_id bigint,
  p_card_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_card public.scratch_cards%rowtype;
  v_user public.users%rowtype;
  v_now timestamptz := now();
  v_new_balance numeric(14,2);
begin
  select * into v_card
  from public.scratch_cards
  where id = p_card_id and user_id = p_user_id and is_scratched = false and expires_at > v_now
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 409, 'message', 'This scratch card is already scratched, expired, or unavailable.');
  end if;

  update public.scratch_cards
  set is_scratched = true, scratched_at = v_now
  where id = v_card.id
  returning * into v_card;

  select * into v_user from public.users where id = p_user_id for update;
  v_new_balance := v_user.wallet_balance + v_card.reward_amount;

  update public.users
  set
    wallet_balance = v_new_balance,
    total_earnings = total_earnings + v_card.reward_amount
  where id = p_user_id;

  insert into public.transactions (
    user_id, type, direction, amount, balance_after, status, title, description, reference_id
  )
  values (
    p_user_id,
    'scratch_bonus',
    'credit',
    v_card.reward_amount,
    v_new_balance,
    'completed',
    v_card.title,
    'Promotional scratch card reward credited to wallet',
    v_card.id::text
  );

  return jsonb_build_object(
    'ok', true,
    'status', 200,
    'card', to_jsonb(v_card),
    'walletBalance', v_new_balance
  );
end;
$$;

-- 4g. Atomic Admin Commission Review (Approve / Reject)
create or replace function public.rpc_review_commission(
  p_commission_id bigint,
  p_decision text,
  p_reason text,
  p_admin_id bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_comm public.commissions%rowtype;
  v_user public.users%rowtype;
  v_now timestamptz := now();
  v_dec_pending numeric(14,2);
  v_new_balance numeric(14,2);
  v_note text;
begin
  select * into v_comm
  from public.commissions
  where id = p_commission_id and status = 'pending'
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 409, 'message', 'Commission record not found or already reviewed.');
  end if;

  select * into v_user from public.users where id = v_comm.beneficiary_user_id for update;
  v_dec_pending := least(coalesce(v_user.pending_commission_balance, 0), v_comm.commission_amount);

  if p_decision = 'approve' then
    update public.commissions
    set status = 'approved', reviewed_by = p_admin_id, reviewed_at = v_now, credited_at = v_now
    where id = v_comm.id
    returning * into v_comm;

    v_new_balance := v_user.wallet_balance + v_comm.commission_amount;

    update public.users
    set
      pending_commission_balance = greatest(0, pending_commission_balance - v_dec_pending),
      wallet_balance = v_new_balance,
      cleared_commission_balance = cleared_commission_balance + v_comm.commission_amount,
      total_referral_commission = total_referral_commission + v_comm.commission_amount,
      total_earnings = total_earnings + v_comm.commission_amount
    where id = v_user.id;

    if v_comm.investment_id is not null then
      update public.referral_commissions
      set status = 'credited'
      where beneficiary_user_id = v_comm.beneficiary_user_id
        and investment_id = v_comm.investment_id
        and level = v_comm.level;
    end if;

    update public.transactions
    set status = 'completed', balance_after = v_new_balance, title = format('L%s Referral Commission (Approved)', v_comm.level)
    where user_id = v_comm.beneficiary_user_id
      and type = 'referral_commission'
      and status = 'pending'
      and (
        (v_comm.investment_id is not null and reference_id = v_comm.investment_id::text)
        or (v_comm.deposit_id is not null and reference_id = v_comm.deposit_id::text)
      );

    insert into public.user_notifications (title, message, type, target_user_id, created_by)
    values (
      'Referral Commission Approved',
      format('₹%s commission from %s (%s) is now cleared in your wallet.', trim(to_char(v_comm.commission_amount, 'FM999,999,990')), v_comm.referral_name, v_comm.plan_name),
      'alert',
      v_comm.beneficiary_user_id,
      p_admin_id
    );
  else
    v_note := coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Rejected during commission compliance review');

    update public.commissions
    set status = 'rejected', reviewed_by = p_admin_id, reviewed_at = v_now, rejection_reason = v_note
    where id = v_comm.id
    returning * into v_comm;

    update public.users
    set pending_commission_balance = greatest(0, pending_commission_balance - v_dec_pending)
    where id = v_user.id;

    update public.transactions
    set status = 'reversed'
    where user_id = v_comm.beneficiary_user_id
      and type = 'referral_commission'
      and status = 'pending'
      and (
        (v_comm.investment_id is not null and reference_id = v_comm.investment_id::text)
        or (v_comm.deposit_id is not null and reference_id = v_comm.deposit_id::text)
      );

    insert into public.user_notifications (title, message, type, target_user_id, created_by)
    values (
      'Referral Commission Declined',
      format('₹%s pending commission was declined. Note: %s', trim(to_char(v_comm.commission_amount, 'FM999,999,990')), v_note),
      'alert',
      v_comm.beneficiary_user_id,
      p_admin_id
    );
  end if;

  return jsonb_build_object('ok', true, 'status', 200, 'commission', to_jsonb(v_comm));
end;
$$;

-- 4h. Admin User Referral Leaderboard & Counts Query
create or replace function public.rpc_admin_list_user_referral_counts(
  p_search text default '',
  p_account_type text default 'all',
  p_filter text default 'all',
  p_sort text default 'total_desc',
  p_page integer default 1,
  p_limit integer default 25
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_clean_search text := btrim(coalesce(p_search, ''));
  v_limit integer := least(100, greatest(1, coalesce(p_limit, 25)));
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_offset integer := (v_page - 1) * v_limit;
  v_summary jsonb;
  v_total integer;
  v_rows jsonb;
begin
  with base_users as (
    select
      u.id,
      u.full_name,
      u.mobile_number,
      u.referral_code,
      u.status,
      u.is_special_account,
      u.special_account_enabled_at,
      u.special_account_note,
      u.wallet_balance,
      u.total_deposited,
      u.total_invested,
      u.cleared_commission_balance,
      u.pending_commission_balance,
      coalesce(u.total_referral_commission, 0) as referral_earnings,
      u.created_at
    from public.users u
    where u.role = 'user'
      and (
        p_account_type = 'all'
        or (p_account_type = 'special' and u.is_special_account = true)
        or (p_account_type = 'normal' and u.is_special_account = false)
      )
      and (
        v_clean_search = ''
        or u.full_name ilike '%' || v_clean_search || '%'
        or u.mobile_number ilike '%' || v_clean_search || '%'
        or u.referral_code ilike '%' || v_clean_search || '%'
      )
  ),
  computed as (
    select
      bu.*,
      coalesce(ref_agg.total_referrals, 0)::integer as total_referrals,
      coalesce(ref_agg.qualified_referrals, 0)::integer as qualified_referrals,
      greatest(0, coalesce(ref_agg.total_referrals, 0) - coalesce(ref_agg.qualified_referrals, 0))::integer as pending_referrals,
      ref_agg.last_referral_at
    from base_users bu
    left join lateral (
      select
        (
          select count(distinct x.uid)
          from (
            select r.referred_user_id as uid from public.referrals r where r.referrer_id = bu.id
            union
            select u2.id as uid from public.users u2 where u2.referred_by = bu.id
          ) x
        ) as total_referrals,
        (
          select count(*) from public.referrals r where r.referrer_id = bu.id and r.status = 'qualified'
        ) as qualified_referrals,
        greatest(
          (select max(r.created_at) from public.referrals r where r.referrer_id = bu.id),
          (select max(u2.created_at) from public.users u2 where u2.referred_by = bu.id)
        ) as last_referral_at
    ) ref_agg on true
  ),
  filtered as (
    select *
    from computed c
    where p_filter = 'all'
      or (p_filter = 'with_referrals' and c.total_referrals > 0)
      or (p_filter = 'qualified' and c.qualified_referrals > 0)
      or (p_filter = 'zero' and c.total_referrals = 0)
  )
  select
    jsonb_build_object(
      'totalUsers', count(*)::integer,
      'activeReferrers', count(*) filter (where total_referrals > 0)::integer,
      'totalReferrals', coalesce(sum(total_referrals), 0)::integer,
      'qualifiedReferrals', coalesce(sum(qualified_referrals), 0)::integer,
      'pendingReferrals', greatest(0, coalesce(sum(total_referrals), 0) - coalesce(sum(qualified_referrals), 0))::integer,
      'totalCommissionEarned', coalesce(sum(referral_earnings), 0)
    ),
    count(*)::integer
  into v_summary, v_total
  from filtered;

  with base_users as (
    select
      u.id,
      u.full_name,
      u.mobile_number,
      u.referral_code,
      u.status,
      u.is_special_account,
      u.special_account_enabled_at,
      u.special_account_note,
      u.wallet_balance,
      u.total_deposited,
      u.total_invested,
      u.cleared_commission_balance,
      u.pending_commission_balance,
      coalesce(u.total_referral_commission, 0) as referral_earnings,
      u.created_at
    from public.users u
    where u.role = 'user'
      and (
        p_account_type = 'all'
        or (p_account_type = 'special' and u.is_special_account = true)
        or (p_account_type = 'normal' and u.is_special_account = false)
      )
      and (
        v_clean_search = ''
        or u.full_name ilike '%' || v_clean_search || '%'
        or u.mobile_number ilike '%' || v_clean_search || '%'
        or u.referral_code ilike '%' || v_clean_search || '%'
      )
  ),
  computed as (
    select
      bu.*,
      coalesce(ref_agg.total_referrals, 0)::integer as total_referrals,
      coalesce(ref_agg.qualified_referrals, 0)::integer as qualified_referrals,
      greatest(0, coalesce(ref_agg.total_referrals, 0) - coalesce(ref_agg.qualified_referrals, 0))::integer as pending_referrals,
      ref_agg.last_referral_at
    from base_users bu
    left join lateral (
      select
        (
          select count(distinct x.uid)
          from (
            select r.referred_user_id as uid from public.referrals r where r.referrer_id = bu.id
            union
            select u2.id as uid from public.users u2 where u2.referred_by = bu.id
          ) x
        ) as total_referrals,
        (
          select count(*) from public.referrals r where r.referrer_id = bu.id and r.status = 'qualified'
        ) as qualified_referrals,
        greatest(
          (select max(r.created_at) from public.referrals r where r.referrer_id = bu.id),
          (select max(u2.created_at) from public.users u2 where u2.referred_by = bu.id)
        ) as last_referral_at
    ) ref_agg on true
  ),
  filtered as (
    select *
    from computed c
    where p_filter = 'all'
      or (p_filter = 'with_referrals' and c.total_referrals > 0)
      or (p_filter = 'qualified' and c.qualified_referrals > 0)
      or (p_filter = 'zero' and c.total_referrals = 0)
  ),
  paged as (
    select *
    from filtered
    order by
      case when p_sort = 'total_desc' then total_referrals end desc nulls last,
      case when p_sort = 'qualified_desc' then qualified_referrals end desc nulls last,
      case when p_sort = 'earned_desc' then referral_earnings end desc nulls last,
      case when p_sort = 'total_desc' then qualified_referrals when p_sort = 'qualified_desc' then total_referrals else 0 end desc nulls last,
      created_at desc
    limit v_limit
    offset v_offset
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    '_id', p.id::text,
    'id', p.id,
    'fullName', p.full_name,
    'mobileNumber', p.mobile_number,
    'referralCode', p.referral_code,
    'status', p.status,
    'isSpecialAccount', p.is_special_account,
    'specialAccountEnabledAt', p.special_account_enabled_at,
    'specialAccountNote', p.special_account_note,
    'walletBalance', p.wallet_balance,
    'totalDeposited', p.total_deposited,
    'totalInvested', p.total_invested,
    'clearedCommissionBalance', p.cleared_commission_balance,
    'pendingCommissionBalance', p.pending_commission_balance,
    'referralEarnings', p.referral_earnings,
    'totalReferrals', p.total_referrals,
    'qualifiedReferrals', p.qualified_referrals,
    'pendingReferrals', p.pending_referrals,
    'lastReferralAt', p.last_referral_at,
    'createdAt', p.created_at
  )), '[]'::jsonb)
  into v_rows
  from paged p;

  return jsonb_build_object(
    'summary', v_summary,
    'users', v_rows,
    'pagination', jsonb_build_object(
      'total', v_total,
      'page', v_page,
      'limit', v_limit,
      'pages', greatest(1, ceil(v_total::numeric / v_limit)::integer)
    )
  );
end;
$$;

-- Restrict RPC execution strictly to service_role (never public/anon/authenticated)
revoke all on function public.rpc_invest_in_plan(bigint, bigint) from public, anon, authenticated;
grant execute on function public.rpc_invest_in_plan(bigint, bigint) to service_role;

revoke all on function public.rpc_settle_matured_investment(bigint, bigint) from public, anon, authenticated;
grant execute on function public.rpc_settle_matured_investment(bigint, bigint) to service_role;

revoke all on function public.rpc_verify_recharge_and_credit(text, text, text, numeric, numeric, boolean, text, bigint) from public, anon, authenticated;
grant execute on function public.rpc_verify_recharge_and_credit(text, text, text, numeric, numeric, boolean, text, bigint) to service_role;

revoke all on function public.rpc_create_withdrawal(bigint, bigint, numeric, numeric, numeric, text, jsonb) from public, anon, authenticated;
grant execute on function public.rpc_create_withdrawal(bigint, bigint, numeric, numeric, numeric, text, jsonb) to service_role;

revoke all on function public.rpc_reject_withdrawal(bigint, text, bigint) from public, anon, authenticated;
grant execute on function public.rpc_reject_withdrawal(bigint, text, bigint) to service_role;

revoke all on function public.rpc_reveal_scratch_card(bigint, bigint) from public, anon, authenticated;
grant execute on function public.rpc_reveal_scratch_card(bigint, bigint) to service_role;

revoke all on function public.rpc_review_commission(bigint, text, text, bigint) from public, anon, authenticated;
grant execute on function public.rpc_review_commission(bigint, text, text, bigint) to service_role;

revoke all on function public.rpc_admin_list_user_referral_counts(text, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.rpc_admin_list_user_referral_counts(text, text, text, text, integer, integer) to service_role;
