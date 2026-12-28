import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  calculateRechargeFees,
  verifyRazorpaySignature,
  computeYieldState,
  normalizeMobileNumber,
  isValidMobileNumber,
  maskMobileNumber,
  resolveDailyScheduleTiers,
  resolveUserRechargeRules,
  buildDailyScheduleState,
} from '../supabase/functions/api/lib/pureLogic.mjs';

test('calculateRechargeFees grosses up 2% Razorpay fee + 18% GST so net bank settlement meets full target', () => {
  const r25k = calculateRechargeFees(25000);
  assert.equal(r25k.amount, 25000);
  assert.equal(r25k.payableAmount, 25604.27);
  assert.equal(r25k.payablePaise, 2560427);
  assert.equal(r25k.transactionFee, 512.09);
  assert.equal(r25k.gstAmount, 92.18);
  assert.equal(r25k.totalFee, 604.27);
  assert.equal(r25k.netSettlementAmount, 25000);

  const r1500 = calculateRechargeFees(1500);
  assert.equal(r1500.payableAmount, 1536.26);
  assert.equal(r1500.transactionFee, 30.73);
  assert.equal(r1500.gstAmount, 5.53);
  assert.equal(r1500.netSettlementAmount, 1500);

  const r100 = calculateRechargeFees(100);
  assert.equal(r100.payableAmount, 102.42);
  assert.equal(r100.netSettlementAmount, 100);
});

test('verifyRazorpaySignature validates authentic HMAC-SHA256 signatures and rejects tampering', async () => {
  const secret = 'rzp_test_secret_12345';
  const orderId = 'order_PV123456';
  const paymentId = 'pay_PV987654';
  const validSig = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  assert.equal(await verifyRazorpaySignature({ orderId, paymentId, signature: validSig, secret }), true);
  assert.equal(await verifyRazorpaySignature({ orderId, paymentId, signature: 'tampered_sig', secret }), false);
  assert.equal(await verifyRazorpaySignature({ orderId: 'order_OTHER', paymentId, signature: validSig, secret }), false);
});

test('computeYieldState locks returns until full cycle matures and settles exact total payout on maturity', () => {
  const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  const twentyDaysAhead = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
  const midCycleInv = {
    startDate: tenDaysAgo,
    maturityDate: twentyDaysAhead,
    daysCredited: 0,
    totalYieldCredited: 0,
    planSnapshot: {
      durationDays: 30,
      expectedDailyReturn: 58,
      expectedTotalReturn: 1740,
    },
  };

  const midState = computeYieldState(midCycleInv);
  assert.equal(midState.elapsedDays, 10);
  assert.equal(midState.isMaturedByTime, false);
  assert.equal(midState.claimableDays, 0, 'Must not allow wallet credit before cycle completion');
  assert.equal(midState.claimableAmount, 0);
  assert.equal(midState.accruedAmount, 10 * 58);

  const thirtyOneDaysAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const maturedState = computeYieldState({
    startDate: thirtyOneDaysAgo,
    maturityDate: yesterday,
    daysCredited: 0,
    totalYieldCredited: 0,
    planSnapshot: { durationDays: 30, expectedDailyReturn: 58, expectedTotalReturn: 1740 },
  });
  assert.equal(maturedState.elapsedDays, 30);
  assert.equal(maturedState.isMaturedByTime, true);
  assert.equal(maturedState.claimableDays, 30);
  assert.equal(maturedState.claimableAmount, 1740);

  const basicMatured = computeYieldState({
    startDate: thirtyOneDaysAgo,
    maturityDate: yesterday,
    daysCredited: 6,
    totalYieldCredited: 6 * 38,
    planSnapshot: { durationDays: 7, expectedDailyReturn: 38, expectedTotalReturn: 269 },
  });
  assert.equal(basicMatured.claimableDays, 1);
  assert.equal(basicMatured.claimableAmount, 41);
});

test('mobile number normalization and masking handle +91 prefixes cleanly', () => {
  assert.equal(normalizeMobileNumber('+91 97708 50156'), '9770850156');
  assert.equal(normalizeMobileNumber('09770850156'), '9770850156');
  assert.equal(isValidMobileNumber('9770850156'), true);
  assert.equal(isValidMobileNumber('1234567890'), false);
  assert.equal(maskMobileNumber('9770850156'), '+91 977****156');
});

test('10-day scratch card schedule keeps rewards hidden until scratched and awards ₹20 on day 10', () => {
  const migratedFromLegacy = resolveDailyScheduleTiers([10, 15, 20, 25, 30, 40, 50]);
  assert.equal(migratedFromLegacy.length, 10);
  assert.equal(migratedFromLegacy[9], 20);
  for (let i = 0; i < 9; i += 1) {
    assert.ok(migratedFromLegacy[i] > 0 && migratedFromLegacy[i] < 20, `Day ${i + 1} must be < 20`);
  }

  const day1Ready = buildDailyScheduleState(migratedFromLegacy, [], false);
  assert.equal(day1Ready.completedDays, 0);
  assert.equal(day1Ready.nextDay, 1);
  assert.equal(day1Ready.days[0].status, 'ready');
  assert.equal(day1Ready.days[0].rewardAmount, null);
  assert.equal(day1Ready.days[9].rewardAmount, null);

  const day10UnscratchedCards = [
    ...migratedFromLegacy.slice(0, 9).map((amt) => ({ rewardAmount: amt, isScratched: true })),
    { rewardAmount: migratedFromLegacy[9], isScratched: false },
  ];
  const day10ClaimedUnscratched = buildDailyScheduleState(migratedFromLegacy, day10UnscratchedCards, true);
  assert.equal(day10ClaimedUnscratched.completedDays, 10);
  assert.equal(day10ClaimedUnscratched.nextDay, null);
  assert.equal(day10ClaimedUnscratched.days[0].status, 'scratched');
  assert.equal(day10ClaimedUnscratched.days[0].rewardAmount, migratedFromLegacy[0]);
  assert.equal(day10ClaimedUnscratched.days[9].status, 'unscratched');
  assert.equal(day10ClaimedUnscratched.days[9].rewardAmount, null);

  day10UnscratchedCards[9].isScratched = true;
  const day10ScratchedToday = buildDailyScheduleState(migratedFromLegacy, day10UnscratchedCards, true);
  assert.equal(day10ScratchedToday.days[9].status, 'scratched');
  assert.equal(day10ScratchedToday.days[9].rewardAmount, 20);
});

test('resolveUserRechargeRules unlocks ₹1/unlimited deposits exclusively for 9770850156', () => {
  const ownerRules = resolveUserRechargeRules(
    { mobile_number: '9770850156', unrestricted_deposit: true, custom_min_deposit: 1 },
    250
  );
  assert.equal(ownerRules.isUnrestrictedDeposit, true);
  assert.equal(ownerRules.minAmount, 1);
  assert.equal(ownerRules.maxAmount, null);
  assert.equal(ownerRules.quickAmounts[0], 1);

  const r1 = calculateRechargeFees(1);
  assert.equal(r1.amount, 1);
  assert.ok(r1.payablePaise >= 100);
  assert.ok(r1.netSettlementAmount >= 1);

  const normalUserRules = resolveUserRechargeRules(
    { mobile_number: '9876543210', unrestricted_deposit: false },
    250
  );
  assert.equal(normalUserRules.isUnrestrictedDeposit, false);
  assert.equal(normalUserRules.minAmount, 250);
  assert.equal(normalUserRules.maxAmount, 500000);

  const spoofedUserRules = resolveUserRechargeRules(
    { mobile_number: '9876543210', unrestricted_deposit: true, custom_min_deposit: 1 },
    250
  );
  assert.equal(spoofedUserRules.isUnrestrictedDeposit, false);
  assert.equal(spoofedUserRules.minAmount, 250);
  assert.equal(spoofedUserRules.maxAmount, 500000);
});
