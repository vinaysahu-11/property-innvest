import { Hono } from 'jsr:@hono/hono@^4.7.0';
import { getSupabaseAdmin } from '../lib/db.ts';
import {
  BUSINESS_RULES,
  isValidUtrNumber,
  maskAccountNumber,
  normalizeUtr,
  resolveDailyScheduleTiers,
  resolveUserRechargeRules,
  buildDailyScheduleState,
} from '../lib/pureLogic.mjs';
import {
  comparePasswordSync,
  hashPasswordSync,
  parseNumericId,
  requireUser,
} from '../lib/auth.ts';
import {
  computeWithdrawalEligibility,
  getPlatformRules,
  settleMaturedInvestmentsForUser,
} from '../lib/eligibility.ts';
import {
  createSignedScreenshotUrl,
  deletePrivatePaymentScreenshot,
  uploadPrivatePaymentScreenshot,
  uploadPublicAsset,
} from '../lib/storage.ts';
import {
  serializeBankAccount,
  serializeBonusLedger,
  serializeChatConversation,
  serializeChatMessage,
  serializeCommission,
  serializeDeposit,
  serializeInvestment,
  serializeManualPayment,
  serializePaymentIntent,
  serializePlan,
  serializeRechargeOrder,
  serializeReferral,
  serializeScratchCard,
  serializeTransaction,
  serializeUpiBank,
  serializeUser,
  serializeUserNotification,
  serializeWithdrawal,
} from '../lib/serializers.ts';

async function refreshSettledUser(user: Record<string, any>) {
  const sb = getSupabaseAdmin();
  const settled = await settleMaturedInvestmentsForUser(Number(user.id));
  if (settled.settledCount > 0) {
    const { data: fresh } = await sb.from('users').select('*').eq('id', user.id).maybeSingle();
    if (fresh) return fresh;
  }
  return user;
}

async function ensureLegacyBankMigrated(user: Record<string, any>) {
  const sb = getSupabaseAdmin();
  const userId = Number(user.id);
  const { count } = await sb
    .from('bank_accounts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  if (Number(count || 0) > 0) return;

  const legacy = user.bank_details || {};
  if (legacy.accountNumber && legacy.ifscCode && legacy.accountHolderName && legacy.bankName) {
    const { masked, last4 } = maskAccountNumber(legacy.accountNumber);
    const accountCode = `BNK${String(userId).slice(-4).padStart(4, '0')}${last4}`;
    await sb.from('bank_accounts').insert({
      user_id: userId,
      account_code: accountCode,
      account_holder_name: legacy.accountHolderName,
      bank_name: legacy.bankName,
      account_number: legacy.accountNumber,
      account_number_masked: masked,
      account_number_last4: last4,
      ifsc_code: String(legacy.ifscCode).toUpperCase(),
      upi_id: legacy.upiId || '',
      is_locked: true,
    });
  }
}

export function registerUserRoutes(app: Hono) {
  // ---------------- AUTH / PROFILE ----------------
  app.get('/auth/me', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const activeUser = await refreshSettledUser(auth.user);
    return c.json({ success: true, user: serializeUser(activeUser) });
  });

  app.get('/users/profile', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const { count } = await sb
      .from('investments')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', auth.user.id)
      .eq('status', 'active');
    return c.json({
      success: true,
      user: serializeUser(auth.user),
      stats: { activeInvestmentsCount: Number(count || 0) },
    });
  });

  app.put('/users/profile', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const fullName = String(body.fullName || '').trim();
    if (fullName.length < 2) {
      return c.json(
        { success: false, message: 'Please provide a valid full name (at least 2 characters).' },
        400
      );
    }
    const sb = getSupabaseAdmin();
    const { data: updated } = await sb
      .from('users')
      .update({ full_name: fullName.slice(0, 80) })
      .eq('id', auth.user.id)
      .select('*')
      .single();
    return c.json({
      success: true,
      message: 'Profile updated successfully.',
      user: serializeUser(updated),
    });
  });

  app.put('/users/change-password', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const { currentPassword, newPassword } = body;
    if (!currentPassword || !newPassword) {
      return c.json({ success: false, message: 'Current and new passwords are required.' }, 400);
    }
    if (String(newPassword).length < 6) {
      return c.json({ success: false, message: 'New password must be at least 6 characters.' }, 400);
    }
    if (!comparePasswordSync(String(currentPassword), auth.user.password_hash)) {
      return c.json({ success: false, message: 'Current password is incorrect.' }, 401);
    }
    const sb = getSupabaseAdmin();
    await sb
      .from('users')
      .update({ password_hash: hashPasswordSync(String(newPassword)) })
      .eq('id', auth.user.id);
    return c.json({ success: true, message: 'Password changed successfully.' });
  });

  app.put('/users/change-recovery-pin', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const { currentPassword, newRecoveryPin } = body;
    if (!currentPassword || !/^\d{4,6}$/.test(String(newRecoveryPin || '').trim())) {
      return c.json(
        {
          success: false,
          message: 'Current password and a 4 to 6 digit Security Recovery PIN are required.',
        },
        400
      );
    }
    if (!comparePasswordSync(String(currentPassword), auth.user.password_hash)) {
      return c.json({ success: false, message: 'Current password is incorrect.' }, 401);
    }
    const sb = getSupabaseAdmin();
    await sb
      .from('users')
      .update({ recovery_pin_hash: hashPasswordSync(String(newRecoveryPin).trim()) })
      .eq('id', auth.user.id);
    return c.json({ success: true, message: 'Security Recovery PIN updated successfully.' });
  });

  app.get('/users/notifications', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const { data: rows } = await sb
      .from('user_notifications')
      .select('id, title, message, type, target_user_id, is_read, is_active, created_at')
      .eq('is_active', true)
      .or(`target_user_id.eq.${auth.user.id},target_user_id.is.null`)
      .order('created_at', { ascending: false })
      .limit(20);
    return c.json({
      success: true,
      notifications: (rows || []).map((r) => serializeUserNotification(r)),
    });
  });

  // ---------------- BANK ACCOUNTS ----------------
  app.get('/users/bank-accounts', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    await ensureLegacyBankMigrated(auth.user);
    const sb = getSupabaseAdmin();
    const { data: rows } = await sb
      .from('bank_accounts')
      .select('*')
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: false });
    return c.json({
      success: true,
      bankAccounts: (rows || []).map((r) => serializeBankAccount(r)),
    });
  });

  app.post('/users/bank-accounts', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const { accountHolderName, bankName, accountNumber, confirmAccountNumber, ifscCode, upiId } = body;

    if (!accountHolderName || String(accountHolderName).trim().length < 2) {
      return c.json({ success: false, message: 'Account holder name is required.' }, 400);
    }
    if (!bankName || String(bankName).trim().length < 2) {
      return c.json({ success: false, message: 'Bank name is required.' }, 400);
    }
    const cleanAcc = String(accountNumber || '').replace(/\s+/g, '');
    const cleanConfirm = String(confirmAccountNumber || '').replace(/\s+/g, '');
    if (!/^\d{8,18}$/.test(cleanAcc)) {
      return c.json({ success: false, message: 'Enter a valid 8–18 digit bank account number.' }, 400);
    }
    if (cleanAcc !== cleanConfirm) {
      return c.json({ success: false, message: 'Account Number and Confirm Account Number do not match.' }, 400);
    }
    const cleanIfsc = String(ifscCode || '').trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      return c.json(
        { success: false, message: 'Enter a valid 11-character IFSC code (e.g. HDFC0001234).' },
        400
      );
    }

    const sb = getSupabaseAdmin();
    const { data: dup } = await sb
      .from('bank_accounts')
      .select('id')
      .eq('user_id', auth.user.id)
      .eq('account_number', cleanAcc)
      .eq('ifsc_code', cleanIfsc)
      .maybeSingle();

    if (dup) {
      return c.json({ success: false, message: 'This bank account is already saved to your profile.' }, 409);
    }

    const { masked, last4 } = maskAccountNumber(cleanAcc);
    const accountCode = `BNK${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 89)}`;

    const { data: created, error } = await sb
      .from('bank_accounts')
      .insert({
        user_id: auth.user.id,
        account_code: accountCode,
        account_holder_name: String(accountHolderName).trim(),
        bank_name: String(bankName).trim(),
        account_number: cleanAcc,
        account_number_masked: masked,
        account_number_last4: last4,
        ifsc_code: cleanIfsc,
        upi_id: String(upiId || '').trim(),
        is_locked: true,
      })
      .select('*')
      .single();

    if (error || !created) {
      return c.json({ success: false, message: error?.message || 'Unable to save bank account.' }, 400);
    }

    if (!auth.user.bank_details?.accountNumber) {
      await sb
        .from('users')
        .update({
          bank_details: {
            accountHolderName: created.account_holder_name,
            accountNumber: cleanAcc,
            ifscCode: created.ifsc_code,
            bankName: created.bank_name,
            upiId: created.upi_id,
            updatedAt: new Date().toISOString(),
          },
        })
        .eq('id', auth.user.id);
    }

    return c.json(
      {
        success: true,
        message: 'Bank account added and locked securely.',
        bankAccount: serializeBankAccount(created),
      },
      201
    );
  });

  const rejectLocked = (c: any) =>
    c.json(
      {
        success: false,
        message:
          'Saved bank accounts are permanently locked and cannot be edited or deleted. Add a new bank account instead.',
      },
      403
    );
  app.put('/users/bank-accounts/:id', rejectLocked);
  app.patch('/users/bank-accounts/:id', rejectLocked);
  app.delete('/users/bank-accounts/:id', rejectLocked);
  app.put('/users/bank-details', rejectLocked);

  // ---------------- INVESTMENTS ----------------
  app.get('/investments', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    await settleMaturedInvestmentsForUser(Number(auth.user.id));

    const status = c.req.query('status');
    let query = sb
      .from('investments')
      .select('*')
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: false });
    if (status && ['active', 'matured', 'cancelled'].includes(status)) {
      query = query.eq('status', status);
    }

    const { data: rows } = await query;
    return c.json({
      success: true,
      investments: (rows || []).map((inv) => serializeInvestment(inv)),
      disclaimer: BUSINESS_RULES.INVESTMENT.YIELD_DISCLAIMER,
    });
  });

  app.post('/investments', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const planId = parseNumericId(body.planId);
    if (!planId) {
      return c.json({ success: false, message: 'Property plan ID is required.' }, 400);
    }

    const sb = getSupabaseAdmin();
    const { count: priorCount } = await sb
      .from('investments')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', auth.user.id);

    const { data: rpcRes, error } = await sb.rpc('rpc_invest_in_plan', {
      p_user_id: Number(auth.user.id),
      p_plan_id: planId,
    });

    if (error) {
      return c.json({ success: false, message: error.message || 'Unable to process investment.' }, 500);
    }
    if (!rpcRes?.ok) {
      return c.json(
        {
          success: false,
          message: rpcRes?.message || 'Unable to complete investment.',
        },
        Number(rpcRes?.status || 400) as any
      );
    }

    const serializedInv = serializeInvestment(rpcRes.investment);
    let milestoneCardIssued = false;
    if (Number(priorCount || 0) === 0) {
      const rules = await getPlatformRules();
      const expiryDays = rules.scratchCardSettings.expiryDays || BUSINESS_RULES.SCRATCH_CARD.EXPIRY_DAYS;
      const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString();
      await sb.from('scratch_cards').insert({
        user_id: Number(auth.user.id),
        title: 'First Property Investment Milestone',
        subtitle: 'Congratulations on activating your first property allocation!',
        source_type: 'investment_milestone',
        reward_amount:
          rules.scratchCardSettings.milestoneBonus ?? BUSINESS_RULES.SCRATCH_CARD.MILESTONE_BONUS,
        expires_at: expiresAt,
        issue_date_key: String(serializedInv.id),
      });
      milestoneCardIssued = true;
    }

    return c.json(
      {
        success: true,
        message: `Successfully invested ₹${serializedInv.investedAmount.toLocaleString('en-IN')} in ${serializedInv.planSnapshot?.name || 'Property Plan'}.`,
        investment: serializedInv,
        walletBalance: Number(rpcRes.walletBalance || 0),
        milestoneCardIssued,
      },
      201
    );
  });

  const handleClaimYield = async (c: any) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const invId = parseNumericId(c.req.param('id'));
    if (!invId) {
      return c.json({ success: false, message: 'Investment record not found.' }, 404);
    }

    const sb = getSupabaseAdmin();
    const { data: res, error } = await sb.rpc('rpc_settle_matured_investment', {
      p_user_id: Number(auth.user.id),
      p_investment_id: invId,
    });
    if (error) {
      return c.json({ success: false, message: error.message || 'Unable to settle yield.' }, 500);
    }
    if (!res?.ok) {
      return c.json({ success: false, message: res?.message || 'Investment record not found.' }, Number(res?.status || 404) as any);
    }

    const serializedInv = serializeInvestment(res.investment);
    const creditedAmount = Number(res.creditedAmount || 0);
    if (creditedAmount === 0) {
      return c.json({
        success: true,
        message: res.isMaturedByTime
          ? 'This cycle payout has already been credited to your wallet.'
          : 'Returns are credited to your wallet only after the full product cycle completes.',
        creditedAmount: 0,
        investment: serializedInv,
      });
    }

    return c.json({
      success: true,
      message: `Cycle completed! ₹${creditedAmount.toLocaleString('en-IN')} credited to your wallet.`,
      creditedAmount,
      creditedDays: Number(res.creditedDays || 0),
      walletBalance: Number(res.walletBalance || 0),
      investment: serializedInv,
    });
  };
  app.post('/investments/:id/claim-yield', handleClaimYield);
  app.post('/investments/:id/claim', handleClaimYield);

  // ---------------- WALLET ----------------
  app.get('/wallet', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const activeUser = await refreshSettledUser(auth.user);
    const sb = getSupabaseAdmin();
    const userId = Number(activeUser.id);

    const [activeInvRes, pendingWdRes, txRes, bonusRes, depRes, rules] = await Promise.all([
      sb
        .from('investments')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('status', 'active'),
      sb
        .from('withdrawals')
        .select('amount')
        .eq('user_id', userId)
        .in('status', ['pending', 'processing', 'approved']),
      sb
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(15),
      sb
        .from('bonus_ledger')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(20),
      sb
        .from('deposits')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(20),
      getPlatformRules(),
    ]);
    const eligibility = await computeWithdrawalEligibility(activeUser, rules);
    const rechargeLimits = resolveUserRechargeRules(activeUser, rules.minDepositAmount);

    const pendingWithdrawalAmount = (pendingWdRes.data || []).reduce(
      (sum, row) => sum + Number(row.amount || 0),
      0
    );

    return c.json({
      success: true,
      wallet: {
        availableBalance: Number(activeUser.wallet_balance || 0),
        bonusBalance: eligibility.bonusBalance,
        clearedCommissionBalance: eligibility.clearedCommissionBalance,
        pendingCommissionBalance: eligibility.pendingCommissionBalance,
        withdrawableBalance: eligibility.withdrawableBalance,
        successfulReferrals: eligibility.successfulReferrals,
        requiredReferrals: eligibility.requiredReferrals,
        hasCompletedFirstPlan: eligibility.hasCompletedFirstPlan,
        referralTargetActive: eligibility.referralTargetActive,
        isSpecialAccount: Boolean(eligibility.isSpecialAccount),
        minDepositAmount: rechargeLimits.minAmount,
        maxDepositAmount: rechargeLimits.maxAmount,
        isUnrestrictedDeposit: rechargeLimits.isUnrestrictedDeposit,
        flatCommissionAmount: eligibility.flatCommissionAmount,
        commissionMode: eligibility.commissionMode,
        totalDeposited: Number(activeUser.total_deposited || 0),
        totalWithdrawn: Number(activeUser.total_withdrawn || 0),
        totalInvested: Number(activeUser.total_invested || 0),
        totalEarnings: Number(activeUser.total_earnings || 0),
        totalReferralCommission: Number(activeUser.total_referral_commission || 0),
        activeInvestmentsCount: Number(activeInvRes.count || 0),
        pendingWithdrawalAmount,
      },
      eligibility,
      bonusLedger: (bonusRes.data || []).map(serializeBonusLedger),
      recentDeposits: (depRes.data || []).map(serializeDeposit),
      recentTransactions: (txRes.data || []).map((t) => serializeTransaction(t)),
    });
  });

  app.get('/wallet/transactions', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const type = c.req.query('type');
    const parsedLimit = Math.min(100, Math.max(1, Number(c.req.query('limit')) || 50));
    const parsedPage = Math.max(1, Number(c.req.query('page')) || 1);
    const from = (parsedPage - 1) * parsedLimit;
    const to = from + parsedLimit - 1;

    const sb = getSupabaseAdmin();
    let query = sb
      .from('transactions')
      .select('*', { count: 'exact' })
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (type && type !== 'all') {
      query = query.eq('type', type);
    }

    const { data: rows, count } = await query;
    const total = Number(count || 0);
    return c.json({
      success: true,
      transactions: (rows || []).map((t) => serializeTransaction(t)),
      pagination: {
        total,
        page: parsedPage,
        limit: parsedLimit,
        pages: Math.ceil(total / parsedLimit),
      },
    });
  });

  app.get('/wallet/bonus-ledger', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const { data: rows } = await sb
      .from('bonus_ledger')
      .select('*')
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    return c.json({
      success: true,
      bonusBalance: Number(auth.user.bonus_balance || 0),
      entries: (rows || []).map(serializeBonusLedger),
    });
  });

  app.get('/wallet/deposits', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const { data: rows } = await sb
      .from('deposits')
      .select('*')
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    return c.json({
      success: true,
      deposits: (rows || []).map(serializeDeposit),
    });
  });

  // ---------------- MANUAL UPI PAYMENTS & RECHARGE ----------------
  async function loadActiveReceivingBank() {
    const sb = getSupabaseAdmin();
    const { data: settings } = await sb
      .from('payment_settings')
      .select('active_bank_id, updated_at')
      .eq('key', 'default')
      .maybeSingle();
    if (!settings?.active_bank_id) return null;
    const { data: bank } = await sb
      .from('upi_bank_accounts')
      .select('*')
      .eq('id', settings.active_bank_id)
      .eq('is_enabled', true)
      .maybeSingle();
    if (!bank || !String(bank.upi_id || '').trim() || !String(bank.bank_name || '').trim()) {
      return null;
    }
    return serializeUpiBank(bank, { activeBankId: settings.active_bank_id });
  }

  app.get('/recharge/config', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const [rules, activeBank, plansRes] = await Promise.all([
      getPlatformRules(),
      loadActiveReceivingBank(),
      sb
        .from('property_plans')
        .select('*')
        .eq('is_active', true)
        .eq('is_archived', false)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
    ]);
    const rechargeLimits = resolveUserRechargeRules(auth.user, rules.minDepositAmount);
    return c.json({
      success: true,
      manualUpiEnabled: true,
      activeBank,
      plans: (plansRes.data || []).map(serializePlan),
      rules: {
        ...BUSINESS_RULES.RECHARGE,
        MIN_AMOUNT: rechargeLimits.minAmount,
        MAX_AMOUNT: rechargeLimits.maxAmount,
        QUICK_AMOUNTS: rechargeLimits.quickAmounts,
        IS_UNRESTRICTED: rechargeLimits.isUnrestrictedDeposit,
      },
    });
  });

  app.get('/recharge/active-bank', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const activeBank = await loadActiveReceivingBank();
    return c.json({
      success: true,
      activeBank,
    });
  });

  app.get('/recharge/history', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const [manualRes, intentRes, legacyRes] = await Promise.all([
      sb
        .from('manual_payments')
        .select('*')
        .eq('user_id', auth.user.id)
        .order('created_at', { ascending: false })
        .limit(100),
      sb
        .from('upi_payment_intents')
        .select('*')
        .eq('user_id', auth.user.id)
        .eq('status', 'initiated')
        .order('created_at', { ascending: false })
        .limit(5),
      sb
        .from('recharge_orders')
        .select('*')
        .eq('user_id', auth.user.id)
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    const manualRows = manualRes.data || [];
    const signedUrls = await Promise.all(
      manualRows.map((m) =>
        m.screenshot_path ? createSignedScreenshotUrl(m.screenshot_path, 3600) : Promise.resolve('')
      )
    );

    const manualPayments = manualRows.map((m, idx) =>
      serializeManualPayment(m, { screenshotUrl: signedUrls[idx] || '' })
    );
    const pendingIntents = (intentRes.data || []).map((i) => serializePaymentIntent(i));
    const legacyOrders = (legacyRes.data || []).map((o) => serializeRechargeOrder(o));

    return c.json({
      success: true,
      manualPayments,
      pendingIntents,
      legacyOrders,
      orders: legacyOrders,
    });
  });

  app.post('/recharge/manual-requests', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const rawPlanId = body.planId ? parseNumericId(body.planId) : null;
    const rawAmount = Number(body.amount);

    const sb = getSupabaseAdmin();
    const rules = await getPlatformRules();
    const rechargeLimits = resolveUserRechargeRules(auth.user, rules.minDepositAmount);

    let validatedAmount = Math.round(rawAmount);
    if (rawPlanId) {
      const { data: plan } = await sb
        .from('property_plans')
        .select('id, investment_amount, is_active, is_archived, total_units_available, units_sold')
        .eq('id', rawPlanId)
        .maybeSingle();
      if (!plan || !plan.is_active || plan.is_archived) {
        return c.json({ success: false, message: 'Selected property plan is not available.' }, 404);
      }
      if (Number(plan.units_sold || 0) >= Number(plan.total_units_available || 0)) {
        return c.json({ success: false, message: 'All units for this plan are currently subscribed.' }, 409);
      }
      validatedAmount = Math.round(Number(plan.investment_amount || 0));
    } else {
      const MIN_AMOUNT = rechargeLimits.minAmount;
      const MAX_AMOUNT = rechargeLimits.maxAmount;
      if (
        !Number.isFinite(rawAmount) ||
        rawAmount < MIN_AMOUNT ||
        validatedAmount < MIN_AMOUNT ||
        (MAX_AMOUNT !== null && validatedAmount > MAX_AMOUNT)
      ) {
        return c.json(
          {
            success: false,
            message:
              MAX_AMOUNT === null
                ? `Minimum deposit is ₹${MIN_AMOUNT.toLocaleString('en-IN')}.`
                : `Minimum deposit is ₹${MIN_AMOUNT.toLocaleString('en-IN')}. Amount must be between ₹${MIN_AMOUNT.toLocaleString('en-IN')} and ₹${MAX_AMOUNT.toLocaleString('en-IN')}.`,
          },
          400
        );
      }
    }

    const requestCode = `REQ${Date.now().toString().slice(-8)}${Math.floor(100 + Math.random() * 899)}`;
    const { data: rpcRes, error } = await sb.rpc('rpc_create_upi_payment_intent', {
      p_user_id: Number(auth.user.id),
      p_amount: validatedAmount,
      p_plan_id: rawPlanId,
      p_request_code: requestCode,
    });

    if (error) {
      return c.json({ success: false, message: error.message || 'Unable to initiate UPI payment.' }, 500);
    }
    if (!rpcRes?.ok) {
      return c.json(
        { success: false, message: rpcRes?.message || 'Unable to generate UPI payment request.' },
        Number(rpcRes?.status || 400) as any
      );
    }

    const serializedIntent = serializePaymentIntent(rpcRes.intent);
    if (serializedIntent.upiLinks?.standard) {
      await sb
        .from('upi_payment_intents')
        .update({ upi_link: serializedIntent.upiLinks.standard })
        .eq('id', rpcRes.intent.id);
    }

    return c.json(
      {
        success: true,
        message: `Payment request ${serializedIntent.requestCode} locked to ${serializedIntent.bankName}. Complete payment and submit your UTR below.`,
        intent: serializedIntent,
      },
      201
    );
  });

  app.post('/recharge/manual-requests/:id/cancel', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const intentId = parseNumericId(c.req.param('id'));
    if (!intentId) return c.json({ success: false, message: 'Payment request not found.' }, 404);
    const sb = getSupabaseAdmin();
    await sb
      .from('upi_payment_intents')
      .update({ status: 'cancelled' })
      .eq('id', intentId)
      .eq('user_id', Number(auth.user.id))
      .eq('status', 'initiated');
    return c.json({ success: true, message: 'Payment request cancelled.' });
  });

  app.post('/recharge/manual-payments', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;

    const form = await c.req.parseBody();
    const intentId = parseNumericId(String(form['intentId'] || ''));
    const rawUtr = String(form['utrNumber'] || '').trim();
    const screenshot = form['screenshot'] || form['file'] || form['image'];

    if (!intentId) {
      return c.json(
        { success: false, message: 'Active UPI payment request session is missing. Please initiate payment first.' },
        400
      );
    }

    if (!isValidUtrNumber(rawUtr)) {
      return c.json(
        {
          success: false,
          message: 'Please enter a valid 6–35 character alphanumeric UTR / UPI Reference Number.',
        },
        400
      );
    }

    if (!(screenshot instanceof File)) {
      return c.json(
        { success: false, message: 'Please upload a valid payment confirmation screenshot (JPG, PNG, or WEBP).' },
        400
      );
    }

    const normalizedUtr = normalizeUtr(rawUtr);
    const sb = getSupabaseAdmin();

    // Fast duplicate check prior to storing screenshot
    const [{ data: intentRow }, { data: dupPayment }, { data: dupDeposit }] = await Promise.all([
      sb
        .from('upi_payment_intents')
        .select('id, status')
        .eq('id', intentId)
        .eq('user_id', Number(auth.user.id))
        .maybeSingle(),
      sb
        .from('manual_payments')
        .select('id, status')
        .eq('normalized_utr', normalizedUtr)
        .in('status', ['pending', 'verified'])
        .maybeSingle(),
      sb
        .from('deposits')
        .select('id')
        .eq('normalized_utr', normalizedUtr)
        .maybeSingle(),
    ]);

    if (!intentRow) {
      return c.json({ success: false, message: 'Payment request session not found.' }, 404);
    }
    if (intentRow.status !== 'initiated') {
      return c.json(
        {
          success: false,
          message:
            intentRow.status === 'submitted'
              ? 'This payment request has already been submitted.'
              : 'This payment request was cancelled. Please initiate a new request.',
        },
        409
      );
    }
    if (dupPayment || dupDeposit) {
      return c.json(
        {
          success: false,
          message: `UTR ${rawUtr} has already been submitted or verified in the system.`,
        },
        409
      );
    }

    let uploadedPath = '';
    try {
      const uploaded = await uploadPrivatePaymentScreenshot({
        userId: auth.user.id,
        file: screenshot,
        prefix: `utr_${normalizedUtr.slice(-6)}`,
      });
      uploadedPath = uploaded.path;
    } catch (err: any) {
      return c.json({ success: false, message: err?.message || 'Screenshot upload failed.' }, 400);
    }

    const txnId = `UPI${Date.now().toString().slice(-8)}${Math.floor(1000 + Math.random() * 8999)}`;
    const { data: rpcRes, error } = await sb.rpc('rpc_submit_manual_payment', {
      p_user_id: Number(auth.user.id),
      p_intent_id: intentId,
      p_utr_number: rawUtr,
      p_normalized_utr: normalizedUtr,
      p_screenshot_path: uploadedPath,
      p_transaction_id: txnId,
    });

    if (error || !rpcRes?.ok) {
      await deletePrivatePaymentScreenshot(uploadedPath);
      return c.json(
        {
          success: false,
          message: rpcRes?.message || error?.message || 'Unable to submit payment proof.',
        },
        Number(rpcRes?.status || (error ? 500 : 400)) as any
      );
    }

    const signedUrl = await createSignedScreenshotUrl(uploadedPath, 3600);
    const payment = serializeManualPayment(rpcRes.payment, { screenshotUrl: signedUrl });

    return c.json(
      {
        success: true,
        message: `Payment ${payment.transactionId} submitted for manual bank verification. Your balance will update once verified.`,
        payment,
      },
      201
    );
  });

  // ---------------- WITHDRAWALS ----------------
  app.get('/withdrawals/config', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const activeUser = await refreshSettledUser(auth.user);
    const eligibility = await computeWithdrawalEligibility(activeUser);
    return c.json({
      success: true,
      rules: BUSINESS_RULES.WITHDRAWAL,
      eligibility,
    });
  });

  app.get('/withdrawals/eligibility', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const activeUser = await refreshSettledUser(auth.user);
    const eligibility = await computeWithdrawalEligibility(activeUser);
    return c.json({ success: true, eligibility });
  });

  app.get('/withdrawals', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const { data: rows } = await sb
      .from('withdrawals')
      .select('*')
      .eq('user_id', auth.user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    return c.json({
      success: true,
      withdrawals: (rows || []).map((w) => serializeWithdrawal(w, { forUser: true })),
    });
  });

  app.post('/withdrawals', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const activeUser = await refreshSettledUser(auth.user);
    const body = await c.req.json().catch(() => ({}));

    const amount = Number(body.amount);
    const bankAccountIdParam = parseNumericId(body.bankAccountId);
    const idempotencyKey = String(
      body.idempotencyKey || c.req.header('x-idempotency-key') || ''
    ).trim();

    const { MIN_AMOUNT, MAX_AMOUNT, FEE_PERCENT } = BUSINESS_RULES.WITHDRAWAL;
    if (!Number.isFinite(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
      return c.json(
        {
          success: false,
          message: `Withdrawal amount must be between ₹${MIN_AMOUNT.toLocaleString('en-IN')} and ₹${MAX_AMOUNT.toLocaleString('en-IN')}.`,
        },
        400
      );
    }

    await ensureLegacyBankMigrated(activeUser);
    const sb = getSupabaseAdmin();

    let resolvedBankId = bankAccountIdParam;
    if (!resolvedBankId) {
      const { data: userAccounts } = await sb
        .from('bank_accounts')
        .select('id')
        .eq('user_id', activeUser.id)
        .order('created_at', { ascending: false });
      if ((userAccounts || []).length === 1) {
        resolvedBankId = Number(userAccounts![0].id);
      } else if ((userAccounts || []).length > 1) {
        return c.json(
          { success: false, message: 'Please select a saved bank account for your withdrawal.' },
          400
        );
      }
    }

    if (!resolvedBankId) {
      return c.json(
        { success: false, message: 'Please add and select a saved bank account before withdrawing.' },
        400
      );
    }

    const eligibility = await computeWithdrawalEligibility(activeUser);
    if (!eligibility.eligible) {
      return c.json(
        {
          success: false,
          message: eligibility.reasons[0] || 'You are not eligible for withdrawal yet.',
          eligibility,
        },
        403
      );
    }

    const roundedAmount = Math.round(amount);
    if (roundedAmount > eligibility.withdrawableBalance) {
      return c.json(
        {
          success: false,
          message: `Maximum withdrawable amount is ₹${eligibility.withdrawableBalance.toLocaleString('en-IN')}${
            eligibility.excludedBonusBalance > 0
              ? ` (₹${eligibility.excludedBonusBalance.toLocaleString('en-IN')} promotional bonus is locked).`
              : '.'
          }`,
          eligibility,
        },
        400
      );
    }

    const walletBalance = Number(activeUser.wallet_balance || 0);
    const fromBonus =
      roundedAmount > walletBalance && eligibility.allowBonusWithdrawal
        ? roundedAmount - walletBalance
        : 0;

    const { data: res, error } = await sb.rpc('rpc_create_withdrawal', {
      p_user_id: Number(activeUser.id),
      p_bank_account_id: resolvedBankId,
      p_amount: roundedAmount,
      p_fee_percent: FEE_PERCENT,
      p_from_bonus: fromBonus,
      p_idempotency_key: idempotencyKey || '',
      p_eligibility_snapshot: {
        successfulReferrals: eligibility.successfulReferrals,
        requiredReferrals: eligibility.requiredReferrals,
        clearedCommissionBalance: eligibility.clearedCommissionBalance,
        bonusBalanceExcluded: fromBonus > 0 ? 0 : eligibility.excludedBonusBalance,
        isSpecialAccount: Boolean(eligibility.isSpecialAccount),
      },
    });

    if (error) {
      return c.json({ success: false, message: error.message || 'Withdrawal failed.' }, 500);
    }
    if (!res?.ok) {
      return c.json(
        {
          success: false,
          message: res?.message || 'Unable to submit withdrawal request.',
          ...(res?.withdrawal ? { withdrawal: serializeWithdrawal(res.withdrawal, { forUser: true }) } : {}),
        },
        Number(res?.status || 400) as any
      );
    }

    const wd = serializeWithdrawal(res.withdrawal, { forUser: true });
    if (res.idempotent) {
      return c.json(
        {
          success: false,
          message: 'Duplicate withdrawal submission detected.',
          withdrawal: wd,
        },
        409
      );
    }

    return c.json(
      {
        success: true,
        message: `Withdrawal request ${wd.requestId} (₹${roundedAmount.toLocaleString('en-IN')}) submitted successfully.`,
        withdrawal: wd,
        walletBalance: Number(res.walletBalance || 0),
      },
      201
    );
  });

  // ---------------- REFERRALS ----------------
  app.get('/referrals', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const activeUser = await refreshSettledUser(auth.user);
    const userId = Number(activeUser.id);
    const sb = getSupabaseAdmin();

    const [teamRes, refRes, commRes, rules, eligibility] = await Promise.all([
      sb
        .from('users')
        .select('id, full_name, mobile_number, total_invested, total_deposited, referral_path, created_at')
        .contains('referral_path', [userId])
        .order('created_at', { ascending: false }),
      sb
        .from('referrals')
        .select('*')
        .eq('referrer_id', userId)
        .order('created_at', { ascending: false })
        .limit(100),
      sb
        .from('commissions')
        .select('*')
        .eq('beneficiary_user_id', userId)
        .order('created_at', { ascending: false })
        .limit(100),
      getPlatformRules(),
      computeWithdrawalEligibility(activeUser),
    ]);

    const commissions = (commRes.data || []).map((cRow) => serializeCommission(cRow));
    const referralRecords = (refRes.data || []).map((rRow) => serializeReferral(rRow));

    const commissionBySourceUser = new Map<string, number>();
    for (const comm of commissions) {
      if (comm.status === 'rejected') continue;
      const key = String(comm.sourceUserId);
      commissionBySourceUser.set(key, (commissionBySourceUser.get(key) || 0) + comm.commissionAmount);
    }

    const levels: Record<number, any[]> = { 1: [], 2: [], 3: [] };
    let teamVolume = 0;

    for (const member of teamRes.data || []) {
      const pathArr = Array.isArray(member.referral_path) ? member.referral_path.map(Number) : [];
      const level = pathArr.indexOf(userId) + 1;
      if (level >= 1 && level <= 3) {
        teamVolume += Number(member.total_invested || 0);
        levels[level].push({
          id: String(member.id),
          fullName: member.full_name,
          maskedMobile: `+91 ${String(member.mobile_number).slice(0, 3)}****${String(member.mobile_number).slice(-3)}`,
          totalInvested: Number(member.total_invested || 0),
          totalDeposited: Number(member.total_deposited || 0),
          commissionEarnedFromMember: commissionBySourceUser.get(String(member.id)) || 0,
          joinedAt: member.created_at,
        });
      }
    }

    return c.json({
      success: true,
      referral: {
        referralCode: activeUser.referral_code,
        totalPartners: Math.max(
          levels[1].length + levels[2].length + levels[3].length,
          referralRecords.length
        ),
        directReferralsCount: referralRecords.length,
        successfulReferrals: eligibility.successfulReferrals,
        requiredReferrals: eligibility.requiredReferrals,
        hasCompletedFirstPlan: eligibility.hasCompletedFirstPlan,
        referralTargetActive: eligibility.referralTargetActive,
        isSpecialAccount: Boolean(eligibility.isSpecialAccount),
        unlimitedReferrals: true,
        flatCommissionAmount: rules.commissionSettings.flatCommissionAmount,
        commissionMode: rules.commissionSettings.mode,
        teamVolume,
        totalEarned: Number(activeUser.total_referral_commission || 0),
        clearedCommissionBalance: eligibility.clearedCommissionBalance,
        pendingCommissionBalance: eligibility.pendingCommissionBalance,
        bonusBalance: eligibility.bonusBalance,
        rates: rules.referralRates,
        disclosure: rules.referralDisclosure,
        signupBonus: rules.signupBonus,
        commissionSettings: rules.commissionSettings,
        referralTarget: rules.referralTarget,
        eligibility,
        referredUsers: referralRecords,
        levels,
        commissions,
        recentCommissions: commissions.slice(0, 30),
      },
    });
  });

  // ---------------- SCRATCH CARDS ----------------
  app.get('/scratch-cards', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const todayKey = new Date().toISOString().slice(0, 10);
    const sb = getSupabaseAdmin();

    const [cardsRes, dailyRes, rules] = await Promise.all([
      sb
        .from('scratch_cards')
        .select('*')
        .eq('user_id', auth.user.id)
        .order('is_scratched', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(30),
      sb
        .from('scratch_cards')
        .select('reward_amount, is_scratched, issue_date_key, created_at')
        .eq('user_id', auth.user.id)
        .eq('source_type', 'daily_checkin')
        .order('created_at', { ascending: true }),
      getPlatformRules(),
    ]);

    const dailyCards = dailyRes.data || [];
    const schedule = resolveDailyScheduleTiers(rules.scratchCardSettings.dailyRewardTiers);
    const dailyIssuedToday = dailyCards.some((card) => card.issue_date_key === todayKey);

    return c.json({
      success: true,
      cards: (cardsRes.data || []).map((card) => serializeScratchCard(card, { hideUnscratched: true })),
      dailyIssuedToday,
      dailySchedule: buildDailyScheduleState(schedule, dailyCards, dailyIssuedToday),
    });
  });

  const handleClaimDaily = async (c: any) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const todayKey = new Date().toISOString().slice(0, 10);
    const sb = getSupabaseAdmin();

    const { data: claimedUser } = await sb
      .from('users')
      .update({ last_scratch_card_date: todayKey })
      .eq('id', auth.user.id)
      .or(`last_scratch_card_date.neq.${todayKey},last_scratch_card_date.is.null`)
      .select('id')
      .maybeSingle();

    if (!claimedUser) {
      return c.json(
        { success: false, message: 'Today’s daily investor scratch card has already been claimed.' },
        409
      );
    }

    const [dailyCountRes, rules] = await Promise.all([
      sb
        .from('scratch_cards')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', auth.user.id)
        .eq('source_type', 'daily_checkin'),
      getPlatformRules(),
    ]);

    const schedule = resolveDailyScheduleTiers(rules.scratchCardSettings.dailyRewardTiers);
    const expiryDays = rules.scratchCardSettings.expiryDays || BUSINESS_RULES.SCRATCH_CARD.EXPIRY_DAYS;
    const existingDailyCount = Number(dailyCountRes.count || 0);
    const dayIndex = existingDailyCount % schedule.length;
    const cycleDay = dayIndex + 1;
    const rewardAmount = schedule[dayIndex];
    const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString();

    const { data: card, error } = await sb
      .from('scratch_cards')
      .insert({
        user_id: Number(auth.user.id),
        title: `Day ${cycleDay} Daily Scratch Card`,
        subtitle: `Day ${cycleDay} of ${schedule.length} daily check-in · ${todayKey}`,
        source_type: 'daily_checkin',
        cycle_day: cycleDay,
        reward_amount: rewardAmount,
        expires_at: expiresAt,
        issue_date_key: todayKey,
      })
      .select('*')
      .single();

    if (error || !card) {
      return c.json({ success: false, message: 'Unable to claim daily scratch card.' }, 500);
    }

    return c.json(
      {
        success: true,
        message: `Day ${cycleDay}/${schedule.length} scratch card unlocked! Scratch below to reveal your reward.`,
        card: serializeScratchCard(card, { hideUnscratched: true }),
        cycleDay,
      },
      201
    );
  };
  app.post('/scratch-cards/claim-daily', handleClaimDaily);
  app.post('/scratch-cards/daily', handleClaimDaily);

  app.post('/scratch-cards/:id/reveal', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const cardId = parseNumericId(c.req.param('id'));
    if (!cardId) {
      return c.json({ success: false, message: 'Scratch card not found.' }, 404);
    }
    const sb = getSupabaseAdmin();
    const { data: res, error } = await sb.rpc('rpc_reveal_scratch_card', {
      p_user_id: Number(auth.user.id),
      p_card_id: cardId,
    });
    if (error) {
      return c.json({ success: false, message: error.message || 'Unable to reveal card.' }, 500);
    }
    if (!res?.ok) {
      return c.json(
        {
          success: false,
          message: res?.message || 'This scratch card is already scratched, expired, or unavailable.',
        },
        Number(res?.status || 409) as any
      );
    }
    const card = serializeScratchCard(res.card, { hideUnscratched: false });
    return c.json({
      success: true,
      message: `Congrats! ₹${card.rewardAmount} credited to your wallet.`,
      card,
      walletBalance: Number(res.walletBalance || 0),
    });
  });

  // ---------------- SUPPORT CHAT ----------------
  app.get('/chat/conversations', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const { data: rows } = await sb
      .from('chat_conversations')
      .select('*')
      .eq('user_id', auth.user.id)
      .order('last_message_at', { ascending: false })
      .limit(50);

    const conversations = (rows || []).map((row) => serializeChatConversation(row));
    const unreadCount = conversations.reduce((sum, conv) => sum + conv.unreadByUser, 0);

    return c.json({
      success: true,
      conversations,
      unreadCount,
      presence: { adminOnline: true, onlineUserIds: [] },
    });
  });

  app.post('/chat/conversations', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const cleanSubject = String(body.subject || 'Help & Support').trim().slice(0, 120) || 'Help & Support';
    const cleanMsg = String(body.initialMessage || '').trim();
    const nowIso = new Date().toISOString();

    const sb = getSupabaseAdmin();
    const { data: conv, error } = await sb
      .from('chat_conversations')
      .insert({
        user_id: Number(auth.user.id),
        subject: cleanSubject,
        status: 'active',
        last_message_text: cleanMsg || 'Conversation started',
        last_message_at: nowIso,
        unread_by_admin: cleanMsg ? 1 : 0,
        unread_by_user: 0,
      })
      .select('*')
      .single();

    if (error || !conv) {
      return c.json({ success: false, message: 'Unable to create conversation.' }, 500);
    }

    let firstMessage = null;
    if (cleanMsg) {
      const { data: msg } = await sb
        .from('chat_messages')
        .insert({
          conversation_id: conv.id,
          sender_id: Number(auth.user.id),
          sender_role: 'user',
          message_type: 'text',
          text: cleanMsg,
        })
        .select('*')
        .single();
      firstMessage = msg ? serializeChatMessage(msg) : null;
    }

    return c.json(
      {
        success: true,
        conversation: serializeChatConversation(conv),
        firstMessage,
      },
      201
    );
  });

  app.get('/chat/conversations/:id/messages', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const convId = parseNumericId(c.req.param('id'));
    if (!convId) {
      return c.json({ success: false, message: 'Conversation not found.' }, 404);
    }

    const sb = getSupabaseAdmin();
    const { data: conv } = await sb
      .from('chat_conversations')
      .select('*')
      .eq('id', convId)
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (!conv) {
      return c.json({ success: false, message: 'Conversation not found.' }, 404);
    }

    await sb
      .from('chat_messages')
      .update({ is_read: true })
      .eq('conversation_id', conv.id)
      .eq('sender_role', 'admin')
      .eq('is_read', false);

    if (Number(conv.unread_by_user || 0) > 0) {
      await sb.from('chat_conversations').update({ unread_by_user: 0 }).eq('id', conv.id);
      conv.unread_by_user = 0;
    }

    const { data: msgs } = await sb
      .from('chat_messages')
      .select('*')
      .eq('conversation_id', conv.id)
      .order('created_at', { ascending: true })
      .limit(300);

    return c.json({
      success: true,
      conversation: serializeChatConversation(conv),
      messages: (msgs || []).map(serializeChatMessage),
      presence: { adminOnline: true, onlineUserIds: [] },
    });
  });

  app.post('/chat/conversations/:id/messages', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const convId = parseNumericId(c.req.param('id'));
    if (!convId) {
      return c.json({ success: false, message: 'Conversation not found.' }, 404);
    }

    const sb = getSupabaseAdmin();
    const { data: conv } = await sb
      .from('chat_conversations')
      .select('*')
      .eq('id', convId)
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (!conv) {
      return c.json({ success: false, message: 'Conversation not found.' }, 404);
    }
    if (conv.status === 'closed') {
      return c.json(
        { success: false, message: 'This conversation is closed. Please start a new conversation.' },
        400
      );
    }

    const body = await c.req.json().catch(() => ({}));
    const text = String(body.text || '').trim();
    const imageUrl = String(body.imageUrl || '').trim();
    if (!text && !imageUrl) {
      return c.json({ success: false, message: 'Please enter a message or attach an image.' }, 400);
    }

    const { data: msg, error } = await sb
      .from('chat_messages')
      .insert({
        conversation_id: conv.id,
        sender_id: Number(auth.user.id),
        sender_role: 'user',
        message_type: imageUrl && !text ? 'image' : 'text',
        text,
        image_url: imageUrl,
      })
      .select('*')
      .single();

    if (error || !msg) {
      return c.json({ success: false, message: 'Unable to send message.' }, 500);
    }

    const { data: updatedConv } = await sb
      .from('chat_conversations')
      .update({
        last_message_text: text || '[Image Attachment]',
        last_message_at: msg.created_at,
        unread_by_admin: Number(conv.unread_by_admin || 0) + 1,
        status: conv.status === 'resolved' ? 'active' : conv.status,
      })
      .eq('id', conv.id)
      .select('*')
      .single();

    return c.json(
      {
        success: true,
        message: serializeChatMessage(msg),
        conversation: serializeChatConversation(updatedConv || conv),
      },
      201
    );
  });

  app.post('/chat/upload', async (c) => {
    const auth = await requireUser(c);
    if (auth.error) return auth.error;
    const form = await c.req.parseBody();
    const file = form['image'] || form['file'];
    if (!(file instanceof File)) {
      return c.json({ success: false, message: 'No image file provided.' }, 400);
    }
    const uploaded = await uploadPublicAsset({
      bucket: 'chat-images',
      file,
      prefix: `chat_${auth.user.id}`,
      allowPdf: false,
    });
    return c.json({ success: true, url: uploaded.url, fileName: uploaded.fileName }, 201);
  });
}
