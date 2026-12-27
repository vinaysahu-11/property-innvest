/**
 * End-to-end integration test for Admin Panel APIs, RBAC security,
 * Bank Management, Two-Stage Manual Withdrawals, Socket.IO Live Chat,
 * Referral Target Gating, Signup Bonus, Commission Approval, and Reports.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const http = require('http');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { io: ioClient } = require('../../client/node_modules/socket.io-client');
const app = require('../src/app');
const connectDB = require('../src/config/db');
const { ensureInitialSeed } = require('../src/seed/seedData');
const { initChatSocket } = require('../src/socket/chatSocket');
const User = require('../src/models/User');
const BankAccount = require('../src/models/BankAccount');
const Property = require('../src/models/Property');
const PropertyPlan = require('../src/models/PropertyPlan');
const Investment = require('../src/models/Investment');
const Withdrawal = require('../src/models/Withdrawal');
const Transaction = require('../src/models/Transaction');
const ScratchCard = require('../src/models/ScratchCard');
const BonusLedger = require('../src/models/BonusLedger');
const Deposit = require('../src/models/Deposit');
const Referral = require('../src/models/Referral');
const Commission = require('../src/models/Commission');
const ReferralCommission = require('../src/models/ReferralCommission');
const PlatformConfig = require('../src/models/PlatformConfig');
const UserNotification = require('../src/models/UserNotification');
const ChatConversation = require('../src/models/ChatConversation');
const ChatMessage = require('../src/models/ChatMessage');

async function req(baseUrl, path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function run() {
  await connectDB();
  await ensureInitialSeed();

  const httpServer = http.createServer(app);
  initChatSocket(httpServer);

  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = httpServer.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;
  const wsUrl = `http://127.0.0.1:${port}`;

  const createdIds = { users: [], properties: [], plans: [], withdrawals: [], conversations: [], investments: [] };
  const initialConfig = await PlatformConfig.findOne({ key: 'default' }).lean();

  try {
    // 1. Create regular user, check ₹50 signup bonus, and confirm RBAC blocks admin endpoints
    const testMobile = `96${String(Date.now()).slice(-8)}`;
    const regUser = await req(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Regular User RBAC',
        mobileNumber: testMobile,
        password: 'Password123',
        recoveryPin: '1122',
      },
    });
    assert.equal(regUser.status, 201);
    assert.equal(regUser.data.user.bonusBalance, 50, 'New user must receive ₹50 signup bonus in separate balance');
    assert.equal(regUser.data.user.walletBalance, 0, 'Main wallet balance must remain ₹0 on registration');
    const userToken = regUser.data.token;
    const userId = regUser.data.user.id;
    createdIds.users.push(userId);

    const forbiddenAttempt = await req(baseUrl, '/admin/dashboard', { token: userToken });
    assert.equal(forbiddenAttempt.status, 403, 'Normal user token must be blocked from admin APIs');

    // 2. Admin login
    const adminLogin = await req(baseUrl, '/admin/auth/login', {
      method: 'POST',
      body: {
        identifier: process.env.ADMIN_USERNAME || 'admin',
        password: process.env.ADMIN_PASSWORD || 'Admin@12345',
      },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;
    assert.equal(adminLogin.data.admin.role, 'admin');

    // 3. Admin Dashboard KPIs & 4 charts
    const dash = await req(baseUrl, '/admin/dashboard', { token: adminToken });
    assert.equal(dash.status, 200);
    assert.ok(typeof dash.data.kpis.totalUsers === 'number');
    assert.ok(Array.isArray(dash.data.charts.dailyTransactions));

    // 4. User suspend & reactivate enforcement
    const suspendRes = await req(baseUrl, `/admin/users/${userId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'suspended' },
    });
    assert.equal(suspendRes.status, 200);

    const blockedWallet = await req(baseUrl, '/wallet', { token: userToken });
    assert.equal(blockedWallet.status, 403);

    const reactivateRes = await req(baseUrl, `/admin/users/${userId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'active' },
    });
    assert.equal(reactivateRes.status, 200);

    // 5. User Bank Account Locking + Admin Bank Management check
    const addBank = await req(baseUrl, '/users/bank-accounts', {
      method: 'POST',
      token: userToken,
      body: {
        accountHolderName: 'Regular User RBAC',
        bankName: 'ICICI Bank',
        accountNumber: '555544443333',
        confirmAccountNumber: '555544443333',
        ifscCode: 'ICIC0001234',
      },
    });
    assert.equal(addBank.status, 201);

    const adminBanks = await req(baseUrl, '/admin/banks', { token: adminToken });
    assert.equal(adminBanks.status, 200);
    const foundBank = adminBanks.data.bankAccounts.find((b) => b.accountNumberLast4 === '3333');
    assert.ok(foundBank, 'Admin must see newly added masked bank account');
    assert.equal(foundBank.accountNumber, undefined, 'Admin list should expose masked account number only');

    // 6. Withdrawal Eligibility Gate + First Plan Completion Activation + Bonus Exclusion + Admin Override + Two-Stage Manual Withdrawal
    await User.findByIdAndUpdate(userId, { $set: { walletBalance: 1500, totalWithdrawn: 0 } });

    const prePlanEligCheck = await req(baseUrl, '/withdrawals/eligibility', { token: userToken });
    assert.equal(prePlanEligCheck.status, 200);
    assert.equal(prePlanEligCheck.data.eligibility.hasCompletedFirstPlan, false);
    assert.equal(prePlanEligCheck.data.eligibility.referralTargetActive, false);

    // Create a completed first product investment so 5-referral gate activates
    const dummyPlanRes = await PropertyPlan.findOne();
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const maturedFirstInv = await Investment.create({
      userId,
      planId: dummyPlanRes._id,
      planSnapshot: {
        name: dummyPlanRes.name,
        investmentAmount: dummyPlanRes.investmentAmount,
        durationDays: 7,
        expectedDailyReturn: dummyPlanRes.expectedDailyReturn,
        expectedTotalReturn: dummyPlanRes.expectedTotalReturn,
      },
      investedAmount: dummyPlanRes.investmentAmount,
      startDate: eightDaysAgo,
      maturityDate: yesterday,
      status: 'matured',
      maturedAt: yesterday,
    });
    createdIds.investments.push(maturedFirstInv._id);

    const eligBlockedRes = await req(baseUrl, '/withdrawals', {
      method: 'POST',
      token: userToken,
      body: { amount: 600, bankAccountId: addBank.data.bankAccount.id },
    });
    assert.equal(eligBlockedRes.status, 403, 'Withdrawal must be blocked after 1st plan finishes when 5 referrals not met');
    assert.equal(eligBlockedRes.data.code, 'REFERRAL_TARGET_NOT_MET');

    const eligCheck = await req(baseUrl, '/withdrawals/eligibility', { token: userToken });
    assert.equal(eligCheck.status, 200);
    assert.equal(eligCheck.data.eligibility.hasCompletedFirstPlan, true);
    assert.equal(eligCheck.data.eligibility.referralTargetActive, true);
    assert.equal(eligCheck.data.eligibility.excludedBonusBalance, 50);
    assert.equal(eligCheck.data.eligibility.withdrawableBalance, 1500);
    assert.equal(eligCheck.data.eligibility.requiredReferrals, 5);

    const overrideElig = await req(baseUrl, `/admin/users/${userId}/eligibility`, {
      method: 'PATCH',
      token: adminToken,
      body: { referralTargetOverride: 0 },
    });
    assert.equal(overrideElig.status, 200);
    assert.equal(overrideElig.data.eligibility.eligible, true);

    const wdCreate1 = await req(baseUrl, '/withdrawals', {
      method: 'POST',
      token: userToken,
      body: { amount: 600, bankAccountId: addBank.data.bankAccount.id },
    });
    assert.equal(wdCreate1.status, 201);
    const wd1Id = wdCreate1.data.withdrawal._id;
    createdIds.withdrawals.push(wd1Id);

    // Must NOT allow marking unpaid pending withdrawal directly as paid
    const prematurePaid = await req(baseUrl, `/admin/withdrawals/${wd1Id}/mark-paid`, {
      method: 'PATCH',
      token: adminToken,
      body: { utrNumber: 'UTR0001', transferDate: '2026-12-26' },
    });
    assert.equal(prematurePaid.status, 409);

    // Approve -> Admin sees Approved – Awaiting Manual Payment; User sees Approved
    const approveWd1 = await req(baseUrl, `/admin/withdrawals/${wd1Id}/approve`, {
      method: 'PATCH',
      token: adminToken,
      body: { remarks: 'Approved for manual transfer' },
    });
    assert.equal(approveWd1.status, 200);
    assert.equal(approveWd1.data.withdrawal.status, 'approved');
    assert.equal(approveWd1.data.withdrawal.statusLabel, 'Approved – Awaiting Manual Payment');

    const userWdList = await req(baseUrl, '/withdrawals', { token: userToken });
    assert.equal(userWdList.status, 200);
    const userWd1 = userWdList.data.withdrawals.find((w) => w._id === wd1Id);
    assert.ok(userWd1);
    assert.equal(userWd1.statusLabel, 'Approved');
    assert.equal(
      userWd1.statusTimeline.find((s) => s.status === 'approved')?.label,
      'Approved'
    );

    // Mark Paid with UTR -> Paid – Transfer Completed
    const markPaidWd1 = await req(baseUrl, `/admin/withdrawals/${wd1Id}/mark-paid`, {
      method: 'PATCH',
      token: adminToken,
      body: { utrNumber: 'UTR99887766', transferDate: '2026-12-26' },
    });
    assert.equal(markPaidWd1.status, 200);
    assert.equal(markPaidWd1.data.withdrawal.status, 'paid');
    assert.equal(markPaidWd1.data.withdrawal.statusLabel, 'Paid – Transfer Completed');
    assert.equal(markPaidWd1.data.withdrawal.utrNumber, 'UTR99887766');

    // Second withdrawal -> Reject -> verify atomic wallet refund
    const wdCreate2 = await req(baseUrl, '/withdrawals', {
      method: 'POST',
      token: userToken,
      body: { amount: 400, bankAccountId: addBank.data.bankAccount.id },
    });
    assert.equal(wdCreate2.status, 201);
    const wd2Id = wdCreate2.data.withdrawal._id;
    createdIds.withdrawals.push(wd2Id);

    const rejectWd2 = await req(baseUrl, `/admin/withdrawals/${wd2Id}/reject`, {
      method: 'PATCH',
      token: adminToken,
      body: { remarks: 'Test refund verification' },
    });
    assert.equal(rejectWd2.status, 200);
    const reloadedUser = await User.findById(userId);
    assert.equal(reloadedUser.walletBalance, 900, 'Rejected withdrawal must refund reserved balance');

    // 7. Property Create & Archive + Plan Create
    const propRes = await req(baseUrl, '/admin/properties', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Test Admin Tower',
        location: 'Noida Sector 62',
        description: 'Automated test commercial property',
        category: 'Commercial',
        price: 5000,
      },
    });
    assert.equal(propRes.status, 201);
    createdIds.properties.push(propRes.data.property._id);

    const planRes = await req(baseUrl, '/admin/plans', {
      method: 'POST',
      token: adminToken,
      body: {
        name: '7-Day Test Bond',
        location: 'Gurugram',
        investmentAmount: 1000,
        minInvestment: 1000,
        maxInvestment: 10000,
        durationDays: 7,
        expectedDailyReturn: 150,
        expectedTotalReturn: 1050,
      },
    });
    assert.equal(planRes.status, 201);
    createdIds.plans.push(planRes.data.plan._id);

    // 8. Admin Commission Approval, Rejection, Config Rules & Referral Reports
    const buyerMobile = `95${String(Date.now()).slice(-8)}`;
    const regBuyer = await req(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Referred Plan Buyer',
        mobileNumber: buyerMobile,
        password: 'Password123',
        recoveryPin: '7788',
        referralCode: regUser.data.user.referralCode,
      },
    });
    assert.equal(regBuyer.status, 201);
    const buyerId = regBuyer.data.user.id;
    const buyerToken = regBuyer.data.token;
    createdIds.users.push(buyerId);

    // Registration alone must NOT create any Commission record
    const preBuyCommCount = await Commission.countDocuments({ sourceUserId: buyerId });
    assert.equal(preBuyCommCount, 0, 'Commission must not be created on registration alone');

    // Switch temporarily to percentage + admin approval mode to test Admin Commission Approval/Rejection endpoints
    const enablePercentageForTest = await req(baseUrl, '/admin/referrals/rules', {
      method: 'PUT',
      token: adminToken,
      body: {
        level1: 10,
        level2: 5,
        level3: 2,
        commissionMode: 'percentage',
        requireAdminApproval: true,
      },
    });
    assert.equal(enablePercentageForTest.status, 200);

    await User.findByIdAndUpdate(buyerId, { $set: { walletBalance: 2500 } });
    const inv1 = await req(baseUrl, '/investments', {
      method: 'POST',
      token: buyerToken,
      body: { planId: planRes.data.plan._id },
    });
    assert.equal(inv1.status, 201);
    createdIds.investments.push(inv1.data.investment._id);

    const inv2 = await req(baseUrl, '/investments', {
      method: 'POST',
      token: buyerToken,
      body: { planId: planRes.data.plan._id },
    });
    assert.equal(inv2.status, 201);
    createdIds.investments.push(inv2.data.investment._id);

    const buyerReferralDoc = await Referral.findOne({ referredUserId: buyerId });
    assert.equal(buyerReferralDoc.status, 'qualified');

    const pendingComms = await Commission.find({ beneficiaryUserId: userId, status: 'pending' }).sort({ createdAt: 1 });
    assert.equal(pendingComms.length, 2);

    const approveCommRes = await req(baseUrl, `/admin/commissions/${pendingComms[0]._id}/approve`, {
      method: 'PATCH',
      token: adminToken,
    });
    assert.equal(approveCommRes.status, 200);
    assert.equal(approveCommRes.data.commission.status, 'approved');

    const rejectCommRes = await req(baseUrl, `/admin/commissions/${pendingComms[1]._id}/reject`, {
      method: 'PATCH',
      token: adminToken,
      body: { reason: 'Duplicate check test' },
    });
    assert.equal(rejectCommRes.status, 200);
    assert.equal(rejectCommRes.data.commission.status, 'rejected');

    const updatedBeneficiary = await User.findById(userId);
    assert.equal(updatedBeneficiary.clearedCommissionBalance, 100);
    assert.equal(updatedBeneficiary.pendingCommissionBalance, 0);

    const updateRulesRes = await req(baseUrl, '/admin/referrals/rules', {
      method: 'PUT',
      token: adminToken,
      body: {
        level1: 12,
        level2: 5,
        level3: 2,
        signupBonusAmount: 75,
        minDepositAmount: 300,
        requiredReferrals: 6,
        commissionMode: 'flat_deposit',
        flatCommissionAmount: 15,
        requireFirstPlanCompletion: true,
      },
    });
    assert.equal(updateRulesRes.status, 200);
    assert.equal(updateRulesRes.data.rules.minDepositAmount, 300);
    assert.equal(updateRulesRes.data.rules.signupBonus.amount, 75);
    assert.equal(updateRulesRes.data.rules.referralTarget.requiredReferrals, 6);
    assert.equal(updateRulesRes.data.rules.commissionSettings.flatCommissionAmount, 15);
    assert.equal(updateRulesRes.data.rules.commissionSettings.mode, 'flat_deposit');

    const adminRefOverview = await req(baseUrl, '/admin/referrals', { token: adminToken });
    assert.equal(adminRefOverview.status, 200);
    assert.ok(Array.isArray(adminRefOverview.data.reports));

    const commCsv = await req(baseUrl, '/admin/reports/export?type=commissions', { token: adminToken });
    assert.equal(commCsv.status, 200);
    assert.ok(String(commCsv.data).includes('CommissionAmount'));

    const refCsv = await req(baseUrl, '/admin/reports/export?type=referrals', { token: adminToken });
    assert.equal(refCsv.status, 200);
    assert.ok(String(refCsv.data).includes('ReferrerCode'));

    // 9. Real-Time Socket.IO Live Chat E2E Test
    const userSocket = ioClient(wsUrl, { auth: { token: userToken }, transports: ['websocket'] });
    const adminSocket = ioClient(wsUrl, { auth: { token: adminToken }, transports: ['websocket'] });

    await Promise.all([
      new Promise((resolve, reject) => {
        userSocket.on('connect', resolve);
        userSocket.on('connect_error', reject);
      }),
      new Promise((resolve, reject) => {
        adminSocket.on('connect', resolve);
        adminSocket.on('connect_error', reject);
      }),
    ]);

    const convRes = await req(baseUrl, '/chat/conversations', {
      method: 'POST',
      token: userToken,
      body: { subject: 'Payout Check', initialMessage: 'Hello support team!' },
    });
    assert.equal(convRes.status, 201);
    const convId = convRes.data.conversation._id;
    createdIds.conversations.push(convId);

    userSocket.emit('chat:join', { conversationId: convId });
    adminSocket.emit('chat:join', { conversationId: convId });

    const receivedOnUserSocket = new Promise((resolve) => {
      userSocket.on('chat:message', ({ message }) => {
        if (message.senderRole === 'admin') resolve(message);
      });
    });

    const adminReplyRes = await req(baseUrl, `/admin/chat/conversations/${convId}/messages`, {
      method: 'POST',
      token: adminToken,
      body: { text: 'We received your ticket and are checking now.' },
    });
    assert.equal(adminReplyRes.status, 201);

    const liveAdminMsg = await receivedOnUserSocket;
    assert.equal(liveAdminMsg.text, 'We received your ticket and are checking now.');

    const closeChat = await req(baseUrl, `/admin/chat/conversations/${convId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'closed' },
    });
    assert.equal(closeChat.status, 200);

    const closedSendAttempt = await req(baseUrl, `/chat/conversations/${convId}/messages`, {
      method: 'POST',
      token: userToken,
      body: { text: 'Should be blocked' },
    });
    assert.equal(closedSendAttempt.status, 400);

    userSocket.disconnect();
    adminSocket.disconnect();

    // 10. Announcement Create -> Edit -> Toggle -> Delete
    const createAnn = await req(baseUrl, '/admin/notifications', {
      method: 'POST',
      token: adminToken,
      body: {
        mode: 'announcement',
        title: 'Temp Admin Notice',
        summary: 'Initial summary copy',
        tag: 'Update',
        isPinned: false,
      },
    });
    assert.equal(createAnn.status, 201);
    const annId = createAnn.data.announcement._id;

    const editAnn = await req(baseUrl, `/admin/notifications/${annId}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        title: 'Edited Admin Notice',
        summary: 'Updated summary copy',
        tag: 'Security',
        isPinned: true,
        isActive: true,
      },
    });
    assert.equal(editAnn.status, 200);
    assert.equal(editAnn.data.announcement.title, 'Edited Admin Notice');

    const delAnn = await req(baseUrl, `/admin/notifications/${annId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(delAnn.status, 200);

    // 11. CSV Export & Audit Logs
    const csvRes = await req(baseUrl, '/admin/reports/export?type=users', { token: adminToken });
    assert.equal(csvRes.status, 200);
    assert.ok(String(csvRes.data).includes('MobileNumber'));

    const logsRes = await req(baseUrl, '/admin/settings/audit-logs', { token: adminToken });
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.data.logs.length >= 3);

    console.log('ALL ADMIN + REFERRAL/COMMISSION APPROVAL + SOCKET.IO + WITHDRAWAL E2E ASSERTIONS PASSED!');
  } finally {
    if (initialConfig) {
      await PlatformConfig.findByIdAndUpdate(initialConfig._id, {
        $set: {
          referralRates: initialConfig.referralRates,
          minDepositAmount: initialConfig.minDepositAmount ?? 250,
          signupBonusSettings: initialConfig.signupBonusSettings,
          referralTargetSettings: initialConfig.referralTargetSettings,
          commissionSettings: initialConfig.commissionSettings,
        },
      });
    }
    await Promise.all([
      User.deleteMany({ _id: { $in: createdIds.users } }),
      BankAccount.deleteMany({ userId: { $in: createdIds.users } }),
      Property.deleteMany({ _id: { $in: createdIds.properties } }),
      PropertyPlan.deleteMany({ _id: { $in: createdIds.plans } }),
      Investment.deleteMany({ _id: { $in: createdIds.investments } }),
      Withdrawal.deleteMany({ _id: { $in: createdIds.withdrawals } }),
      Transaction.deleteMany({ userId: { $in: createdIds.users } }),
      ScratchCard.deleteMany({ userId: { $in: createdIds.users } }),
      BonusLedger.deleteMany({ userId: { $in: createdIds.users } }),
      Deposit.deleteMany({ userId: { $in: createdIds.users } }),
      Referral.deleteMany({ $or: [{ referrerId: { $in: createdIds.users } }, { referredUserId: { $in: createdIds.users } }] }),
      Commission.deleteMany({ $or: [{ beneficiaryUserId: { $in: createdIds.users } }, { sourceUserId: { $in: createdIds.users } }] }),
      ReferralCommission.deleteMany({ $or: [{ beneficiaryUserId: { $in: createdIds.users } }, { sourceUserId: { $in: createdIds.users } }] }),
      UserNotification.deleteMany({ targetUserId: { $in: createdIds.users } }),
      ChatMessage.deleteMany({ conversationId: { $in: createdIds.conversations } }),
      ChatConversation.deleteMany({ _id: { $in: createdIds.conversations } }),
    ]);
    httpServer.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('Admin E2E Failed:', err);
  process.exit(1);
});
