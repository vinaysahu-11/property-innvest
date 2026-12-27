# PropVault Realty — Property Investment Platform

Full-stack mobile-first Property Investment Web Platform built with **React + Vite + Tailwind CSS + React Router + Lucide Icons** on the frontend and **Node.js + Express + MongoDB (Mongoose) + JWT + bcryptjs + Razorpay** on the backend.

## Features
- **Authentication**: Mobile number + password login/registration, 4–6 digit Security Recovery PIN for password reset (no email/OTP required), bcrypt hashing, JWT sessions.
- **Home & Property Plans**: Wallet balance card with privacy toggle, featured plans, category filters, pre-investment detail inspection, and configured daily yield settlement.
- **Razorpay Wallet Recharge**: Server-side order creation (`POST /api/recharge/create-order`), Checkout popup, constant-time HMAC-SHA256 signature verification (`POST /api/recharge/verify`), and atomic duplicate-payment protection.
- **Withdrawals & Bank/KYC**: Bank account & IFSC validation, KYC document submission, atomic balance deduction, and payout history.
- **Scratch Cards & Team Referrals**: Interactive HTML5 canvas scratch cards (`welcome`, `daily_checkin`, `investment_milestone`) and 3-level referral network tracking (`L1: 10%`, `L2: 5%`, `L3: 2%`).

## Local Setup

1. **Ensure Local MongoDB is running** on `127.0.0.1:27017` (uses database `propertyinvest`, leaving all other existing local databases untouched).
   - If MongoDB Windows Service is stopped, start it as Administrator: `net start MongoDB`
   - Or run a dedicated local `mongod` instance pointing to `server/.mongo-data`.
2. **Configure `server/.env`**:
   ```env
   PORT=5000
   MONGODB_URI=mongodb://127.0.0.1:27017/propertyinvest
   JWT_SECRET=your_strong_secret
   CLIENT_ORIGIN=http://localhost:5173
   RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
   RAZORPAY_KEY_SECRET=your_razorpay_key_secret
   ```
3. **Install dependencies**:
   ```bash
   npm run install:all
   ```
4. **Run locally** (in two terminals):
   ```bash
   npm run dev:server
   npm run dev:client
   ```
   Frontend runs on `http://localhost:5173` and proxies `/api` to `http://localhost:5000`.

## Vercel Deployment
- **Backend (`server/`)**: Configured via `server/vercel.json` and `server/api/index.js` using a cached Mongoose connection (`server/src/config/db.js`). Set environment variables in Vercel Project Settings (`MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`).
- **Frontend (`client/`)**: Configured via `client/vercel.json` SPA rewrites. Set `VITE_API_BASE_URL` to your deployed backend `/api` URL.
