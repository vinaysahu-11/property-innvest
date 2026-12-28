-- Allow ₹1 minimum on recharge_orders so the owner account can deposit from ₹1
alter table public.recharge_orders
  drop constraint if exists recharge_orders_amount_check;

alter table public.recharge_orders
  add constraint recharge_orders_amount_check check (amount >= 1);

-- Per-account unrestricted deposit columns (locked strictly to 9770850156)
alter table public.users
  add column if not exists unrestricted_deposit boolean not null default false,
  add column if not exists custom_min_deposit numeric(14,2) default null;

update public.users
set
  unrestricted_deposit = (mobile_number = '9770850156'),
  custom_min_deposit = case when mobile_number = '9770850156' then 1 else null end;

alter table public.users
  drop constraint if exists users_unrestricted_deposit_only_owner;

alter table public.users
  add constraint users_unrestricted_deposit_only_owner check (
    (unrestricted_deposit = false and custom_min_deposit is null)
    or mobile_number = '9770850156'
  );
