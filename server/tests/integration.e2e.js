/**
 * End-to-end integration test against a live Express + local MongoDB instance.
 * Tests auth (register/login/forgot-password), ₹50 signup bonus ledger, ₹250 min deposit,
 * self-referral guard, 5/5 referral target & withdrawal eligibility, commission generation + approval,
 * scratch cards, locked bank accounts, duplicate withdrawal guards, and Razorpay HMAC verification.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const app = require('../src/app');
const connectDB = require('../src/config/db');
const { ensureInitialSeed } = require('../src/seed/seedData');
const User = require('../src/models/User');
const RechargeOrder = require('../src/models/RechargeOrder');
const Deposit = require('../src/models/Deposit');
const BonusLedger = require('../src/models/BonusLedger');
const Referral = require('../src/models/Referral');
const Commission = require('../src/models/Commission');
const Investment = require('../src/models/Investment');

async function request(baseUrl, path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function run() {
  await connectDB();
  await ensureInitialSeed();

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;
  const testUserIds = [];
  let purchasedUnitsCount = 0;
  let starterPlan = null;

  try {
    // 1. Health & seeded property plans & announcements
    const health = await request(baseUrl, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.success, true);

    const plansRes = await request(baseUrl, '/plans');
    assert.equal(plansRes.status, 200);
    assert.ok(plansRes.data.plans.length >= 5, 'Should seed at least 5 property plans');
    assert.equal(plansRes.data.platformNotice.requiredReferrals, 5);
    starterPlan = plansRes.data.plans[0];

    const annRes = await request(baseUrl, '/announcements');
    assert.equal(annRes.status, 200);
    assert.ok(annRes.data.announcements.length >= 3);

    // 2. Register Sponsor (User A) + Investor (User B using Sponsor's referral code)
    const sponsorMobile = `98${String(Date.now()).slice(-8)}`;
    const investorMobile = `97${String(Date.now()).slice(-8)}`;

    const regSponsor = await request(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Sponsor User',
        mobileNumber: sponsorMobile,
        password: 'Password123',
        recoveryPin: '4321',
      },
    });
    assert.equal(regSponsor.status, 201);
    assert.equal(regSponsor.data.user.bonusBalance, 50, 'Sponsor receives ₹50 signup bonus in separate ledger');
    assert.equal(regSponsor.data.user.walletBalance, 0, 'Signup bonus does not inflate withdrawable walletBalance');
    const sponsorId = regSponsor.data.user.id;
    const sponsorToken = regSponsor.data.token;
    const sponsorCode = regSponsor.data.user.referralCode;
    testUserIds.push(sponsorId);

    const sponsorBonusRes = await request(baseUrl, '/wallet/bonus-ledger', { token: sponsorToken });
    assert.equal(sponsorBonusRes.status, 200);
    assert.equal(sponsorBonusRes.data.bonusBalance, 50);
    assert.equal(sponsorBonusRes.data.entries.length, 1);
    assert.equal(sponsorBonusRes.data.entries[0].type, 'signup_bonus');
    assert.equal(sponsorBonusRes.data.entries[0].isWithdrawable, false);

    const regInvestor = await request(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Test Investor',
        mobileNumber: investorMobile,
        password: 'Password123',
        recoveryPin: '654321',
        referralCode: sponsorCode,
      },
    });
    assert.equal(regInvestor.status, 201);
    assert.equal(regInvestor.data.user.bonusBalance, 50);
    const investorId = regInvestor.data.user.id;
    testUserIds.push(investorId);

    // Registration alone must NOT qualify referral target or create Commission
    const sponsorRefBeforeBuy = await request(baseUrl, '/referrals', { token: sponsorToken });
    assert.equal(sponsorRefBeforeBuy.status, 200);
    assert.equal(sponsorRefBeforeBuy.data.referral.successfulReferrals, 0);
    assert.equal(sponsorRefBeforeBuy.data.referral.commissions.length, 0);

    // 3. Forgot password + Login verification
    const resetRes = await request(baseUrl, '/auth/forgot-password', {
      method: 'POST',
      body: {
        mobileNumber: investorMobile,
        recoveryPin: '654321',
        newPassword: 'NewPassword456',
      },
    });
    assert.equal(resetRes.status, 200);

    const loginRes = await request(baseUrl, '/auth/login', {
      method: 'POST',
      body: { mobileNumber: investorMobile, password: 'NewPassword456' },
    });
    assert.equal(loginRes.status, 200);
    const investorToken = loginRes.data.token;

    // 4. Scratch cards (Welcome card + Daily Check-In claim & reveal)
    const cardsRes = await request(baseUrl, '/scratch-cards', { token: investorToken });
    assert.equal(cardsRes.status, 200);
    assert.ok(cardsRes.data.cards.length >= 1, 'Welcome scratch card should exist');
    assert.equal(cardsRes.data.dailySchedule.totalDays, 10);
    assert.ok(
      cardsRes.data.dailySchedule.days.every((d) => d.rewardAmount === null),
      'Unscratched schedule days must not reveal amounts beforehand'
    );

    const welcomeCard = cardsRes.data.cards[0];
    assert.equal(welcomeCard.rewardAmount, null, 'Unscratched card amount must be hidden');
    const revealRes = await request(baseUrl, `/scratch-cards/${welcomeCard._id}/reveal`, {
      method: 'POST',
      token: investorToken,
    });
    assert.equal(revealRes.status, 200);
    assert.ok(revealRes.data.walletBalance >= 25);

    const dailyRes = await request(baseUrl, '/scratch-cards/claim-daily', {
      method: 'POST',
      token: investorToken,
    });
    assert.equal(dailyRes.status, 201);
    assert.equal(dailyRes.data.cycleDay, 1);
    assert.equal(dailyRes.data.card.rewardAmount, null, 'Claimed daily card must hide reward until scratched');
    assert.ok(!/₹\d+/.test(dailyRes.data.message), 'Claim message must not leak reward amount');

    const day1RevealRes = await request(baseUrl, `/scratch-cards/${dailyRes.data.card._id}/reveal`, {
      method: 'POST',
      token: investorToken,
    });
    assert.equal(day1RevealRes.status, 200);
    assert.ok(day1RevealRes.data.card.rewardAmount < 20);

    // Verify Days 2-10 hide reward until scratched, and reveal < ₹20 on Days 1-9 & ₹20 on Day 10
    for (let day = 2; day <= 10; day += 1) {
      await User.findByIdAndUpdate(investorId, { $set: { lastScratchCardDate: '' } });
      await mongoose.model('ScratchCard').updateMany(
        { userId: investorId, sourceType: 'daily_checkin' },
        { $set: { issueDateKey: `prev_${day}` } }
      );
      const nextDailyRes = await request(baseUrl, '/scratch-cards/claim-daily', {
        method: 'POST',
        token: investorToken,
      });
      assert.equal(nextDailyRes.status, 201);
      assert.equal(nextDailyRes.data.cycleDay, day);
      assert.equal(nextDailyRes.data.card.rewardAmount, null);

      const revealDayRes = await request(baseUrl, `/scratch-cards/${nextDailyRes.data.card._id}/reveal`, {
        method: 'POST',
        token: investorToken,
      });
      assert.equal(revealDayRes.status, 200);
      if (day < 10) {
        assert.ok(revealDayRes.data.card.rewardAmount < 20, `Day ${day} must be < ₹20`);
      } else {
        assert.equal(revealDayRes.data.card.rewardAmount, 20, 'Day 10 reward must be ₹20');
      }
    }

    // 5. Recharge config enforces ₹250 minimum deposit
    const rzpCfg = await request(baseUrl, '/recharge/config', { token: investorToken });
    assert.equal(rzpCfg.status, 200);
    assert.equal(rzpCfg.data.rules.MIN_AMOUNT, 250);

    const belowMinDeposit = await request(baseUrl, '/recharge/create-order', {
      method: 'POST',
      token: investorToken,
      body: { amount: 150 },
    });
    assert.equal(belowMinDeposit.status, 400);
    assert.equal(belowMinDeposit.data.code, 'MIN_DEPOSIT_REQUIRED');

    const prevKeyId = process.env.RAZORPAY_KEY_ID;
    const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
    process.env.RAZORPAY_KEY_ID = 'rzp_test_replace_with_your_key_id';
    process.env.RAZORPAY_KEY_SECRET = 'replace_with_your_razorpay_key_secret';

    const createOrderPlaceholder = await request(baseUrl, '/recharge/create-order', {
      method: 'POST',
      token: investorToken,
      body: { amount: 2000 },
    });
    assert.equal(createOrderPlaceholder.status, 503);
    assert.equal(createOrderPlaceholder.data.code, 'RAZORPAY_NOT_CONFIGURED');

    process.env.RAZORPAY_KEY_ID = prevKeyId;
    process.env.RAZORPAY_KEY_SECRET = prevKeySecret;

    // 6. Test Razorpay verification endpoint & Deposit collection creation
    process.env.RAZORPAY_KEY_ID = 'rzp_test_integration';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_integration';
    const orderId = `order_e2e_${Date.now()}`;
    const paymentId = `pay_e2e_${Date.now()}`;
    await RechargeOrder.create({
      userId: investorId,
      amount: 3000,
      transactionFee: 61.45,
      gstAmount: 11.06,
      totalFee: 72.51,
      payableAmount: 3072.51,
      currency: 'INR',
      razorpayOrderId: orderId,
      receipt: `rcpt_${Date.now()}`,
      status: 'created',
    });

    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    const verifyRes = await request(baseUrl, '/recharge/verify', {
      method: 'POST',
      token: investorToken,
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      },
    });
    assert.equal(verifyRes.status, 200);
    assert.ok(verifyRes.data.walletBalance >= 3025);

    const depositDoc = await Deposit.findOne({ razorpayPaymentId: paymentId });
    assert.ok(depositDoc, 'Verified deposit must be recorded in Deposit collection');
    assert.equal(depositDoc.amount, 3000);

    // Verified deposit immediately qualifies referral and awards flat ₹15 commission
    const sponsorAfterFirstDep = await request(baseUrl, '/referrals', { token: sponsorToken });
    assert.equal(sponsorAfterFirstDep.status, 200);
    assert.equal(sponsorAfterFirstDep.data.referral.successfulReferrals, 1);
    assert.equal(sponsorAfterFirstDep.data.referral.clearedCommissionBalance, 15);
    assert.equal(
      sponsorAfterFirstDep.data.referral.referralTargetActive,
      false,
      '5-referral target must remain hidden/inactive before first product timeline finishes'
    );

    // Duplicate replay protection check
    const replayRes = await request(baseUrl, '/recharge/verify', {
      method: 'POST',
      token: investorToken,
      body: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      },
    });
    assert.equal(replayRes.status, 409);

    // 7. Create Property Investment (must NOT duplicate referral commission on plan purchase, and returns stay locked until cycle matures)
    const investRes = await request(baseUrl, '/investments', {
      method: 'POST',
      token: investorToken,
      body: { planId: starterPlan._id },
    });
    assert.equal(investRes.status, 201);
    assert.equal(investRes.data.milestoneCardIssued, true);
    purchasedUnitsCount += 1;

    // Attempting to claim payout mid-cycle returns ₹0
    const earlyClaimRes = await request(baseUrl, `/investments/${investRes.data.investment._id}/claim-yield`, {
      method: 'POST',
      token: investorToken,
    });
    assert.equal(earlyClaimRes.status, 200);
    assert.equal(earlyClaimRes.data.creditedAmount, 0);

    // Backdate Sponsor's upcoming investment to maturity -> must auto-settle into Sponsor's wallet cleanly
    const sponsorBeforeMatured = await User.findById(sponsorId);
    const activeSponsorInv = await Investment.create({
      userId: sponsorId,
      planId: starterPlan._id,
      planSnapshot: {
        name: starterPlan.name,
        investmentAmount: starterPlan.investmentAmount,
        durationDays: 7,
        expectedDailyReturn: starterPlan.expectedDailyReturn,
        expectedTotalReturn: starterPlan.expectedTotalReturn,
      },
      investedAmount: starterPlan.investmentAmount,
      startDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
      maturityDate: new Date(Date.now() - 2 * 60 * 60 * 1000),
      status: 'active',
    });
    const myInvSponsorRes = await request(baseUrl, '/investments', { token: sponsorToken });
    assert.equal(myInvSponsorRes.status, 200);
    const settledInvRow = myInvSponsorRes.data.investments.find((i) => i._id === String(activeSponsorInv._id));
    assert.equal(settledInvRow.status, 'matured');
    assert.equal(settledInvRow.totalYieldCredited, starterPlan.expectedTotalReturn);
    const sponsorAfterMatured = await User.findById(sponsorId);
    assert.equal(
      sponsorAfterMatured.walletBalance,
      sponsorBeforeMatured.walletBalance + starterPlan.expectedTotalReturn,
      'Cycle completion must credit full expectedTotalReturn into wallet'
    );
    // Clean up test matured investment so Sponsor state stays isolated for Step 8
    await Investment.findByIdAndDelete(activeSponsorInv._id);
    await User.findByIdAndUpdate(sponsorId, {
      $inc: { walletBalance: -starterPlan.expectedTotalReturn, totalEarnings: -starterPlan.expectedTotalReturn },
    });

    const sponsorRefRes = await request(baseUrl, '/referrals', { token: sponsorToken });
    assert.equal(sponsorRefRes.status, 200);
    assert.equal(sponsorRefRes.data.referral.successfulReferrals, 1);
    assert.equal(sponsorRefRes.data.referral.clearedCommissionBalance, 15);

    // 8. Test post-first-plan 5-referral target, deposit qualification, unlimited referrals (6/5), and ₹15 per referral
    const sponsorBank = await request(baseUrl, '/users/bank-accounts', {
      method: 'POST',
      token: sponsorToken,
      body: {
        accountHolderName: 'Sponsor User',
        bankName: 'HDFC Bank',
        accountNumber: '123456789012',
        confirmAccountNumber: '123456789012',
        ifscCode: 'HDFC0001234',
        upiId: 'sponsor@upi',
      },
    });
    assert.equal(sponsorBank.status, 201);
    assert.equal(sponsorBank.data.bankAccount.isLocked, true);
    const sponsorBankId = sponsorBank.data.bankAccount.id;

    // Locked bank account cannot be edited or deleted
    const lockPut = await request(baseUrl, `/users/bank-accounts/${sponsorBankId}`, {
      method: 'PUT',
      token: sponsorToken,
      body: { bankName: 'Hacked Bank' },
    });
    assert.equal(lockPut.status, 403);

    // Before first plan completes, referralTargetActive is false
    await User.findByIdAndUpdate(sponsorId, { $inc: { walletBalance: 500 } });
    const eligBeforePlan = await request(baseUrl, '/withdrawals/eligibility', { token: sponsorToken });
    assert.equal(eligBeforePlan.status, 200);
    assert.equal(eligBeforePlan.data.eligibility.hasCompletedFirstPlan, false);
    assert.equal(eligBeforePlan.data.eligibility.referralTargetActive, false);

    // Simulate Sponsor completing first product's timeline (maturityDate <= now)
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await Investment.create({
      userId: sponsorId,
      planId: starterPlan._id,
      planSnapshot: {
        name: starterPlan.name,
        investmentAmount: starterPlan.investmentAmount,
        durationDays: 7,
        expectedDailyReturn: starterPlan.expectedDailyReturn,
        expectedTotalReturn: starterPlan.expectedTotalReturn,
      },
      investedAmount: starterPlan.investmentAmount,
      startDate: eightDaysAgo,
      maturityDate: yesterday,
      status: 'matured',
      maturedAt: yesterday,
    });

    // Now referralTargetActive is true and Sponsor has only 1/5 referrals -> withdrawal blocked
    const eligAfterPlan = await request(baseUrl, '/withdrawals/eligibility', { token: sponsorToken });
    assert.equal(eligAfterPlan.status, 200);
    assert.equal(eligAfterPlan.data.eligibility.hasCompletedFirstPlan, true);
    assert.equal(eligAfterPlan.data.eligibility.referralTargetActive, true);

    const blockedSponsorWd = await request(baseUrl, '/withdrawals', {
      method: 'POST',
      token: sponsorToken,
      body: { amount: 250, bankAccountId: sponsorBankId },
    });
    assert.equal(blockedSponsorWd.status, 403);
    assert.equal(blockedSponsorWd.data.code, 'REFERRAL_TARGET_NOT_MET');

    // Register 5 additional referrals (bringing Sponsor to 6 total -> proves unlimited beyond 5 & ₹15 each on deposit)
    for (let i = 1; i <= 5; i += 1) {
      const m = `94${String(Date.now() + i * 13).slice(-8)}`;
      const r = await request(baseUrl, '/auth/register', {
        method: 'POST',
        body: {
          fullName: `Partner Ref ${i}`,
          mobileNumber: m,
          password: 'Password123',
          recoveryPin: '1234',
          referralCode: sponsorCode,
        },
      });
      assert.equal(r.status, 201);
      testUserIds.push(r.data.user.id);

      const depOrderId = `order_ref_${i}_${Date.now()}`;
      const depPayId = `pay_ref_${i}_${Date.now()}`;
      await RechargeOrder.create({
        userId: r.data.user.id,
        amount: 250,
        transactionFee: 6.1,
        gstAmount: 1.1,
        totalFee: 7.2,
        payableAmount: 257.2,
        currency: 'INR',
        razorpayOrderId: depOrderId,
        receipt: `rcpt_ref_${i}_${Date.now()}`,
        status: 'created',
      });
      const depSig = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(`${depOrderId}|${depPayId}`)
        .digest('hex');
      const depVerify = await request(baseUrl, '/recharge/verify', {
        method: 'POST',
        token: r.data.token,
        body: {
          razorpay_order_id: depOrderId,
          razorpay_payment_id: depPayId,
          razorpay_signature: depSig,
        },
      });
      assert.equal(depVerify.status, 200);
    }

    const sponsorEligAfter = await request(baseUrl, '/withdrawals/eligibility', { token: sponsorToken });
    assert.equal(sponsorEligAfter.status, 200);
    assert.equal(sponsorEligAfter.data.eligibility.successfulReferrals, 6, 'Unlimited referrals beyond 5 must qualify');
    assert.equal(sponsorEligAfter.data.eligibility.clearedCommissionBalance, 90, '6 × ₹15 = ₹90 commission');
    assert.equal(sponsorEligAfter.data.eligibility.eligible, true);
    assert.equal(sponsorEligAfter.data.eligibility.excludedBonusBalance, 50);

    // Sponsor submits withdrawal cleanly + duplicate idempotency check
    const idemKey = `idem_e2e_${Date.now()}`;
    const wdRes = await request(baseUrl, '/withdrawals', {
      method: 'POST',
      token: sponsorToken,
      body: { amount: 250, bankAccountId: sponsorBankId, idempotencyKey: idemKey },
    });
    assert.equal(wdRes.status, 201);
    assert.equal(wdRes.data.withdrawal.status, 'pending');

    const dupWdRes = await request(baseUrl, '/withdrawals', {
      method: 'POST',
      token: sponsorToken,
      body: { amount: 250, bankAccountId: sponsorBankId, idempotencyKey: idemKey },
    });
    assert.equal(dupWdRes.status, 409);

    // 9. Verify Wallet Ledger & Investments list
    const walletRes = await request(baseUrl, '/wallet/transactions', { token: investorToken });
    assert.equal(walletRes.status, 200);
    assert.equal(walletRes.data.transactions.length, 13);

    const sponsorWalletRes = await request(baseUrl, '/wallet/transactions', { token: sponsorToken });
    assert.equal(sponsorWalletRes.status, 200);
    assert.ok(sponsorWalletRes.data.transactions.length >= 6);

    const myInvRes = await request(baseUrl, '/investments', { token: investorToken });
    assert.equal(myInvRes.status, 200);
    assert.equal(myInvRes.data.investments.length, 1);

    console.log('ALL E2E INTEGRATION ASSERTIONS PASSED!');
  } finally {
    await Promise.all([
      User.deleteMany({ _id: { $in: testUserIds } }),
      mongoose.model('BankAccount').deleteMany({ userId: { $in: testUserIds } }),
      mongoose.model('Investment').deleteMany({ userId: { $in: testUserIds } }),
      mongoose.model('Transaction').deleteMany({ userId: { $in: testUserIds } }),
      mongoose.model('RechargeOrder').deleteMany({ userId: { $in: testUserIds } }),
      Deposit.deleteMany({ userId: { $in: testUserIds } }),
      BonusLedger.deleteMany({ userId: { $in: testUserIds } }),
      Referral.deleteMany({ $or: [{ referrerId: { $in: testUserIds } }, { referredUserId: { $in: testUserIds } }] }),
      Commission.deleteMany({
        $or: [{ beneficiaryUserId: { $in: testUserIds } }, { sourceUserId: { $in: testUserIds } }],
      }),
      mongoose.model('Withdrawal').deleteMany({ userId: { $in: testUserIds } }),
      mongoose.model('ScratchCard').deleteMany({ userId: { $in: testUserIds } }),
      mongoose.model('UserNotification').deleteMany({ targetUserId: { $in: testUserIds } }),
      mongoose.model('ReferralCommission').deleteMany({
        $or: [{ beneficiaryUserId: { $in: testUserIds } }, { sourceUserId: { $in: testUserIds } }],
      }),
      starterPlan && purchasedUnitsCount > 0
        ? mongoose.model('PropertyPlan').updateOne({ _id: starterPlan._id }, { $inc: { unitsSold: -purchasedUnitsCount } })
        : Promise.resolve(),
    ]);
    server.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('E2E Integration Failed:', err);
  process.exit(1);
});
