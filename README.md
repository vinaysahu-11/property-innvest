# PropVault Realty — Property Investment Platform

Full-stack mobile-first Property Investment Platform powered by **React + Vite + Tailwind CSS + React Query (Vercel)** on the frontend and **Supabase (PostgreSQL + Row-Level Security + Atomic SQL RPCs + Edge Functions + Supabase Storage) + Razorpay** on the backend.

## Architecture
- **Frontend (`client/`)**: React, Vite, Tailwind CSS, React Router, TanStack Query, Lucide Icons, Recharts.
- **Backend (`supabase/functions/api/`)**: Modular Supabase Edge Function (`Hono`) serving investor and administrator REST APIs backed by Postgres 17 atomic `rpc_*` financial functions and Supabase Storage buckets (`property-assets`, `chat-images`, `withdrawal-proofs`).
- **Database (`supabase/migrations/`)**: PostgreSQL schema with normalized ledger tables (`users`, `properties`, `property_plans`, `investments`, `bank_accounts`, `withdrawals`, `recharge_orders`, `deposits`, `transactions`, `bonus_ledger`, `referrals`, `commissions`, `scratch_cards`, `announcements`, `user_notifications`, `chat_conversations`, `chat_messages`, `platform_configs`, `admin_audit_logs`).

## Features
- **Unified Authentication**: Mobile number + password sign-in (`/login`) automatically routing investors to `/` and administrators to `/admin`, plus 4–6 digit Security Recovery PIN password reset.
- **Property Plans & Investments**: Curated plans (`Basic` to `Signature`) with end-of-cycle return settlement.
- **Razorpay Wallet Recharge**: 2% fee + 18% GST gross-up so net bank settlement equals recharged credit, verified server-side via HMAC-SHA256 before crediting wallets.
- **Locked Bank Accounts & Manual Withdrawals**: Immutable saved bank accounts, referral target & Special Account eligibility evaluation, and 2-step manual payout tracking (`Approved – Awaiting Manual Payment` → `Paid – Transfer Completed` with UTR & proof upload).
- **Referral & Scratch Cards**: Deposit-qualified flat ₹15 referral commission, Admin User Referrals leaderboard, and 10-day scratch card reward schedule.

## Local Frontend Development
```bash
npm --prefix client install
npm --prefix client run dev
```

## Vercel Production Deployment
- Root [`vercel.json`](vercel.json) and [`client/vercel.json`](client/vercel.json) are configured for GitHub auto-deploys (`npm --prefix client run build` → `client/dist`).
- Configure Supabase Edge Function secrets in **Supabase Dashboard → Edge Functions → Secrets**:
  - `JWT_SECRET`
  - `RAZORPAY_KEY_ID`
  - `RAZORPAY_KEY_SECRET`
