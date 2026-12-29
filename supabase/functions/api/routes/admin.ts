import { Hono } from 'jsr:@hono/hono@^4.7.0';
import { getSupabaseAdmin } from '../lib/db.ts';
import {
  BUSINESS_RULES,
  computeAnalyticsDateRange,
  isValidUpiId,
  normalizeMobileNumber,
} from '../lib/pureLogic.mjs';
import {
  comparePasswordSync,
  hashPasswordSync,
  logAdminAction,
  parseNumericId,
  requireAdmin,
  signJwt,
} from '../lib/auth.ts';
import { computeWithdrawalEligibility, getPlatformRules } from '../lib/eligibility.ts';
import {
  clearStorageBuckets,
  createSignedScreenshotUrl,
  deletePaymentQrCode,
  deleteStorageObjectsByUrls,
  uploadPaymentQrCode,
  uploadPublicAsset,
} from '../lib/storage.ts';
import {
  STATUS_LABELS,
  serializeAdmin,
  serializeAnnouncement,
  serializeAuditLog,
  serializeBankAccount,
  serializeBonusLedger,
  serializeChatConversation,
  serializeChatMessage,
  serializeCommission,
  serializeInvestment,
  serializeManualPayment,
  serializePaymentAuditLog,
  serializePlan,
  serializeProperty,
  serializeRechargeOrder,
  serializeReferral,
  serializeScratchCard,
  serializeTransaction,
  serializeUpiBank,
  serializeUser,
  serializeUserNotification,
  serializeWithdrawal,
} from '../lib/serializers.ts';

async function fetchUsersMap(ids: Array<number | string | null | undefined>) {
  const cleanIds = Array.from(
    new Set(ids.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))
  );
  const map = new Map<number, Record<string, any>>();
  if (cleanIds.length === 0) return map;
  const sb = getSupabaseAdmin();
  const { data } = await sb
    .from('users')
    .select(
      'id, full_name, mobile_number, referral_code, status, wallet_balance, total_deposited, total_invested, is_special_account, referral_target_override, cleared_commission_balance, pending_commission_balance, created_at'
    )
    .in('id', cleanIds);
  for (const row of data || []) {
    map.set(Number(row.id), row);
  }
  return map;
}

function escapeCsv(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function getIsoWeekKey(dt: Date): string {
  const d = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function registerAdminRoutes(app: Hono) {
  // ---------------- ADMIN AUTH ----------------
  app.post('/admin/auth/login', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const rawIdentifier = String(body.identifier || body.username || body.mobileNumber || '').trim();
    const password = String(body.password || '');

    if (!rawIdentifier || !password) {
      return c.json(
        { success: false, message: 'Please enter a valid mobile number and your password.' },
        400
      );
    }

    const lowerId = rawIdentifier.toLowerCase();
    const normalizedMobile = normalizeMobileNumber(rawIdentifier);
    const sb = getSupabaseAdmin();

    const orParts = [`username.eq.${lowerId}`];
    if (normalizedMobile) orParts.push(`mobile_number.eq.${normalizedMobile}`);

    const { data: admin } = await sb
      .from('users')
      .select('*')
      .eq('role', 'admin')
      .or(orParts.join(','))
      .maybeSingle();

    if (!admin) {
      return c.json(
        {
          success: false,
          message: 'Incorrect mobile number or password. Please double-check your details and try again.',
        },
        401
      );
    }

    if (admin.status === 'suspended') {
      return c.json(
        { success: false, message: 'This account is currently inactive. Please contact support for assistance.' },
        403
      );
    }

    if (!comparePasswordSync(password, admin.password_hash)) {
      return c.json(
        {
          success: false,
          message: 'Incorrect mobile number or password. Please double-check your details and try again.',
        },
        401
      );
    }

    const token = await signJwt({ id: String(admin.id), role: 'admin' });
    await logAdminAction({
      admin,
      action: 'ADMIN_LOGIN',
      targetType: 'User',
      targetId: admin.id,
      summary: `Administrator ${admin.username || admin.mobile_number} signed in`,
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: 'Admin signed in successfully.',
      token,
      admin: serializeAdmin(admin),
    });
  });

  app.get('/admin/auth/me', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    return c.json({ success: true, admin: serializeAdmin(auth.admin) });
  });

  // ---------------- SETTINGS & AUDIT LOGS ----------------
  app.put('/admin/settings/profile', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const sb = getSupabaseAdmin();
    const updates: Record<string, any> = {};

    if (body.fullName && String(body.fullName).trim().length >= 2) {
      updates.full_name = String(body.fullName).trim().slice(0, 80);
    }
    if (body.username && String(body.username).trim().length >= 3) {
      const cleanUsername = String(body.username).trim().toLowerCase();
      const { data: dup } = await sb
        .from('users')
        .select('id')
        .eq('username', cleanUsername)
        .neq('id', auth.admin.id)
        .maybeSingle();
      if (dup) {
        return c.json({ success: false, message: 'Username already taken.' }, 409);
      }
      updates.username = cleanUsername;
    }

    let adminRow = auth.admin;
    if (Object.keys(updates).length > 0) {
      const { data } = await sb.from('users').update(updates).eq('id', auth.admin.id).select('*').single();
      if (data) adminRow = data;
    }

    await logAdminAction({
      admin: adminRow,
      action: 'ADMIN_PROFILE_UPDATED',
      targetType: 'User',
      targetId: adminRow.id,
      summary: 'Updated administrator profile settings',
      req: c.req.raw,
    });

    return c.json({ success: true, message: 'Admin profile updated.', admin: serializeAdmin(adminRow) });
  });

  app.put('/admin/settings/change-password', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const { currentPassword, newPassword } = body;
    if (!currentPassword || !newPassword || String(newPassword).length < 8) {
      return c.json(
        { success: false, message: 'Current password and a new password (min 8 characters) are required.' },
        400
      );
    }
    if (!comparePasswordSync(String(currentPassword), auth.admin.password_hash)) {
      return c.json({ success: false, message: 'Current password is incorrect.' }, 401);
    }
    const sb = getSupabaseAdmin();
    await sb
      .from('users')
      .update({ password_hash: hashPasswordSync(String(newPassword)) })
      .eq('id', auth.admin.id);

    await logAdminAction({
      admin: auth.admin,
      action: 'ADMIN_PASSWORD_CHANGED',
      targetType: 'User',
      targetId: auth.admin.id,
      summary: 'Changed administrator password',
      req: c.req.raw,
    });

    return c.json({ success: true, message: 'Administrator password updated.' });
  });

  app.get('/admin/settings/audit-logs', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const limit = Math.min(200, Math.max(10, Number(c.req.query('limit')) || 60));
    const sb = getSupabaseAdmin();
    const { data: logs } = await sb
      .from('admin_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    return c.json({ success: true, logs: (logs || []).map(serializeAuditLog) });
  });

  // ---------------- DASHBOARD ----------------
  app.get('/admin/dashboard', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();

    const now = new Date();
    const fourteenDaysAgo = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
    fourteenDaysAgo.setHours(0, 0, 0, 0);
    const eightWeeksAgo = new Date(now.getTime() - 56 * 24 * 60 * 60 * 1000);
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

    const [
      usersRes,
      invRes,
      recRes,
      manualPayRes,
      wdRes,
      txRes,
      recentTxRes,
    ] = await Promise.all([
      sb.from('users').select('id, status, created_at').eq('role', 'user'),
      sb.from('investments').select('id, status, invested_amount, created_at'),
      sb.from('recharge_orders').select('amount, status, created_at').eq('status', 'paid'),
      sb.from('manual_payments').select('amount, status, verified_at, created_at').in('status', ['verified', 'pending']),
      sb.from('withdrawals').select('amount, status, created_at'),
      sb
        .from('transactions')
        .select('type, direction, amount, status, created_at')
        .or(`created_at.gte.${fourteenDaysAgo.toISOString()},type.in.(yield,referral_commission,scratch_bonus)`),
      sb.from('transactions').select('*').order('created_at', { ascending: false }).limit(8),
    ]);

    const users = usersRes.data || [];
    const totalUsers = users.length;
    const activeUsers = users.filter((u) => u.status !== 'suspended').length;

    const invs = invRes.data || [];
    const totalInvestmentsCount = invs.length;
    let activeInvestmentsCount = 0;
    let activeInvestmentsAmount = 0;
    let completedInvestmentsCount = 0;
    let completedInvestmentsAmount = 0;
    const weeklyMap = new Map<string, { amount: number; count: number }>();

    for (const inv of invs) {
      const amt = Number(inv.invested_amount || 0);
      if (inv.status === 'active') {
        activeInvestmentsCount += 1;
        activeInvestmentsAmount += amt;
      } else if (inv.status === 'matured') {
        completedInvestmentsCount += 1;
        completedInvestmentsAmount += amt;
      }
      const createdAt = new Date(inv.created_at);
      if (createdAt >= eightWeeksAgo) {
        const wk = getIsoWeekKey(createdAt);
        const cur = weeklyMap.get(wk) || { amount: 0, count: 0 };
        cur.amount += amt;
        cur.count += 1;
        weeklyMap.set(wk, cur);
      }
    }

    const paidRecharges = recRes.data || [];
    const manualRows = manualPayRes.data || [];
    const verifiedManual = manualRows.filter((m) => m.status === 'verified');
    const pendingManual = manualRows.filter((m) => m.status === 'pending');
    const totalRechargeCount = paidRecharges.length + verifiedManual.length;
    const totalRechargeAmount =
      paidRecharges.reduce((s, r) => s + Number(r.amount || 0), 0) +
      verifiedManual.reduce((s, m) => s + Number(m.amount || 0), 0);
    const pendingManualPaymentsCount = pendingManual.length;
    const pendingManualPaymentsAmount = pendingManual.reduce((s, m) => s + Number(m.amount || 0), 0);

    const wds = wdRes.data || [];
    let totalWithdrawalsCount = 0;
    let totalWithdrawalAmount = 0;
    let pendingWithdrawalsCount = 0;
    let pendingWithdrawalsAmount = 0;
    const monthWithdrawalMap = new Map<string, number>();

    for (const w of wds) {
      const amt = Number(w.amount || 0);
      if (w.status === 'paid') {
        totalWithdrawalsCount += 1;
        totalWithdrawalAmount += amt;
        const dt = new Date(w.created_at);
        if (dt >= sixMonthsAgo) {
          const k = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
          monthWithdrawalMap.set(k, (monthWithdrawalMap.get(k) || 0) + amt);
        }
      } else if (['pending', 'processing', 'approved'].includes(w.status)) {
        pendingWithdrawalsCount += 1;
        pendingWithdrawalsAmount += amt;
      }
    }

    const monthRechargeMap = new Map<string, number>();
    for (const r of paidRecharges) {
      const dt = new Date(r.created_at);
      if (dt >= sixMonthsAgo) {
        const k = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        monthRechargeMap.set(k, (monthRechargeMap.get(k) || 0) + Number(r.amount || 0));
      }
    }
    for (const m of verifiedManual) {
      const dt = new Date(m.verified_at || m.created_at);
      if (dt >= sixMonthsAgo) {
        const k = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        monthRechargeMap.set(k, (monthRechargeMap.get(k) || 0) + Number(m.amount || 0));
      }
    }

    let totalEarningsDistributed = 0;
    const txDayMap = new Map<string, { credits: number; debits: number; count: number }>();
    for (const t of txRes.data || []) {
      const amt = Number(t.amount || 0);
      if (
        ['yield', 'referral_commission', 'scratch_bonus'].includes(t.type) &&
        t.status === 'completed'
      ) {
        totalEarningsDistributed += amt;
      }
      const dt = new Date(t.created_at);
      if (dt >= fourteenDaysAgo) {
        const key = dt.toISOString().slice(0, 10);
        const cur = txDayMap.get(key) || { credits: 0, debits: 0, count: 0 };
        if (t.direction === 'credit') cur.credits += amt;
        else if (t.direction === 'debit') cur.debits += amt;
        cur.count += 1;
        txDayMap.set(key, cur);
      }
    }

    const growthMap = new Map<string, number>();
    for (const u of users) {
      const dt = new Date(u.created_at);
      if (dt >= fourteenDaysAgo) {
        const key = dt.toISOString().slice(0, 10);
        growthMap.set(key, (growthMap.get(key) || 0) + 1);
      }
    }

    const dailyTransactions = [];
    const userGrowth = [];
    for (let i = 13; i >= 0; i -= 1) {
      const dt = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      const row = txDayMap.get(key);
      dailyTransactions.push({
        date: label,
        credits: row?.credits || 0,
        debits: row?.debits || 0,
        count: row?.count || 0,
      });
      userGrowth.push({
        date: label,
        newUsers: growthMap.get(key) || 0,
      });
    }

    const monthlyRevenue = [];
    for (let i = 5; i >= 0; i -= 1) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      const rec = monthRechargeMap.get(key) || 0;
      const wd = monthWithdrawalMap.get(key) || 0;
      monthlyRevenue.push({ month: label, recharges: rec, withdrawals: wd, netFlow: rec - wd });
    }

    const weeklyInvestments = Array.from(weeklyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([week, val]) => ({ week, amount: val.amount, count: val.count }));

    const recentRows = recentTxRes.data || [];
    const userMap = await fetchUsersMap(recentRows.map((t) => t.user_id));
    const recentTransactions = recentRows.map((t) =>
      serializeTransaction({ ...t, user: userMap.get(Number(t.user_id)) }, true)
    );

    return c.json({
      success: true,
      kpis: {
        totalUsers,
        activeUsers,
        totalInvestmentsCount,
        totalInvestmentsAmount: activeInvestmentsAmount + completedInvestmentsAmount,
        activeInvestmentsCount,
        activeInvestmentsAmount,
        completedInvestmentsCount,
        completedInvestmentsAmount,
        totalRechargeAmount,
        totalRechargeCount,
        pendingManualPaymentsCount,
        pendingManualPaymentsAmount,
        totalWithdrawalsAmount: totalWithdrawalAmount,
        totalWithdrawalsCount,
        pendingWithdrawalsCount,
        pendingWithdrawalsAmount,
        totalEarningsDistributed,
        totalPlatformRevenue: Math.max(0, totalRechargeAmount - totalWithdrawalAmount),
      },
      charts: {
        dailyTransactions,
        weeklyInvestments,
        monthlyRevenue,
        userGrowth,
      },
      recentTransactions,
    });
  });

  // ---------------- USERS ----------------
  app.get('/admin/users', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const search = String(c.req.query('search') || '').trim();
    const status = c.req.query('status') || 'all';
    const kycStatus = c.req.query('kycStatus') || 'all';
    const accountType = c.req.query('accountType') || 'all';
    const parsedLimit = Math.min(100, Math.max(1, Number(c.req.query('limit')) || 30));
    const parsedPage = Math.max(1, Number(c.req.query('page')) || 1);
    const from = (parsedPage - 1) * parsedLimit;
    const to = from + parsedLimit - 1;

    const sb = getSupabaseAdmin();
    let query = sb
      .from('users')
      .select('*', { count: 'exact' })
      .eq('role', 'user')
      .order('created_at', { ascending: false })
      .range(from, to);

    if (status === 'active') query = query.neq('status', 'suspended');
    else if (status === 'suspended') query = query.eq('status', 'suspended');

    if (kycStatus !== 'all' && ['unverified', 'pending', 'verified', 'rejected'].includes(kycStatus)) {
      query = query.filter('kyc->>status', 'eq', kycStatus);
    }

    if (accountType === 'special') query = query.eq('is_special_account', true);
    else if (accountType === 'normal') query = query.eq('is_special_account', false);

    if (search) {
      const safe = search.replace(/[,%()]/g, '');
      query = query.or(
        `full_name.ilike.%${safe}%,mobile_number.ilike.%${safe}%,referral_code.ilike.%${safe}%`
      );
    }

    const { data: rows, count } = await query;
    const total = Number(count || 0);
    return c.json({
      success: true,
      users: (rows || []).map(serializeUser),
      pagination: {
        total,
        page: parsedPage,
        limit: parsedLimit,
        pages: Math.ceil(total / parsedLimit),
      },
    });
  });

  app.get('/admin/users/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const userId = parseNumericId(c.req.param('id'));
    if (!userId) return c.json({ success: false, message: 'User not found.' }, 404);

    const sb = getSupabaseAdmin();
    const { data: user } = await sb.from('users').select('*').eq('id', userId).maybeSingle();
    if (!user) return c.json({ success: false, message: 'User not found.' }, 404);

    let refByUser = null;
    if (user.referred_by) {
      const { data: rb } = await sb
        .from('users')
        .select('id, full_name, mobile_number, referral_code')
        .eq('id', user.referred_by)
        .maybeSingle();
      refByUser = rb;
    }

    const [invRes, txRes, refRes, legacyRefRes, commRes, bonusRes, eligibility] = await Promise.all([
      sb.from('investments').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
      sb.from('transactions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
      sb.from('referrals').select('*').eq('referrer_id', userId).order('created_at', { ascending: false }).limit(100),
      sb
        .from('users')
        .select('id, full_name, mobile_number, total_deposited, total_invested, created_at')
        .eq('referred_by', userId)
        .order('created_at', { ascending: false })
        .limit(100),
      sb
        .from('commissions')
        .select('*')
        .eq('beneficiary_user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50),
      sb
        .from('bonus_ledger')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30),
      computeWithdrawalEligibility(user),
    ]);

    const refUsersMap = await fetchUsersMap((refRes.data || []).map((r) => r.referred_user_id));
    const referralsMade = (refRes.data || []).map((r) =>
      serializeReferral({ ...r, referred: refUsersMap.get(Number(r.referred_user_id)) }, true)
    );
    const seenIds = new Set(referralsMade.map((r) => String(r.referredUserId?._id || r.referredUserId)));
    for (const lu of legacyRefRes.data || []) {
      if (!seenIds.has(String(lu.id))) {
        referralsMade.push({
          _id: `legacy_${lu.id}`,
          id: `legacy_${lu.id}`,
          referrerId: String(userId),
          referredUserId: {
            _id: String(lu.id),
            id: String(lu.id),
            fullName: lu.full_name,
            mobileNumber: lu.mobile_number,
            totalDeposited: Number(lu.total_deposited || 0),
            totalInvested: Number(lu.total_invested || 0),
            createdAt: lu.created_at,
          },
          referredName: lu.full_name || 'Investor',
          referredMobileMasked: lu.mobile_number || '',
          referralCodeUsed: user.referral_code || '',
          status:
            Number(lu.total_deposited || 0) >= 250 || Number(lu.total_invested || 0) > 0
              ? 'qualified'
              : 'registered',
          purchaseAmount: Number(lu.total_invested || 0),
          qualifyingPlanName: '',
          createdAt: lu.created_at,
        } as any);
      }
    }

    return c.json({
      success: true,
      user: serializeUser({ ...user, referred_by_user: refByUser }),
      investments: (invRes.data || []).map(serializeInvestment),
      transactions: (txRes.data || []).map((t) => serializeTransaction(t)),
      referralsMade,
      commissionsEarned: (commRes.data || []).map((cm) => serializeCommission(cm)),
      bonusLedger: (bonusRes.data || []).map(serializeBonusLedger),
      eligibility,
    });
  });

  app.patch('/admin/users/:id/status', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const userId = parseNumericId(c.req.param('id'));
    const body = await c.req.json().catch(() => ({}));
    if (!['active', 'suspended'].includes(body.status)) {
      return c.json({ success: false, message: 'Status must be active or suspended.' }, 400);
    }
    if (!userId) return c.json({ success: false, message: 'User record not found.' }, 404);

    const sb = getSupabaseAdmin();
    const { data: user } = await sb
      .from('users')
      .select('*')
      .eq('id', userId)
      .eq('role', 'user')
      .maybeSingle();
    if (!user) return c.json({ success: false, message: 'User record not found.' }, 404);

    const prevStatus = user.status;
    const { data: updated } = await sb
      .from('users')
      .update({ status: body.status })
      .eq('id', userId)
      .select('*')
      .single();

    await logAdminAction({
      admin: auth.admin,
      action: 'USER_STATUS_UPDATED',
      targetType: 'User',
      targetId: userId,
      summary: `Changed status of ${user.mobile_number} from ${prevStatus} to ${body.status}`,
      details: { prevStatus, newStatus: body.status },
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `Account ${body.status === 'suspended' ? 'suspended' : 'activated'} successfully.`,
      user: serializeUser(updated),
    });
  });

  app.patch('/admin/users/:id/eligibility', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const userId = parseNumericId(c.req.param('id'));
    const body = await c.req.json().catch(() => ({}));
    if (!userId) return c.json({ success: false, message: 'User record not found.' }, 404);

    const rawOverride = body.referralTargetOverride;
    let parsedOverride: number | null = null;
    if (rawOverride !== null && rawOverride !== undefined && String(rawOverride).trim() !== '') {
      parsedOverride = Number(rawOverride);
      if (!Number.isFinite(parsedOverride) || parsedOverride < 0 || parsedOverride > 100) {
        return c.json(
          { success: false, message: 'Referral target override must be between 0 and 100, or blank for global default.' },
          400
        );
      }
      parsedOverride = Math.round(parsedOverride);
    }

    const sb = getSupabaseAdmin();
    const { data: updated } = await sb
      .from('users')
      .update({ referral_target_override: parsedOverride })
      .eq('id', userId)
      .eq('role', 'user')
      .select('*')
      .maybeSingle();

    if (!updated) return c.json({ success: false, message: 'User record not found.' }, 404);
    const eligibility = await computeWithdrawalEligibility(updated);

    await logAdminAction({
      admin: auth.admin,
      action: 'USER_ELIGIBILITY_UPDATED',
      targetType: 'User',
      targetId: userId,
      summary: `Updated withdrawal referral target override for ${updated.mobile_number} to ${
        parsedOverride === null ? 'global default' : parsedOverride
      }`,
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message:
        parsedOverride === null
          ? 'Reset to global referral target.'
          : `Set custom referral target (${parsedOverride}) for ${updated.full_name}.`,
      user: serializeUser(updated),
      eligibility,
    });
  });

  app.patch('/admin/users/:id/special-account', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const userId = parseNumericId(c.req.param('id'));
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.isSpecialAccount !== 'boolean') {
      return c.json({ success: false, message: 'isSpecialAccount boolean flag is required.' }, 400);
    }
    if (!userId) return c.json({ success: false, message: 'User record not found.' }, 404);

    const sb = getSupabaseAdmin();
    const updates: Record<string, any> = {
      is_special_account: body.isSpecialAccount,
      special_account_enabled_at: body.isSpecialAccount ? new Date().toISOString() : null,
    };
    if (body.note !== undefined) {
      updates.special_account_note = String(body.note || '').trim().slice(0, 200);
    }

    const { data: updated } = await sb
      .from('users')
      .update(updates)
      .eq('id', userId)
      .eq('role', 'user')
      .select('*')
      .maybeSingle();

    if (!updated) return c.json({ success: false, message: 'User record not found.' }, 404);
    const eligibility = await computeWithdrawalEligibility(updated);

    await logAdminAction({
      admin: auth.admin,
      action: 'USER_SPECIAL_ACCOUNT_UPDATED',
      targetType: 'User',
      targetId: userId,
      summary: `${body.isSpecialAccount ? 'Enabled' : 'Disabled'} Special Account access for ${updated.mobile_number}`,
      details: { isSpecialAccount: body.isSpecialAccount, note: updated.special_account_note },
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: body.isSpecialAccount
        ? `${updated.full_name} enabled as a Special Account (referral-only withdrawals once balance reaches ₹${eligibility.minWithdrawal}).`
        : `Reverted ${updated.full_name} back to a normal user account.`,
      user: serializeUser(updated),
      eligibility,
    });
  });

  // ---------------- PROPERTIES ----------------
  app.get('/admin/properties', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const search = String(c.req.query('search') || '').trim();
    const category = c.req.query('category') || 'All';
    const showArchived = c.req.query('showArchived') === 'true';

    const sb = getSupabaseAdmin();
    let query = sb.from('properties').select('*').order('created_at', { ascending: false });
    if (!showArchived) query = query.eq('is_archived', false);
    if (category && category !== 'All') query = query.eq('category', category);
    if (search) {
      const safe = search.replace(/[,%()]/g, '');
      query = query.or(`name.ilike.%${safe}%,location.ilike.%${safe}%`);
    }

    const { data: rows } = await query;
    return c.json({ success: true, properties: (rows || []).map(serializeProperty) });
  });

  app.post('/admin/properties/upload', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const form = await c.req.parseBody();
    const file = form['file'] || form['image'];
    if (!(file instanceof File)) {
      return c.json({ success: false, message: 'No file uploaded.' }, 400);
    }
    const uploaded = await uploadPublicAsset({
      bucket: 'property-assets',
      file,
      prefix: 'prop',
      allowPdf: true,
    });
    return c.json({ success: true, ...uploaded }, 201);
  });

  app.post('/admin/properties', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    if (!body.name || !body.location || !body.price) {
      return c.json({ success: false, message: 'Property name, location, and price are required.' }, 400);
    }
    const sb = getSupabaseAdmin();
    const { data: property, error } = await sb
      .from('properties')
      .insert({
        name: String(body.name).trim(),
        location: String(body.location).trim(),
        description: String(body.description || '').trim(),
        category: body.category || 'Residential',
        price: Number(body.price),
        image_url: body.imageUrl || '/images/properties/smart-villa.jpg',
        total_units: Number(body.totalUnits) || 500,
        availability_status: body.availabilityStatus || 'available',
        documents: Array.isArray(body.documents) ? body.documents : [],
      })
      .select('*')
      .single();

    if (error || !property) {
      return c.json({ success: false, message: error?.message || 'Unable to create property.' }, 400);
    }

    await logAdminAction({
      admin: auth.admin,
      action: 'PROPERTY_CREATED',
      targetType: 'Property',
      targetId: property.id,
      summary: `Added property listing "${property.name}" (${property.location})`,
      req: c.req.raw,
    });

    return c.json({ success: true, message: 'Property created.', property: serializeProperty(property) }, 201);
  });

  app.put('/admin/properties/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Property not found.' }, 404);
    const body = await c.req.json().catch(() => ({}));

    const updates: Record<string, any> = {};
    const fieldMap: Record<string, string> = {
      name: 'name',
      location: 'location',
      description: 'description',
      category: 'category',
      price: 'price',
      imageUrl: 'image_url',
      totalUnits: 'total_units',
      availabilityStatus: 'availability_status',
      documents: 'documents',
      isArchived: 'is_archived',
    };
    for (const [k, col] of Object.entries(fieldMap)) {
      if (body[k] !== undefined) updates[col] = body[k];
    }

    const sb = getSupabaseAdmin();
    const { data: property } = await sb.from('properties').update(updates).eq('id', id).select('*').maybeSingle();
    if (!property) return c.json({ success: false, message: 'Property not found.' }, 404);

    await logAdminAction({
      admin: auth.admin,
      action: 'PROPERTY_UPDATED',
      targetType: 'Property',
      targetId: id,
      summary: `Updated property listing "${property.name}"`,
      req: c.req.raw,
    });

    return c.json({ success: true, message: 'Property updated.', property: serializeProperty(property) });
  });

  app.patch('/admin/properties/:id/archive', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Property not found.' }, 404);
    const sb = getSupabaseAdmin();
    const { data: existing } = await sb.from('properties').select('*').eq('id', id).maybeSingle();
    if (!existing) return c.json({ success: false, message: 'Property not found.' }, 404);

    const nextArchived = !existing.is_archived;
    const { data: property } = await sb
      .from('properties')
      .update({ is_archived: nextArchived })
      .eq('id', id)
      .select('*')
      .single();

    await logAdminAction({
      admin: auth.admin,
      action: nextArchived ? 'PROPERTY_ARCHIVED' : 'PROPERTY_RESTORED',
      targetType: 'Property',
      targetId: id,
      summary: `${nextArchived ? 'Archived' : 'Restored'} property "${property.name}"`,
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: nextArchived ? 'Property archived.' : 'Property restored.',
      property: serializeProperty(property),
    });
  });

  // ---------------- PLANS & INVESTMENTS ----------------
  app.get('/admin/plans', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const { data: rows } = await sb
      .from('property_plans')
      .select('*')
      .eq('is_archived', false)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });
    return c.json({ success: true, plans: (rows || []).map(serializePlan) });
  });

  app.post('/admin/plans', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    if (!body.name || !body.location || !body.investmentAmount || !body.durationDays) {
      return c.json(
        { success: false, message: 'Name, location, investment amount, and duration are required.' },
        400
      );
    }
    const code = `${String(body.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')}-${Date.now().toString().slice(-4)}`;
    const invAmt = Number(body.investmentAmount);
    const dur = Number(body.durationDays);
    const daily = Number(body.expectedDailyReturn) || 0;
    const total = Number(body.expectedTotalReturn) || daily * dur;

    const sb = getSupabaseAdmin();
    const { data: plan, error } = await sb
      .from('property_plans')
      .insert({
        code,
        property_id: parseNumericId(body.propertyId),
        name: String(body.name).trim(),
        subtitle: body.subtitle || 'Configured Property Investment Plan',
        category: body.category || 'Residential',
        badge_text: body.badgeText || (body.isFeatured ? 'FEATURED' : String(body.category || 'PROPERTY').toUpperCase()),
        location: String(body.location).trim(),
        image_url: body.imageUrl || '/images/properties/smart-villa.jpg',
        investment_amount: invAmt,
        min_investment: Number(body.minInvestment) || invAmt,
        max_investment: Number(body.maxInvestment) || invAmt * 10,
        duration_days: dur,
        expected_daily_return: daily,
        expected_total_return: total,
        payout_frequency: body.payoutFrequency || 'Credited on cycle completion',
        risk_rating: body.riskRating || 'Moderate',
        total_units_available: Number(body.totalUnitsAvailable) || 500,
        is_featured: Boolean(body.isFeatured),
        is_active: true,
        property_overview: body.propertyOverview || '',
        legal_disclosure:
          body.legalDisclosure ||
          'Projected rental yield figures are estimates based on current tenancy agreements and configured plan parameters.',
        highlights: Array.isArray(body.highlights) ? body.highlights : [],
        sort_order: Number(body.sortOrder) || 10,
      })
      .select('*')
      .single();

    if (error || !plan) {
      return c.json({ success: false, message: error?.message || 'Unable to create plan.' }, 400);
    }

    await logAdminAction({
      admin: auth.admin,
      action: 'PLAN_CREATED',
      targetType: 'PropertyPlan',
      targetId: plan.id,
      summary: `Created investment plan "${plan.name}" (₹${plan.investment_amount} · ${plan.duration_days} days)`,
      req: c.req.raw,
    });

    return c.json({ success: true, message: 'Investment plan created.', plan: serializePlan(plan) }, 201);
  });

  app.put('/admin/plans/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Investment plan not found.' }, 404);
    const body = await c.req.json().catch(() => ({}));

    const fieldMap: Record<string, string> = {
      name: 'name',
      subtitle: 'subtitle',
      category: 'category',
      badgeText: 'badge_text',
      location: 'location',
      imageUrl: 'image_url',
      investmentAmount: 'investment_amount',
      minInvestment: 'min_investment',
      maxInvestment: 'max_investment',
      durationDays: 'duration_days',
      expectedDailyReturn: 'expected_daily_return',
      expectedTotalReturn: 'expected_total_return',
      payoutFrequency: 'payout_frequency',
      riskRating: 'risk_rating',
      totalUnitsAvailable: 'total_units_available',
      isFeatured: 'is_featured',
      isActive: 'is_active',
      propertyOverview: 'property_overview',
      legalDisclosure: 'legal_disclosure',
      highlights: 'highlights',
      documents: 'documents',
      sortOrder: 'sort_order',
    };
    const updates: Record<string, any> = {};
    for (const [k, col] of Object.entries(fieldMap)) {
      if (body[k] !== undefined) updates[col] = body[k];
    }

    const sb = getSupabaseAdmin();
    const { data: plan } = await sb.from('property_plans').update(updates).eq('id', id).select('*').maybeSingle();
    if (!plan) return c.json({ success: false, message: 'Investment plan not found.' }, 404);

    await logAdminAction({
      admin: auth.admin,
      action: 'PLAN_UPDATED',
      targetType: 'PropertyPlan',
      targetId: id,
      summary: `Updated investment plan "${plan.name}"`,
      req: c.req.raw,
    });

    return c.json({ success: true, message: 'Investment plan updated.', plan: serializePlan(plan) });
  });

  app.patch('/admin/plans/:id/toggle', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Investment plan not found.' }, 404);
    const sb = getSupabaseAdmin();
    const { data: existing } = await sb.from('property_plans').select('*').eq('id', id).maybeSingle();
    if (!existing) return c.json({ success: false, message: 'Investment plan not found.' }, 404);

    const nextActive = !existing.is_active;
    const { data: plan } = await sb
      .from('property_plans')
      .update({ is_active: nextActive })
      .eq('id', id)
      .select('*')
      .single();

    await logAdminAction({
      admin: auth.admin,
      action: nextActive ? 'PLAN_ACTIVATED' : 'PLAN_DEACTIVATED',
      targetType: 'PropertyPlan',
      targetId: id,
      summary: `${nextActive ? 'Activated' : 'Deactivated'} plan "${plan.name}"`,
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `Plan ${nextActive ? 'activated' : 'deactivated'}.`,
      plan: serializePlan(plan),
    });
  });

  app.get('/admin/investments', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const status = c.req.query('status') || 'all';
    const sb = getSupabaseAdmin();
    let query = sb.from('investments').select('*').order('created_at', { ascending: false }).limit(100);
    if (['active', 'matured', 'cancelled'].includes(status)) {
      query = query.eq('status', status);
    }
    const { data: rows } = await query;
    const uMap = await fetchUsersMap((rows || []).map((r) => r.user_id));
    return c.json({
      success: true,
      investments: (rows || []).map((inv) =>
        serializeInvestment({ ...inv, user: uMap.get(Number(inv.user_id)) })
      ),
    });
  });

  // ---------------- LEGACY RECHARGE ARCHIVE (READ-ONLY) ----------------
  app.get('/admin/recharges', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const status = c.req.query('status') || 'all';
    const search = String(c.req.query('search') || '').trim().toLowerCase();
    const sb = getSupabaseAdmin();

    let query = sb.from('recharge_orders').select('*').order('created_at', { ascending: false }).limit(150);
    if (['created', 'paid', 'failed'].includes(status)) {
      query = query.eq('status', status);
    }
    const { data: rows } = await query;
    const uMap = await fetchUsersMap((rows || []).map((r) => r.user_id));
    let recharges = (rows || []).map((r) =>
      serializeRechargeOrder({ ...r, user: uMap.get(Number(r.user_id)) }, true)
    );
    if (search) {
      recharges = recharges.filter(
        (o) =>
          o.razorpayOrderId?.toLowerCase().includes(search) ||
          o.razorpayPaymentId?.toLowerCase().includes(search) ||
          o.receipt?.toLowerCase().includes(search) ||
          (typeof o.userId === 'object' &&
            (o.userId.fullName?.toLowerCase().includes(search) ||
              o.userId.mobileNumber?.includes(search)))
      );
    }
    return c.json({ success: true, recharges });
  });

  // ---------------- THREE-BANK UPI CONFIGURATION & SWITCHING ----------------
  async function loadUpiBanksPayload() {
    const sb = getSupabaseAdmin();
    const [banksRes, settingsRes, paymentsRes] = await Promise.all([
      sb.from('upi_bank_accounts').select('*').order('slot_number', { ascending: true }),
      sb.from('payment_settings').select('*').eq('key', 'default').maybeSingle(),
      sb.from('manual_payments').select('bank_account_id, slot_number, amount, status'),
    ]);

    const statsMap = new Map<
      number,
      { totalSubmissions: number; verifiedCount: number; pendingCount: number; totalReceived: number; pendingAmount: number }
    >();
    for (const p of paymentsRes.data || []) {
      const slot = Number(p.slot_number || 0);
      const cur = statsMap.get(slot) || {
        totalSubmissions: 0,
        verifiedCount: 0,
        pendingCount: 0,
        totalReceived: 0,
        pendingAmount: 0,
      };
      const amt = Number(p.amount || 0);
      cur.totalSubmissions += 1;
      if (p.status === 'verified') {
        cur.verifiedCount += 1;
        cur.totalReceived += amt;
      } else if (p.status === 'pending') {
        cur.pendingCount += 1;
        cur.pendingAmount += amt;
      }
      statsMap.set(slot, cur);
    }

    const activeBankId = settingsRes.data?.active_bank_id ? String(settingsRes.data.active_bank_id) : null;
    const banks = (banksRes.data || []).map((b) =>
      serializeUpiBank(b, { activeBankId, stats: statsMap.get(Number(b.slot_number)) || null })
    );
    const activeBank = banks.find((b) => b.isActive) || null;
    return {
      banks,
      activeBank,
      paymentSettings: {
        activeBankId,
        updatedBy: settingsRes.data?.updated_by ? String(settingsRes.data.updated_by) : null,
        updatedAt: settingsRes.data?.updated_at || null,
      },
    };
  }

  app.get('/admin/upi-banks', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const payload = await loadUpiBanksPayload();
    return c.json({ success: true, ...payload });
  });

  app.put('/admin/upi-banks/:slot', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const slot = Number(c.req.param('slot'));
    if (![1, 2, 3].includes(slot)) {
      return c.json({ success: false, message: 'Bank slot must be 1, 2, or 3.' }, 400);
    }

    const body = await c.req.json().catch(() => ({}));
    const displayName = String(body.displayName ?? `Bank ${slot}`).trim();
    const bankName = String(body.bankName ?? '').trim();
    const accountHolder = String(body.accountHolder ?? '').trim();
    const upiId = String(body.upiId ?? '').trim();
    const isEnabled = body.isEnabled === undefined ? undefined : Boolean(body.isEnabled);

    if (displayName.length < 2) {
      return c.json({ success: false, message: 'Account display name is required.' }, 400);
    }
    if (upiId && !isValidUpiId(upiId)) {
      return c.json({ success: false, message: 'Enter a valid UPI ID (e.g. merchant@okaxis).' }, 400);
    }
    if (isEnabled && (!bankName || !accountHolder || !upiId)) {
      return c.json(
        {
          success: false,
          message: 'Bank Name, Account Holder Name, and UPI ID are required before enabling a bank account.',
        },
        400
      );
    }

    const sb = getSupabaseAdmin();
    const { data: existing } = await sb
      .from('upi_bank_accounts')
      .select('*')
      .eq('slot_number', slot)
      .maybeSingle();
    if (!existing) {
      return c.json({ success: false, message: 'Bank slot not found.' }, 404);
    }

    const updates: Record<string, any> = {
      display_name: displayName.slice(0, 60),
      bank_name: bankName.slice(0, 80),
      account_holder: accountHolder.slice(0, 80),
      upi_id: upiId.slice(0, 80),
    };
    if (isEnabled !== undefined) {
      updates.is_enabled = isEnabled;
    }

    const { data: updated, error } = await sb
      .from('upi_bank_accounts')
      .update(updates)
      .eq('slot_number', slot)
      .select('*')
      .single();

    if (error || !updated) {
      return c.json({ success: false, message: error?.message || 'Unable to save bank configuration.' }, 400);
    }

    let clearedActive = false;
    if (updated.is_enabled === false || !updated.upi_id || !updated.bank_name) {
      const { data: settingsRow } = await sb
        .from('payment_settings')
        .select('id, active_bank_id')
        .eq('key', 'default')
        .maybeSingle();
      if (settingsRow && String(settingsRow.active_bank_id) === String(updated.id)) {
        await sb
          .from('payment_settings')
          .update({ active_bank_id: null, updated_by: Number(auth.admin.id) })
          .eq('id', settingsRow.id);
        clearedActive = true;
      }
    }

    await logAdminAction({
      admin: auth.admin,
      action: 'UPI_BANK_CONFIG_UPDATED',
      targetType: 'UpiBankAccount',
      targetId: updated.id,
      summary: `Updated ${updated.display_name} (${updated.bank_name || 'Unset'} · ${updated.upi_id || 'No UPI'})`,
      details: { slot, isEnabled: updated.is_enabled, clearedActive },
      req: c.req.raw,
    });

    const payload = await loadUpiBanksPayload();
    return c.json({
      success: true,
      message: clearedActive
        ? `${updated.display_name} updated and unset as active bank because it is disabled.`
        : `${updated.display_name} configuration saved.`,
      ...payload,
    });
  });

  app.post('/admin/upi-banks/:slot/qr', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const slot = Number(c.req.param('slot'));
    if (![1, 2, 3].includes(slot)) {
      return c.json({ success: false, message: 'Bank slot must be 1, 2, or 3.' }, 400);
    }

    const form = await c.req.parseBody();
    const file = form['file'] || form['qr'] || form['image'];
    if (!(file instanceof File)) {
      return c.json({ success: false, message: 'No QR code image uploaded.' }, 400);
    }

    const sb = getSupabaseAdmin();
    const { data: existing } = await sb
      .from('upi_bank_accounts')
      .select('*')
      .eq('slot_number', slot)
      .maybeSingle();
    if (!existing) {
      return c.json({ success: false, message: 'Bank slot not found.' }, 404);
    }

    let uploaded;
    try {
      uploaded = await uploadPaymentQrCode({ file, slotNumber: slot });
    } catch (err: any) {
      return c.json({ success: false, message: err?.message || 'QR upload failed.' }, 400);
    }

    if (existing.qr_image_path && existing.qr_image_path !== uploaded.path) {
      await deletePaymentQrCode(existing.qr_image_path);
    }

    const { data: updated, error } = await sb
      .from('upi_bank_accounts')
      .update({ qr_image_path: uploaded.path })
      .eq('slot_number', slot)
      .select('*')
      .single();

    if (error || !updated) {
      return c.json({ success: false, message: 'Failed to save QR image path.' }, 500);
    }

    await logAdminAction({
      admin: auth.admin,
      action: 'UPI_BANK_QR_UPLOADED',
      targetType: 'UpiBankAccount',
      targetId: updated.id,
      summary: `Uploaded/replaced UPI QR code for ${updated.display_name}`,
      req: c.req.raw,
    });

    const payload = await loadUpiBanksPayload();
    return c.json({
      success: true,
      message: `QR code updated for ${updated.display_name}.`,
      ...payload,
    });
  });

  app.post('/admin/upi-banks/:slot/activate', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const slot = Number(c.req.param('slot'));
    if (![1, 2, 3].includes(slot)) {
      return c.json({ success: false, message: 'Bank slot must be 1, 2, or 3.' }, 400);
    }

    const sb = getSupabaseAdmin();
    const { data: res, error } = await sb.rpc('rpc_switch_active_upi_bank', {
      p_slot_number: slot,
      p_admin_id: Number(auth.admin.id),
    });

    if (error) {
      return c.json({ success: false, message: error.message || 'Unable to switch active bank.' }, 500);
    }
    if (!res?.ok) {
      return c.json(
        { success: false, message: res?.message || 'Unable to activate bank.' },
        Number(res?.status || 400) as any
      );
    }

    await logAdminAction({
      admin: auth.admin,
      action: 'ACTIVE_UPI_BANK_SWITCHED',
      targetType: 'PaymentSettings',
      targetId: res.bank?.id,
      summary: `Switched Active Payment Account to ${res.bank?.display_name} (${res.bank?.bank_name} · ${res.bank?.upi_id})`,
      details: { slotNumber: slot, bankId: res.bank?.id, upiId: res.bank?.upi_id },
      req: c.req.raw,
    });

    const payload = await loadUpiBanksPayload();
    return c.json({
      success: true,
      message: `Active Payment Account switched to ${res.bank?.display_name} (${res.bank?.bank_name}). All new user payments will now route here.`,
      ...payload,
    });
  });

  // ---------------- MANUAL UPI PAYMENT VERIFICATION ----------------
  app.get('/admin/manual-payments', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;

    const status = String(c.req.query('status') || 'all');
    const bankFilter = String(c.req.query('bankId') || 'all');
    const datePreset = String(c.req.query('datePreset') || 'all');
    const customFrom = String(c.req.query('from') || '');
    const customTo = String(c.req.query('to') || '');
    const search = String(c.req.query('search') || '').trim().toLowerCase();

    const sb = getSupabaseAdmin();
    const { fromIso, toIso } = computeAnalyticsDateRange({
      preset: datePreset,
      from: customFrom,
      to: customTo,
    });

    let query = sb
      .from('manual_payments')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (['pending', 'verified', 'rejected'].includes(status)) {
      query = query.eq('status', status);
    }
    if (bankFilter !== 'all') {
      if (['slot1', 'slot2', 'slot3'].includes(bankFilter)) {
        query = query.eq('slot_number', Number(bankFilter.replace('slot', '')));
      } else {
        const numericBankId = parseNumericId(bankFilter);
        if (numericBankId) query = query.eq('bank_account_id', numericBankId);
      }
    }
    if (fromIso) query = query.gte('created_at', fromIso);
    if (toIso) query = query.lte('created_at', toIso);

    const [{ data: rows }, banksPayload, countsRes] = await Promise.all([
      query,
      loadUpiBanksPayload(),
      sb.from('manual_payments').select('status, amount'),
    ]);

    const userIds = (rows || []).flatMap((r) => [r.user_id, r.verified_by]).filter(Boolean);
    const uMap = await fetchUsersMap(userIds);
    const signedUrls = await Promise.all(
      (rows || []).map((r) =>
        r.screenshot_path ? createSignedScreenshotUrl(r.screenshot_path, 3600) : Promise.resolve('')
      )
    );

    let payments = (rows || []).map((r, idx) =>
      serializeManualPayment(
        {
          ...r,
          user: uMap.get(Number(r.user_id)),
          verified_by_admin: r.verified_by ? uMap.get(Number(r.verified_by)) : null,
        },
        {
          includeUser: true,
          screenshotUrl: signedUrls[idx] || '',
        }
      )
    );

    if (search) {
      payments = payments.filter((p) => {
        const u = typeof p.userId === 'object' ? p.userId : null;
        return (
          p.transactionId?.toLowerCase().includes(search) ||
          p.utrNumber?.toLowerCase().includes(search) ||
          p.receivingUpiId?.toLowerCase().includes(search) ||
          p.bankName?.toLowerCase().includes(search) ||
          p.planName?.toLowerCase().includes(search) ||
          String(p.userNumericId).includes(search) ||
          u?.fullName?.toLowerCase().includes(search) ||
          u?.mobileNumber?.includes(search)
        );
      });
    }

    const summary = { all: 0, pending: 0, verified: 0, rejected: 0, pendingAmount: 0, verifiedAmount: 0 };
    for (const cRow of countsRes.data || []) {
      const amt = Number(cRow.amount || 0);
      summary.all += 1;
      if (cRow.status === 'pending') {
        summary.pending += 1;
        summary.pendingAmount += amt;
      } else if (cRow.status === 'verified') {
        summary.verified += 1;
        summary.verifiedAmount += amt;
      } else if (cRow.status === 'rejected') {
        summary.rejected += 1;
      }
    }

    return c.json({
      success: true,
      payments,
      summary,
      banks: banksPayload.banks,
    });
  });

  app.get('/admin/manual-payments/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Payment record not found.' }, 404);

    const sb = getSupabaseAdmin();
    const { data: row } = await sb.from('manual_payments').select('*').eq('id', id).maybeSingle();
    if (!row) return c.json({ success: false, message: 'Payment record not found.' }, 404);

    const [logsRes, screenshotUrl, uMap] = await Promise.all([
      sb.from('payment_audit_logs').select('*').eq('payment_id', id).order('created_at', { ascending: false }),
      row.screenshot_path ? createSignedScreenshotUrl(row.screenshot_path, 3600) : Promise.resolve(''),
      fetchUsersMap([row.user_id, row.verified_by]),
    ]);

    return c.json({
      success: true,
      payment: serializeManualPayment(
        {
          ...row,
          user: uMap.get(Number(row.user_id)),
          verified_by_admin: row.verified_by ? uMap.get(Number(row.verified_by)) : null,
        },
        {
          includeUser: true,
          screenshotUrl,
          auditLogs: (logsRes.data || []).map(serializePaymentAuditLog),
        }
      ),
    });
  });

  app.post('/admin/manual-payments/:id/approve', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Payment record not found.' }, 404);

    const body = await c.req.json().catch(() => ({}));
    if (
      !body.confirmedBankCredit ||
      !body.confirmedUtr ||
      !body.confirmedAmount ||
      !body.confirmedAccount
    ) {
      return c.json(
        {
          success: false,
          message:
            'Independent bank statement verification checklist (Bank Credit, UTR, Amount, Receiving Account) must be confirmed before approval.',
        },
        400
      );
    }

    const sb = getSupabaseAdmin();
    const { data: mpRow } = await sb.from('manual_payments').select('user_id, plan_id').eq('id', id).maybeSingle();
    let priorInvestmentsCount = 0;
    if (mpRow?.plan_id) {
      const { count } = await sb
        .from('investments')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', mpRow.user_id);
      priorInvestmentsCount = Number(count || 0);
    }

    const rules = await getPlatformRules();
    const { data: res, error } = await sb.rpc('rpc_approve_manual_payment', {
      p_payment_id: id,
      p_admin_id: Number(auth.admin.id),
      p_note: String(body.note || '').trim(),
      p_flat_commission: Number(rules.commissionSettings.flatCommissionAmount ?? 15),
      p_min_deposit: Number(rules.minDepositAmount ?? 250),
      p_require_admin_approval: Boolean(rules.commissionSettings.requireAdminApproval),
      p_commission_mode: String(rules.commissionSettings.mode || 'flat_deposit'),
    });

    if (error) {
      return c.json({ success: false, message: error.message || 'Verification failed.' }, 500);
    }
    if (!res?.ok) {
      return c.json(
        { success: false, message: res?.message || 'Unable to verify payment.' },
        Number(res?.status || 400) as any
      );
    }

    if (res.planActivated && priorInvestmentsCount === 0 && res.investment?.id) {
      const expiryDays = rules.scratchCardSettings.expiryDays || BUSINESS_RULES.SCRATCH_CARD.EXPIRY_DAYS;
      const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString();
      await sb.from('scratch_cards').insert({
        user_id: Number(res.payment.user_id),
        title: 'First Property Investment Milestone',
        subtitle: 'Congratulations on activating your first property allocation!',
        source_type: 'investment_milestone',
        reward_amount: rules.scratchCardSettings.milestoneBonus ?? BUSINESS_RULES.SCRATCH_CARD.MILESTONE_BONUS,
        expires_at: expiresAt,
        issue_date_key: String(res.investment.id),
      });
    }

    const payment = serializeManualPayment(res.payment);
    await logAdminAction({
      admin: auth.admin,
      action: 'MANUAL_PAYMENT_APPROVED',
      targetType: 'ManualPayment',
      targetId: id,
      summary: `Independently verified & approved ${payment.transactionId} (₹${payment.amount}, UTR ${payment.utrNumber}) on ${payment.bankName}${res.planActivated ? ` + Activated plan ${payment.planName}` : ''}`,
      details: {
        amount: payment.amount,
        utrNumber: payment.utrNumber,
        bankName: payment.bankName,
        receivingUpiId: payment.receivingUpiId,
        planActivated: Boolean(res.planActivated),
      },
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: res.planActivated
        ? `Payment ${payment.transactionId} verified & plan "${payment.planName}" activated!`
        : `Payment ${payment.transactionId} verified & ₹${payment.amount.toLocaleString('en-IN')} credited to wallet.`,
      payment,
      planActivated: Boolean(res.planActivated),
    });
  });

  app.post('/admin/manual-payments/:id/reject', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Payment record not found.' }, 404);

    const body = await c.req.json().catch(() => ({}));
    const reason = String(body.reason || '').trim();
    if (reason.length < 3) {
      return c.json({ success: false, message: 'Please provide a clear rejection reason.' }, 400);
    }

    const sb = getSupabaseAdmin();
    const { data: res, error } = await sb.rpc('rpc_reject_manual_payment', {
      p_payment_id: id,
      p_admin_id: Number(auth.admin.id),
      p_reason: reason,
    });

    if (error) {
      return c.json({ success: false, message: error.message || 'Rejection failed.' }, 500);
    }
    if (!res?.ok) {
      return c.json(
        { success: false, message: res?.message || 'Unable to reject payment.' },
        Number(res?.status || 400) as any
      );
    }

    const payment = serializeManualPayment(res.payment);
    await logAdminAction({
      admin: auth.admin,
      action: 'MANUAL_PAYMENT_REJECTED',
      targetType: 'ManualPayment',
      targetId: id,
      summary: `Rejected ${payment.transactionId} (₹${payment.amount}, UTR ${payment.utrNumber}): ${reason}`,
      details: { amount: payment.amount, utrNumber: payment.utrNumber, reason },
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `Payment ${payment.transactionId} rejected. No wallet credit was issued.`,
      payment,
    });
  });

  app.post('/admin/manual-payments/:id/keep-pending', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Payment record not found.' }, 404);

    const body = await c.req.json().catch(() => ({}));
    const note = String(body.note || 'Kept pending for secondary bank statement reconciliation.').trim();
    const sb = getSupabaseAdmin();
    const { data: row } = await sb
      .from('manual_payments')
      .select('*')
      .eq('id', id)
      .eq('status', 'pending')
      .maybeSingle();

    if (!row) {
      return c.json({ success: false, message: 'Pending payment record not found.' }, 404);
    }

    const { data: updated } = await sb
      .from('manual_payments')
      .update({ admin_note: note })
      .eq('id', id)
      .select('*')
      .single();

    await sb.from('payment_audit_logs').insert({
      payment_id: id,
      admin_id: Number(auth.admin.id),
      actor_role: 'admin',
      action: 'KEPT_PENDING',
      previous_status: 'pending',
      new_status: 'pending',
      note,
    });

    await logAdminAction({
      admin: auth.admin,
      action: 'MANUAL_PAYMENT_KEPT_PENDING',
      targetType: 'ManualPayment',
      targetId: id,
      summary: `Kept ${row.transaction_id} pending with note: ${note}`,
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `Payment ${row.transaction_id} kept pending.`,
      payment: serializeManualPayment(updated),
    });
  });

  // ---------------- BANK-WISE COLLECTION ANALYTICS DASHBOARD ----------------
  app.get('/admin/bank-collections', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;

    const bankParam = String(c.req.query('bankId') || 'all');
    const preset = String(c.req.query('preset') || 'all');
    const customFrom = String(c.req.query('from') || '');
    const customTo = String(c.req.query('to') || '');

    let filterBankId: number | null = null;
    const sb = getSupabaseAdmin();
    if (bankParam !== 'all') {
      if (['slot1', 'slot2', 'slot3'].includes(bankParam)) {
        const slotNum = Number(bankParam.replace('slot', ''));
        const { data: slotRow } = await sb
          .from('upi_bank_accounts')
          .select('id')
          .eq('slot_number', slotNum)
          .maybeSingle();
        if (slotRow?.id) filterBankId = Number(slotRow.id);
      } else {
        filterBankId = parseNumericId(bankParam);
      }
    }

    const { fromIso, toIso } = computeAnalyticsDateRange({ preset, from: customFrom, to: customTo });
    const { data: agg, error } = await sb.rpc('rpc_admin_bank_collection_analytics', {
      p_bank_id: filterBankId,
      p_from: fromIso,
      p_to: toIso,
      p_tz: 'Asia/Kolkata',
    });

    if (error) {
      return c.json({ success: false, message: error.message || 'Unable to compute bank analytics.' }, 500);
    }

    const bankCards = Array.isArray(agg?.bankCards) ? agg.bankCards : [];
    const overall = agg?.overall || {};
    const tableRows = filterBankId ? bankCards.filter((b: any) => Number(b.bankId) === filterBankId) : bankCards;

    const bankComparison = bankCards.map((b: any) => ({
      bankLabel: b.bankName ? `${b.displayName} (${b.bankName})` : b.displayName,
      displayName: b.displayName,
      bankName: b.bankName || 'Unconfigured',
      slotNumber: b.slotNumber,
      verified: Number(b.totalReceived || 0),
      pending: Number(b.pendingAmount || 0),
      rejected: Number(b.rejectedAmount || 0),
      submissions: Number(b.totalSubmissions || 0),
    }));

    const statusBreakdown = [
      {
        status: 'Verified',
        count: Number(overall.totalVerifiedCount || 0),
        amount: Number(overall.totalCollection || 0),
      },
      {
        status: 'Pending',
        count: Number(overall.totalPendingCount || 0),
        amount: Number(overall.totalPendingAmount || 0),
      },
      {
        status: 'Rejected',
        count: Number(overall.totalRejectedCount || 0),
        amount: Number(overall.totalRejectedAmount || 0),
      },
    ];

    return c.json({
      success: true,
      filters: {
        bankId: filterBankId ? String(filterBankId) : 'all',
        preset,
        from: customFrom,
        to: customTo,
      },
      activeBankId: agg?.activeBankId || null,
      bankCards,
      tableRows,
      overall,
      charts: {
        bankComparison,
        dailyCollection: Array.isArray(agg?.dailyCollection) ? agg.dailyCollection : [],
        monthlyTrend: Array.isArray(agg?.monthlyTrend) ? agg.monthlyTrend : [],
        statusBreakdown,
      },
    });
  });

  app.get('/admin/bank-collections/export', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;

    const bankParam = String(c.req.query('bankId') || 'all');
    const preset = String(c.req.query('preset') || 'all');
    const customFrom = String(c.req.query('from') || '');
    const customTo = String(c.req.query('to') || '');

    let filterBankId: number | null = null;
    const sb = getSupabaseAdmin();
    if (bankParam !== 'all') {
      if (['slot1', 'slot2', 'slot3'].includes(bankParam)) {
        const slotNum = Number(bankParam.replace('slot', ''));
        const { data: slotRow } = await sb
          .from('upi_bank_accounts')
          .select('id')
          .eq('slot_number', slotNum)
          .maybeSingle();
        if (slotRow?.id) filterBankId = Number(slotRow.id);
      } else {
        filterBankId = parseNumericId(bankParam);
      }
    }

    const { fromIso, toIso } = computeAnalyticsDateRange({ preset, from: customFrom, to: customTo });
    let query = sb
      .from('manual_payments')
      .select('id, bank_name, bank_display_name, transaction_id, user_id, amount, utr_number, created_at, verified_at, status')
      .order('created_at', { ascending: false })
      .limit(2000);
    if (filterBankId) query = query.eq('bank_account_id', filterBankId);

    const { data: list } = await query;
    const fromMs = fromIso ? new Date(fromIso).getTime() : null;
    const toMs = toIso ? new Date(toIso).getTime() : null;

    const filteredRows = (list || []).filter((r) => {
      const effectiveIso = r.status === 'verified' ? r.verified_at || r.created_at : r.created_at;
      const effMs = new Date(effectiveIso).getTime();
      if (fromMs !== null && effMs < fromMs) return false;
      if (toMs !== null && effMs > toMs) return false;
      return true;
    });

    const headers = [
      'Bank Name',
      'Transaction ID',
      'User ID',
      'Payment Amount',
      'UTR',
      'Submission Date',
      'Verification Date',
      'Payment Status',
    ];
    const rows = filteredRows.map((r) => [
      r.bank_name ? `${r.bank_display_name || ''} (${r.bank_name})`.trim() : r.bank_display_name || '',
      r.transaction_id,
      r.user_id,
      r.amount,
      r.utr_number,
      r.created_at,
      r.verified_at || '',
      r.status,
    ]);

    const csv = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');

    await logAdminAction({
      admin: auth.admin,
      action: 'CSV_REPORT_EXPORTED',
      targetType: 'BankCollectionReport',
      summary: `Exported bank collection CSV (${rows.length} rows)`,
      details: { bankId: filterBankId || 'all', preset },
      req: c.req.raw,
    });

    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="propvault_bank_collections_report.csv"',
        'Access-Control-Allow-Origin': '*',
      },
    });
  });

  // ---------------- BANKS ----------------
  app.get('/admin/banks', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const search = String(c.req.query('search') || '').trim().toLowerCase();
    const sb = getSupabaseAdmin();
    const { data: rows } = await sb
      .from('bank_accounts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    const uMap = await fetchUsersMap((rows || []).map((r) => r.user_id));
    let bankAccounts = (rows || []).map((r) =>
      serializeBankAccount({ ...r, user: uMap.get(Number(r.user_id)) }, true)
    );
    if (search) {
      bankAccounts = bankAccounts.filter(
        (a) =>
          a.accountCode?.toLowerCase().includes(search) ||
          a.bankName?.toLowerCase().includes(search) ||
          a.ifscCode?.toLowerCase().includes(search) ||
          a.accountHolderName?.toLowerCase().includes(search) ||
          (typeof a.userId === 'object' &&
            (a.userId.fullName?.toLowerCase().includes(search) ||
              a.userId.mobileNumber?.includes(search)))
      );
    }
    return c.json({ success: true, bankAccounts });
  });

  app.get('/admin/banks/user/:userId', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const userId = parseNumericId(c.req.param('userId'));
    if (!userId) return c.json({ success: false, message: 'User not found.' }, 404);
    const sb = getSupabaseAdmin();
    const [accRes, wdRes] = await Promise.all([
      sb.from('bank_accounts').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      sb.from('withdrawals').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
    ]);
    return c.json({
      success: true,
      bankAccounts: (accRes.data || []).map((r) => serializeBankAccount(r)),
      withdrawals: (wdRes.data || []).map((w) => serializeWithdrawal(w, { forUser: false })),
    });
  });

  // ---------------- WITHDRAWALS ----------------
  app.get('/admin/withdrawals', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const status = c.req.query('status') || 'all';
    const search = String(c.req.query('search') || '').trim().toLowerCase();
    const sb = getSupabaseAdmin();

    let query = sb.from('withdrawals').select('*').order('created_at', { ascending: false }).limit(150);
    if (status === 'awaiting') {
      query = query.eq('status', 'approved');
    } else if (['pending', 'processing', 'approved', 'paid', 'rejected'].includes(status)) {
      query = query.eq('status', status);
    }

    const { data: rows } = await query;
    const uMap = await fetchUsersMap((rows || []).map((r) => r.user_id));
    let withdrawals = (rows || []).map((w) =>
      serializeWithdrawal({ ...w, user: uMap.get(Number(w.user_id)) }, { forUser: false })
    );
    if (search) {
      withdrawals = withdrawals.filter(
        (w) =>
          w.requestId?.toLowerCase().includes(search) ||
          w.referenceCode?.toLowerCase().includes(search) ||
          w.utrNumber?.toLowerCase().includes(search) ||
          (typeof w.userId === 'object' &&
            (w.userId.fullName?.toLowerCase().includes(search) ||
              w.userId.mobileNumber?.includes(search)))
      );
    }
    return c.json({ success: true, withdrawals });
  });

  app.post('/admin/withdrawals/upload-proof', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const form = await c.req.parseBody();
    const file = form['file'] || form['image'];
    if (!(file instanceof File)) {
      return c.json({ success: false, message: 'No payment proof file uploaded.' }, 400);
    }
    const uploaded = await uploadPublicAsset({
      bucket: 'withdrawal-proofs',
      file,
      prefix: 'proof',
      allowPdf: true,
    });
    return c.json({ success: true, url: uploaded.url, fileName: uploaded.fileName }, 201);
  });

  app.patch('/admin/withdrawals/:id/approve', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Withdrawal request not found.' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const note = String(body.remarks || 'Approved by admin');
    const nowIso = new Date().toISOString();

    const sb = getSupabaseAdmin();
    const { data: existing } = await sb
      .from('withdrawals')
      .select('*')
      .eq('id', id)
      .in('status', ['pending', 'processing'])
      .maybeSingle();

    if (!existing) {
      return c.json({ success: false, message: 'Withdrawal request not found or no longer pending.' }, 409);
    }

    const timeline = Array.isArray(existing.status_timeline) ? [...existing.status_timeline] : [];
    timeline.push({
      status: 'approved',
      label: STATUS_LABELS.approved,
      note,
      timestamp: nowIso,
    });

    const { data: updated } = await sb
      .from('withdrawals')
      .update({
        status: 'approved',
        approved_at: nowIso,
        remarks: note,
        status_timeline: timeline,
      })
      .eq('id', id)
      .in('status', ['pending', 'processing'])
      .select('*')
      .maybeSingle();

    if (!updated) {
      return c.json({ success: false, message: 'Withdrawal request no longer pending.' }, 409);
    }

    const reqCode = updated.request_id || updated.reference_code;
    await sb.from('user_notifications').insert({
      title: `Withdrawal ${reqCode} Approved`,
      message: `Your withdrawal of ₹${Number(updated.amount).toLocaleString('en-IN')} has been approved.`,
      type: 'alert',
      target_user_id: updated.user_id,
      created_by: Number(auth.admin.id),
    });

    await logAdminAction({
      admin: auth.admin,
      action: 'WITHDRAWAL_APPROVED_AWAITING_PAYMENT',
      targetType: 'Withdrawal',
      targetId: id,
      summary: `Approved withdrawal ${reqCode} (₹${updated.amount}) — awaiting manual transfer`,
      details: { amount: updated.amount, netAmount: updated.net_amount },
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `Withdrawal ${reqCode} approved (awaiting manual transfer).`,
      withdrawal: serializeWithdrawal(updated, { forUser: false }),
    });
  });

  app.patch('/admin/withdrawals/:id/mark-paid', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Withdrawal request not found.' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const cleanUtr = String(body.utrNumber || '').trim();
    if (cleanUtr.length < 4) {
      return c.json(
        { success: false, message: 'Valid UTR / Bank Transaction Reference is required before marking as Paid.' },
        400
      );
    }
    const parsedDate = body.transferDate ? new Date(body.transferDate) : new Date();
    if (Number.isNaN(parsedDate.getTime())) {
      return c.json({ success: false, message: 'Valid transfer date is required.' }, 400);
    }

    const sb = getSupabaseAdmin();
    const { data: existing } = await sb
      .from('withdrawals')
      .select('*')
      .eq('id', id)
      .eq('status', 'approved')
      .maybeSingle();

    if (!existing) {
      return c.json(
        { success: false, message: 'Only approved withdrawals awaiting payment can be marked as Paid.' },
        409
      );
    }

    const nowIso = new Date().toISOString();
    const paymentProofUrl = String(body.paymentProofUrl || '').trim();
    const note =
      String(body.remarks || '').trim() ||
      `Bank transfer completed · UTR ${cleanUtr} on ${parsedDate.toLocaleDateString('en-IN')}`;

    const timeline = Array.isArray(existing.status_timeline) ? [...existing.status_timeline] : [];
    timeline.push({
      status: 'paid',
      label: STATUS_LABELS.paid,
      note,
      timestamp: nowIso,
    });

    const { data: updated } = await sb
      .from('withdrawals')
      .update({
        status: 'paid',
        utr_number: cleanUtr,
        transfer_date: parsedDate.toISOString(),
        payment_proof_url: paymentProofUrl,
        paid_at: nowIso,
        processed_at: nowIso,
        remarks: note,
        status_timeline: timeline,
      })
      .eq('id', id)
      .eq('status', 'approved')
      .select('*')
      .maybeSingle();

    if (!updated) {
      return c.json({ success: false, message: 'Withdrawal state changed concurrently.' }, 409);
    }

    await sb
      .from('transactions')
      .update({
        status: 'completed',
        description: `Bank transfer completed · UTR ${cleanUtr} · A/C ${updated.bank_snapshot?.accountNumberMasked || ''}`,
      })
      .eq('reference_id', updated.reference_code)
      .eq('user_id', updated.user_id);

    const reqCode = updated.request_id || updated.reference_code;
    await sb.from('user_notifications').insert({
      title: `Withdrawal ${reqCode} Paid`,
      message: `Bank transfer of ₹${Number(updated.net_amount).toLocaleString('en-IN')} completed (UTR: ${cleanUtr}).`,
      type: 'alert',
      target_user_id: updated.user_id,
      created_by: Number(auth.admin.id),
    });

    await logAdminAction({
      admin: auth.admin,
      action: 'WITHDRAWAL_MARKED_PAID',
      targetType: 'Withdrawal',
      targetId: id,
      summary: `Marked withdrawal ${reqCode} PAID (UTR: ${cleanUtr})`,
      details: { utrNumber: cleanUtr, transferDate: parsedDate.toISOString(), paymentProofUrl },
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `Withdrawal ${reqCode} marked as Paid – Transfer Completed.`,
      withdrawal: serializeWithdrawal(updated, { forUser: false }),
    });
  });

  app.patch('/admin/withdrawals/:id/reject', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Withdrawal request not found.' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const note = String(
      body.remarks || 'Rejected by administrator — reserved amount refunded to wallet'
    );

    const sb = getSupabaseAdmin();
    const { data: res, error } = await sb.rpc('rpc_reject_withdrawal', {
      p_withdrawal_id: id,
      p_remarks: note,
      p_admin_id: Number(auth.admin.id),
    });

    if (error) return c.json({ success: false, message: error.message || 'Rejection failed.' }, 500);
    if (!res?.ok) {
      return c.json({ success: false, message: res?.message || 'Withdrawal already finalized.' }, Number(res?.status || 409) as any);
    }

    const wd = serializeWithdrawal(res.withdrawal, { forUser: false });
    await sb.from('user_notifications').insert({
      title: `Withdrawal ${wd.requestId} Rejected`,
      message: `₹${wd.amount.toLocaleString('en-IN')} was refunded to your wallet. Note: ${note}`,
      type: 'alert',
      target_user_id: res.withdrawal.user_id,
      created_by: Number(auth.admin.id),
    });

    await logAdminAction({
      admin: auth.admin,
      action: 'WITHDRAWAL_REJECTED',
      targetType: 'Withdrawal',
      targetId: id,
      summary: `Rejected withdrawal ${wd.requestId} and refunded ₹${wd.amount}`,
      details: { remarks: note },
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `Withdrawal ${wd.requestId} rejected and ₹${wd.amount} refunded.`,
      withdrawal: wd,
    });
  });

  // ---------------- ADMIN SUPPORT CHAT ----------------
  app.get('/admin/chat/conversations', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const status = c.req.query('status') || 'all';
    const search = String(c.req.query('search') || '').trim().toLowerCase();
    const sb = getSupabaseAdmin();

    let query = sb
      .from('chat_conversations')
      .select('*')
      .order('last_message_at', { ascending: false })
      .limit(150);

    if (status === 'unread') query = query.gt('unread_by_admin', 0);
    else if (['active', 'resolved', 'closed'].includes(status)) query = query.eq('status', status);

    const { data: rows } = await query;
    const uMap = await fetchUsersMap((rows || []).map((r) => r.user_id));
    let conversations = (rows || []).map((conv) =>
      serializeChatConversation({ ...conv, user: uMap.get(Number(conv.user_id)) }, true)
    );

    if (search) {
      conversations = conversations.filter(
        (conv) =>
          conv.subject?.toLowerCase().includes(search) ||
          (typeof conv.userId === 'object' &&
            (conv.userId.fullName?.toLowerCase().includes(search) ||
              conv.userId.mobileNumber?.includes(search)))
      );
    }

    const totalUnread = conversations.reduce((sum, conv) => sum + conv.unreadByAdmin, 0);
    return c.json({
      success: true,
      conversations,
      totalUnread,
      presence: { adminOnline: true, onlineUserIds: [] },
    });
  });

  app.get('/admin/chat/conversations/:id/messages', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Conversation not found.' }, 404);
    const sb = getSupabaseAdmin();

    const { data: conv } = await sb.from('chat_conversations').select('*').eq('id', id).maybeSingle();
    if (!conv) return c.json({ success: false, message: 'Conversation not found.' }, 404);

    const uMap = await fetchUsersMap([conv.user_id]);
    await sb
      .from('chat_messages')
      .update({ is_read: true })
      .eq('conversation_id', id)
      .eq('sender_role', 'user')
      .eq('is_read', false);

    if (Number(conv.unread_by_admin || 0) > 0) {
      await sb.from('chat_conversations').update({ unread_by_admin: 0 }).eq('id', id);
      conv.unread_by_admin = 0;
    }

    const { data: msgs } = await sb
      .from('chat_messages')
      .select('*')
      .eq('conversation_id', id)
      .order('created_at', { ascending: true })
      .limit(300);

    return c.json({
      success: true,
      conversation: serializeChatConversation({ ...conv, user: uMap.get(Number(conv.user_id)) }, true),
      messages: (msgs || []).map(serializeChatMessage),
      presence: { adminOnline: true, onlineUserIds: [] },
    });
  });

  app.post('/admin/chat/conversations/:id/messages', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Conversation not found.' }, 404);
    const sb = getSupabaseAdmin();

    const { data: conv } = await sb.from('chat_conversations').select('*').eq('id', id).maybeSingle();
    if (!conv) return c.json({ success: false, message: 'Conversation not found.' }, 404);
    if (conv.status === 'closed') {
      return c.json({ success: false, message: 'Reopen conversation before replying.' }, 400);
    }

    const body = await c.req.json().catch(() => ({}));
    const text = String(body.text || '').trim();
    const imageUrl = String(body.imageUrl || '').trim();
    if (!text && !imageUrl) {
      return c.json({ success: false, message: 'Reply message or image is required.' }, 400);
    }

    const { data: msg, error } = await sb
      .from('chat_messages')
      .insert({
        conversation_id: id,
        sender_id: Number(auth.admin.id),
        sender_role: 'admin',
        message_type: imageUrl && !text ? 'image' : 'text',
        text,
        image_url: imageUrl,
      })
      .select('*')
      .single();

    if (error || !msg) return c.json({ success: false, message: 'Failed to send reply.' }, 500);

    const { data: updatedConv } = await sb
      .from('chat_conversations')
      .update({
        last_message_text: text || '[Image Attachment]',
        last_message_at: msg.created_at,
        unread_by_user: Number(conv.unread_by_user || 0) + 1,
      })
      .eq('id', id)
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

  app.patch('/admin/chat/conversations/:id/status', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    const body = await c.req.json().catch(() => ({}));
    const status = body.status;
    if (!['active', 'resolved', 'closed'].includes(status)) {
      return c.json({ success: false, message: 'Status must be active, resolved, or closed.' }, 400);
    }
    if (!id) return c.json({ success: false, message: 'Conversation not found.' }, 404);

    const nowIso = new Date().toISOString();
    const updates: Record<string, any> = { status };
    if (status === 'resolved') updates.resolved_at = nowIso;
    if (status === 'closed') updates.closed_at = nowIso;

    const sb = getSupabaseAdmin();
    const { data: conv } = await sb
      .from('chat_conversations')
      .update(updates)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (!conv) return c.json({ success: false, message: 'Conversation not found.' }, 404);

    await logAdminAction({
      admin: auth.admin,
      action: `CHAT_${status.toUpperCase()}`,
      targetType: 'ChatConversation',
      targetId: id,
      summary: `Marked support conversation "${conv.subject}" as ${status}`,
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `Conversation marked as ${status}.`,
      conversation: serializeChatConversation(conv),
    });
  });

  app.post('/admin/chat/upload', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const form = await c.req.parseBody();
    const file = form['image'] || form['file'];
    if (!(file instanceof File)) {
      return c.json({ success: false, message: 'No image file provided.' }, 400);
    }
    const exactFilename = typeof form['exactFilename'] === 'string' ? form['exactFilename'] : undefined;
    const uploaded = await uploadPublicAsset({
      bucket: 'chat-images',
      file,
      prefix: `chat_admin`,
      exactFilename,
      allowPdf: false,
    });
    return c.json({ success: true, url: uploaded.url, fileName: uploaded.fileName }, 201);
  });

  // ---------------- REFERRALS & COMMISSIONS ----------------
  app.get('/admin/referrals', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();

    const [refsRes, commRes, bonusRes, depRes, referredUsersRes, rules] = await Promise.all([
      sb.from('referrals').select('*').order('created_at', { ascending: false }).limit(500),
      sb.from('commissions').select('*').order('created_at', { ascending: false }).limit(500),
      sb.from('bonus_ledger').select('amount').eq('direction', 'credit'),
      sb.from('deposits').select('id', { count: 'exact', head: true }).eq('status', 'verified'),
      sb.from('users').select('id', { count: 'exact', head: true }).not('referred_by', 'is', null),
      getPlatformRules(),
    ]);

    const refs = refsRes.data || [];
    const comms = commRes.data || [];

    const uMap = await fetchUsersMap([
      ...refs.flatMap((r) => [r.referrer_id, r.referred_user_id]),
      ...comms.flatMap((cm) => [cm.beneficiary_user_id, cm.source_user_id]),
    ]);

    const byLevelMap = new Map<number, { _id: number; totalAmount: number; count: number }>();
    const statusSummary: Record<string, { count: number; amount: number }> = {
      pending: { count: 0, amount: 0 },
      approved: { count: 0, amount: 0 },
      rejected: { count: 0, amount: 0 },
    };

    for (const cm of comms) {
      const amt = Number(cm.commission_amount || 0);
      if (statusSummary[cm.status]) {
        statusSummary[cm.status].count += 1;
        statusSummary[cm.status].amount += amt;
      }
      if (cm.status !== 'rejected') {
        const lvl = Number(cm.level || 1);
        const cur = byLevelMap.get(lvl) || { _id: lvl, totalAmount: 0, count: 0 };
        cur.totalAmount += amt;
        cur.count += 1;
        byLevelMap.set(lvl, cur);
      }
    }

    const reportMap = new Map<
      number,
      { referrerId: number; totalReferred: number; qualifiedCount: number; totalPurchaseVolume: number }
    >();
    let qualifiedReferrals = 0;
    for (const r of refs) {
      if (r.status === 'qualified') qualifiedReferrals += 1;
      const rid = Number(r.referrer_id);
      const cur = reportMap.get(rid) || {
        referrerId: rid,
        totalReferred: 0,
        qualifiedCount: 0,
        totalPurchaseVolume: 0,
      };
      cur.totalReferred += 1;
      if (r.status === 'qualified') cur.qualifiedCount += 1;
      cur.totalPurchaseVolume += Number(r.purchase_amount || 0);
      reportMap.set(rid, cur);
    }

    const reports = Array.from(reportMap.values())
      .sort((a, b) => b.qualifiedCount - a.qualifiedCount || b.totalReferred - a.totalReferred)
      .slice(0, 50)
      .map((r) => {
        const u = uMap.get(r.referrerId);
        return {
          referrerId: String(r.referrerId),
          fullName: u?.full_name || 'Investor',
          mobileNumber: u?.mobile_number || '',
          referralCode: u?.referral_code || '',
          isSpecialAccount: Boolean(u?.is_special_account),
          totalReferred: r.totalReferred,
          qualifiedCount: r.qualifiedCount,
          requiredReferrals:
            u?.referral_target_override !== null && u?.referral_target_override !== undefined
              ? Number(u.referral_target_override)
              : rules.referralTarget.requiredReferrals,
          referralTargetOverride: u?.referral_target_override ?? null,
          totalPurchaseVolume: r.totalPurchaseVolume,
          clearedCommissionBalance: Number(u?.cleared_commission_balance || 0),
          pendingCommissionBalance: Number(u?.pending_commission_balance || 0),
          conversionRate: r.totalReferred > 0 ? Math.round((r.qualifiedCount / r.totalReferred) * 100) : 0,
        };
      });

    const bonusRows = bonusRes.data || [];
    const totalBonusIssued = bonusRows.reduce((s, b) => s + Number(b.amount || 0), 0);
    const totalReferralsCount = refs.length || Number(referredUsersRes.count || 0);

    return c.json({
      success: true,
      stats: {
        totalReferrals: totalReferralsCount,
        qualifiedReferrals,
        registeredReferrals: Math.max(0, refs.length - qualifiedReferrals),
        conversionRate: refs.length > 0 ? Math.round((qualifiedReferrals / refs.length) * 100) : 0,
        pendingCommissionsCount: statusSummary.pending.count,
        pendingCommissionsAmount: statusSummary.pending.amount,
        approvedCommissionsCount: statusSummary.approved.count,
        totalCommissionPaid: statusSummary.approved.amount,
        rejectedCommissionsCount: statusSummary.rejected.count,
        totalBonusIssued,
        bonusEntriesCount: bonusRows.length,
        verifiedDepositsCount: Number(depRes.count || 0),
        byLevel: Array.from(byLevelMap.values()).sort((a, b) => a._id - b._id),
      },
      rules: {
        rates: rules.referralRates,
        disclosure: rules.referralDisclosure,
        signupBonus: rules.signupBonus,
        minDepositAmount: rules.minDepositAmount,
        referralTarget: rules.referralTarget,
        commissionSettings: rules.commissionSettings,
      },
      commissions: comms.slice(0, 100).map((cm) =>
        serializeCommission(
          {
            ...cm,
            beneficiary: uMap.get(Number(cm.beneficiary_user_id)),
            source: uMap.get(Number(cm.source_user_id)),
          },
          true
        )
      ),
      referrals: refs.slice(0, 100).map((r) =>
        serializeReferral(
          {
            ...r,
            referrer: uMap.get(Number(r.referrer_id)),
            referred: uMap.get(Number(r.referred_user_id)),
          },
          true
        )
      ),
      reports,
    });
  });

  app.get('/admin/referrals/users', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const { data, error } = await sb.rpc('rpc_admin_list_user_referral_counts', {
      p_search: String(c.req.query('search') || ''),
      p_account_type: String(c.req.query('accountType') || 'all'),
      p_filter: String(c.req.query('filter') || 'all'),
      p_sort: String(c.req.query('sort') || 'total_desc'),
      p_page: Math.max(1, Number(c.req.query('page')) || 1),
      p_limit: Math.min(100, Math.max(1, Number(c.req.query('limit')) || 25)),
    });
    if (error) return c.json({ success: false, message: error.message }, 500);
    return c.json({
      success: true,
      summary: data?.summary || {},
      users: data?.users || [],
      pagination: data?.pagination || { total: 0, page: 1, limit: 25, pages: 1 },
    });
  });

  app.put('/admin/referrals/rules', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const level1 = Number(body.level1);
    const level2 = Number(body.level2);
    const level3 = Number(body.level3);

    if ([level1, level2, level3].some((v) => !Number.isFinite(v) || v < 0 || v > 50)) {
      return c.json({ success: false, message: 'Commission rates must be between 0% and 50%.' }, 400);
    }

    const sb = getSupabaseAdmin();
    const currentRules = await getPlatformRules();
    const raw = currentRules.raw || {};

    const nextSignupBonus = { ...(raw.signup_bonus_settings || currentRules.signupBonus) };
    if (body.signupBonusEnabled !== undefined) nextSignupBonus.enabled = Boolean(body.signupBonusEnabled);
    if (body.signupBonusAmount !== undefined) {
      const bonusAmt = Number(body.signupBonusAmount);
      if (!Number.isFinite(bonusAmt) || bonusAmt < 0 || bonusAmt > 10000) {
        return c.json({ success: false, message: 'Signup bonus amount must be between ₹0 and ₹10,000.' }, 400);
      }
      nextSignupBonus.amount = Math.round(bonusAmt);
    }
    if (body.signupBonusWithdrawable !== undefined) {
      nextSignupBonus.withdrawable = Boolean(body.signupBonusWithdrawable);
    }
    if (body.signupBonusRestrictionNote !== undefined && String(body.signupBonusRestrictionNote).trim()) {
      nextSignupBonus.usageRestrictionNote = String(body.signupBonusRestrictionNote).trim();
    }

    let minDepositAmount = Number(raw.min_deposit_amount ?? currentRules.minDepositAmount);
    if (body.minDepositAmount !== undefined) {
      const minDep = Number(body.minDepositAmount);
      if (!Number.isFinite(minDep) || minDep < 1 || minDep > 100000) {
        return c.json({ success: false, message: 'Minimum deposit amount must be between ₹1 and ₹1,00,000.' }, 400);
      }
      minDepositAmount = Math.round(minDep);
    }

    const nextRefTarget = { ...(raw.referral_target_settings || currentRules.referralTarget) };
    if (body.requiredReferrals !== undefined) {
      const reqRefs = Number(body.requiredReferrals);
      if (!Number.isFinite(reqRefs) || reqRefs < 0 || reqRefs > 100) {
        return c.json({ success: false, message: 'Referral target must be between 0 and 100.' }, 400);
      }
      nextRefTarget.requiredReferrals = Math.round(reqRefs);
    }
    if (body.enforceForWithdrawal !== undefined) {
      nextRefTarget.enforceForWithdrawal = Boolean(body.enforceForWithdrawal);
    }
    if (body.requireFirstPlanCompletion !== undefined) {
      nextRefTarget.requireFirstPlanCompletion = Boolean(body.requireFirstPlanCompletion);
    }

    const nextComm = { ...(raw.commission_settings || currentRules.commissionSettings) };
    if (body.commissionMode !== undefined && ['flat_deposit', 'percentage'].includes(body.commissionMode)) {
      nextComm.mode = body.commissionMode;
    }
    if (body.flatCommissionAmount !== undefined) {
      const flatAmt = Number(body.flatCommissionAmount);
      if (!Number.isFinite(flatAmt) || flatAmt < 0 || flatAmt > 10000) {
        return c.json({ success: false, message: 'Per-referral commission amount must be between ₹0 and ₹10,000.' }, 400);
      }
      nextComm.flatCommissionAmount = Math.round(flatAmt);
    }
    if (body.requireAdminApproval !== undefined) {
      nextComm.requireAdminApproval = Boolean(body.requireAdminApproval);
    }
    if (body.eligiblePlanMinAmount !== undefined) {
      const minPlan = Number(body.eligiblePlanMinAmount);
      if (!Number.isFinite(minPlan) || minPlan < 0) {
        return c.json({ success: false, message: 'Eligible plan minimum amount must be >= 0.' }, 400);
      }
      nextComm.eligiblePlanMinAmount = Math.round(minPlan);
    }

    const disclosure = String(body.disclosure || '').trim();
    const { data: updated } = await sb
      .from('platform_configs')
      .upsert(
        {
          key: 'default',
          referral_rates: { level1, level2, level3 },
          ...(disclosure ? { referral_disclosure: disclosure } : {}),
          signup_bonus_settings: nextSignupBonus,
          min_deposit_amount: minDepositAmount,
          referral_target_settings: nextRefTarget,
          commission_settings: nextComm,
        },
        { onConflict: 'key' }
      )
      .select('*')
      .single();

    await logAdminAction({
      admin: auth.admin,
      action: 'REFERRAL_RULES_UPDATED',
      targetType: 'PlatformConfig',
      targetId: updated?.id || 'default',
      summary: `Updated platform rules (L1:${level1}%, MinDeposit:₹${minDepositAmount}, Bonus:₹${nextSignupBonus.amount}, Target:${nextRefTarget.requiredReferrals})`,
      req: c.req.raw,
    });

    const freshRules = await getPlatformRules();
    return c.json({
      success: true,
      message: 'System configuration & referral rules updated.',
      config: updated,
      rules: {
        rates: freshRules.referralRates,
        disclosure: freshRules.referralDisclosure,
        signupBonus: freshRules.signupBonus,
        minDepositAmount: freshRules.minDepositAmount,
        referralTarget: freshRules.referralTarget,
        commissionSettings: freshRules.commissionSettings,
      },
    });
  });

  app.get('/admin/commissions', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const status = c.req.query('status') || 'all';
    const search = String(c.req.query('search') || '').trim().toLowerCase();
    const sb = getSupabaseAdmin();
    let query = sb.from('commissions').select('*').order('created_at', { ascending: false }).limit(150);
    if (['pending', 'approved', 'rejected'].includes(status)) query = query.eq('status', status);
    const { data: rows } = await query;
    const uMap = await fetchUsersMap(
      (rows || []).flatMap((cm) => [cm.beneficiary_user_id, cm.source_user_id])
    );
    let commissions = (rows || []).map((cm) =>
      serializeCommission(
        {
          ...cm,
          beneficiary: uMap.get(Number(cm.beneficiary_user_id)),
          source: uMap.get(Number(cm.source_user_id)),
        },
        true
      )
    );
    if (search) {
      commissions = commissions.filter(
        (cm) =>
          cm.referralName?.toLowerCase().includes(search) ||
          cm.planName?.toLowerCase().includes(search) ||
          (typeof cm.beneficiaryUserId === 'object' &&
            (cm.beneficiaryUserId.fullName?.toLowerCase().includes(search) ||
              cm.beneficiaryUserId.mobileNumber?.includes(search) ||
              cm.beneficiaryUserId.referralCode?.toLowerCase().includes(search)))
      );
    }
    return c.json({ success: true, commissions });
  });

  app.patch('/admin/commissions/:id/approve', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Commission record not found.' }, 404);
    const sb = getSupabaseAdmin();
    const { data: res, error } = await sb.rpc('rpc_review_commission', {
      p_commission_id: id,
      p_decision: 'approve',
      p_reason: '',
      p_admin_id: Number(auth.admin.id),
    });
    if (error) return c.json({ success: false, message: error.message }, 500);
    if (!res?.ok) {
      return c.json({ success: false, message: res?.message || 'Commission already reviewed.' }, Number(res?.status || 409) as any);
    }
    const commission = serializeCommission(res.commission);
    await sb.from('user_notifications').insert({
      title: 'Referral Commission Approved',
      message: `₹${commission.commissionAmount.toLocaleString('en-IN')} commission from ${commission.referralName} (${commission.planName}) is now cleared in your wallet.`,
      type: 'alert',
      target_user_id: res.commission.beneficiary_user_id,
      created_by: Number(auth.admin.id),
    });
    await logAdminAction({
      admin: auth.admin,
      action: 'COMMISSION_APPROVED',
      targetType: 'Commission',
      targetId: id,
      summary: `Approved ₹${commission.commissionAmount} L${commission.level} commission for user ${commission.beneficiaryUserId}`,
      req: c.req.raw,
    });
    return c.json({
      success: true,
      message: `Commission of ₹${commission.commissionAmount.toLocaleString('en-IN')} approved and credited.`,
      commission,
    });
  });

  app.patch('/admin/commissions/:id/reject', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Commission record not found.' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const reason = String(body.reason || 'Rejected during commission compliance review').trim();
    const sb = getSupabaseAdmin();
    const { data: res, error } = await sb.rpc('rpc_review_commission', {
      p_commission_id: id,
      p_decision: 'reject',
      p_reason: reason,
      p_admin_id: Number(auth.admin.id),
    });
    if (error) return c.json({ success: false, message: error.message }, 500);
    if (!res?.ok) {
      return c.json({ success: false, message: res?.message || 'Commission already reviewed.' }, Number(res?.status || 409) as any);
    }
    const commission = serializeCommission(res.commission);
    await sb.from('user_notifications').insert({
      title: 'Referral Commission Declined',
      message: `₹${commission.commissionAmount.toLocaleString('en-IN')} pending commission was declined. Note: ${reason}`,
      type: 'alert',
      target_user_id: res.commission.beneficiary_user_id,
      created_by: Number(auth.admin.id),
    });
    await logAdminAction({
      admin: auth.admin,
      action: 'COMMISSION_REJECTED',
      targetType: 'Commission',
      targetId: id,
      summary: `Rejected ₹${commission.commissionAmount} L${commission.level} commission`,
      details: { reason },
      req: c.req.raw,
    });
    return c.json({ success: true, message: 'Commission rejected.', commission });
  });

  // ---------------- KYC ----------------
  app.get('/admin/kyc', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const status = c.req.query('status') || 'all';
    const search = String(c.req.query('search') || '').trim();
    const sb = getSupabaseAdmin();
    let query = sb
      .from('users')
      .select('id, full_name, mobile_number, kyc, bank_details, created_at')
      .eq('role', 'user')
      .order('created_at', { ascending: false })
      .limit(100);

    if (status === 'all') {
      query = query.in('kyc->>status', ['pending', 'verified', 'rejected']);
    } else if (['unverified', 'pending', 'verified', 'rejected'].includes(status)) {
      query = query.filter('kyc->>status', 'eq', status);
    }
    if (search) {
      const safe = search.replace(/[,%()]/g, '');
      query = query.or(`full_name.ilike.%${safe}%,mobile_number.ilike.%${safe}%`);
    }
    const { data: rows } = await query;
    return c.json({
      success: true,
      applications: (rows || []).map(serializeUser),
    });
  });

  app.patch('/admin/kyc/:userId/review', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const userId = parseNumericId(c.req.param('userId'));
    const body = await c.req.json().catch(() => ({}));
    if (!['approve', 'reject'].includes(body.decision)) {
      return c.json({ success: false, message: 'Decision must be approve or reject.' }, 400);
    }
    if (!userId) return c.json({ success: false, message: 'User not found.' }, 404);
    const sb = getSupabaseAdmin();
    const { data: user } = await sb
      .from('users')
      .select('*')
      .eq('id', userId)
      .eq('role', 'user')
      .maybeSingle();
    if (!user) return c.json({ success: false, message: 'User not found.' }, 404);

    const nowIso = new Date().toISOString();
    const kyc = { ...(user.kyc || {}) };
    if (body.decision === 'approve') {
      kyc.status = 'verified';
      kyc.verifiedAt = nowIso;
      kyc.rejectionReason = '';
    } else {
      kyc.status = 'rejected';
      kyc.verifiedAt = null;
      kyc.rejectionReason = String(body.rejectionReason || 'Document details could not be verified.');
    }
    kyc.reviewedAt = nowIso;
    kyc.reviewedBy = Number(auth.admin.id);

    const { data: updated } = await sb
      .from('users')
      .update({ kyc })
      .eq('id', userId)
      .select('*')
      .single();

    await sb.from('user_notifications').insert({
      title: body.decision === 'approve' ? 'KYC Verified' : 'KYC Verification Update',
      message:
        body.decision === 'approve'
          ? 'Your identity KYC verification has been approved.'
          : `Your KYC submission was declined: ${kyc.rejectionReason}`,
      type: 'alert',
      target_user_id: userId,
      created_by: Number(auth.admin.id),
    });

    await logAdminAction({
      admin: auth.admin,
      action: body.decision === 'approve' ? 'KYC_APPROVED' : 'KYC_REJECTED',
      targetType: 'User',
      targetId: userId,
      summary: `${body.decision === 'approve' ? 'Approved' : 'Rejected'} KYC for ${user.mobile_number}`,
      details: { documentType: kyc.documentType, rejectionReason: kyc.rejectionReason },
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `KYC ${body.decision === 'approve' ? 'approved' : 'rejected'} successfully.`,
      user: serializeUser(updated),
    });
  });

  // ---------------- SCRATCH CARDS ----------------
  app.get('/admin/scratch-cards', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const [cardsRes, allStatsRes, rules] = await Promise.all([
      sb.from('scratch_cards').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('scratch_cards').select('is_scratched, reward_amount'),
      getPlatformRules(),
    ]);

    const uMap = await fetchUsersMap((cardsRes.data || []).map((card) => card.user_id));
    const statAgg = new Map<boolean, { _id: boolean; count: number; totalAmount: number }>([
      [true, { _id: true, count: 0, totalAmount: 0 }],
      [false, { _id: false, count: 0, totalAmount: 0 }],
    ]);
    for (const row of allStatsRes.data || []) {
      const bucket = statAgg.get(Boolean(row.is_scratched))!;
      bucket.count += 1;
      bucket.totalAmount += Number(row.reward_amount || 0);
    }

    return c.json({
      success: true,
      cards: (cardsRes.data || []).map((card) =>
        serializeScratchCard({ ...card, user: uMap.get(Number(card.user_id)) }, { includeUser: true })
      ),
      settings: rules.scratchCardSettings,
      stats: Array.from(statAgg.values()).filter((s) => s.count > 0),
    });
  });

  app.post('/admin/scratch-cards', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const reward = Number(body.rewardAmount);
    if (!body.title || !Number.isFinite(reward) || reward < 1 || reward > 5000) {
      return c.json({ success: false, message: 'Title and a valid reward amount (₹1–₹5,000) are required.' }, 400);
    }
    const expiresAt = new Date(
      Date.now() + Math.max(1, Number(body.expiryDays || 7)) * 24 * 60 * 60 * 1000
    ).toISOString();

    const sb = getSupabaseAdmin();
    let targetUsers: Array<{ id: number }> = [];
    if (String(body.targetMobile || '').trim()) {
      const { data: u } = await sb
        .from('users')
        .select('id')
        .eq('mobile_number', String(body.targetMobile).trim())
        .eq('role', 'user')
        .maybeSingle();
      if (!u) return c.json({ success: false, message: 'Target user mobile not found.' }, 404);
      targetUsers = [u];
    } else {
      const { data: users } = await sb
        .from('users')
        .select('id')
        .eq('role', 'user')
        .neq('status', 'suspended');
      targetUsers = users || [];
    }

    if (targetUsers.length === 0) {
      return c.json({ success: false, message: 'No eligible active users found.' }, 400);
    }

    const issueKey = `camp_${Date.now()}`;
    const docs = targetUsers.map((u) => ({
      user_id: Number(u.id),
      title: String(body.title).trim(),
      subtitle: body.subtitle || 'Special promotional reward card from PropVault Realty',
      source_type: 'admin_campaign',
      campaign_name: body.campaignName || String(body.title).trim(),
      reward_amount: reward,
      expires_at: expiresAt,
      issue_date_key: issueKey,
    }));

    await sb.from('scratch_cards').insert(docs);

    await logAdminAction({
      admin: auth.admin,
      action: 'SCRATCH_CAMPAIGN_CREATED',
      targetType: 'ScratchCard',
      summary: `Issued ₹${reward} scratch card "${body.title}" to ${docs.length} user(s)`,
      details: { count: docs.length, reward },
      req: c.req.raw,
    });

    return c.json(
      {
        success: true,
        message: `Issued scratch card to ${docs.length} user(s).`,
        issuedCount: docs.length,
      },
      201
    );
  });

  app.put('/admin/scratch-cards/config', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const tiers = Array.isArray(body.dailyRewardTiers)
      ? body.dailyRewardTiers.map(Number).filter((n: number) => Number.isFinite(n) && n >= 0)
      : String(body.dailyRewardTiers || '')
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n) && n >= 0);

    const rules = await getPlatformRules();
    const nextSettings = {
      ...rules.scratchCardSettings,
      welcomeBonus: Number(body.welcomeBonus) || 25,
      milestoneBonus: Number(body.milestoneBonus) || 50,
      expiryDays: Math.max(1, Number(body.expiryDays) || 7),
      ...(tiers.length > 0 ? { dailyRewardTiers: tiers } : {}),
    };

    const sb = getSupabaseAdmin();
    const { data: updated } = await sb
      .from('platform_configs')
      .upsert({ key: 'default', scratch_card_settings: nextSettings }, { onConflict: 'key' })
      .select('*')
      .single();

    await logAdminAction({
      admin: auth.admin,
      action: 'SCRATCH_SETTINGS_UPDATED',
      targetType: 'PlatformConfig',
      targetId: updated?.id || 'default',
      summary: 'Updated scratch card reward tiers and bonuses',
      req: c.req.raw,
    });

    return c.json({ success: true, message: 'Scratch card settings updated.', config: updated });
  });

  // ---------------- NOTIFICATIONS & ANNOUNCEMENTS ----------------
  app.get('/admin/notifications', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const sb = getSupabaseAdmin();
    const [annRes, alertRes] = await Promise.all([
      sb
        .from('announcements')
        .select('*')
        .order('is_pinned', { ascending: false })
        .order('published_at', { ascending: false })
        .limit(50),
      sb.from('user_notifications').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    const uMap = await fetchUsersMap((alertRes.data || []).map((a) => a.target_user_id));
    return c.json({
      success: true,
      announcements: (annRes.data || []).map(serializeAnnouncement),
      userAlerts: (alertRes.data || []).map((a) =>
        serializeUserNotification({ ...a, user: uMap.get(Number(a.target_user_id)) }, true)
      ),
    });
  });

  app.post('/admin/notifications', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const body = await c.req.json().catch(() => ({}));
    const { mode, title, summary, tag = 'Update', isPinned = false, targetMobile = '' } = body;
    if (!title || !summary) {
      return c.json({ success: false, message: 'Title and message are required.' }, 400);
    }
    const sb = getSupabaseAdmin();

    if (mode === 'announcement') {
      const { data: ann } = await sb
        .from('announcements')
        .insert({
          title: String(title).trim(),
          summary: String(summary).trim(),
          tag,
          is_pinned: Boolean(isPinned),
          is_active: true,
        })
        .select('*')
        .single();
      await logAdminAction({
        admin: auth.admin,
        action: 'ANNOUNCEMENT_CREATED',
        targetType: 'Announcement',
        targetId: ann.id,
        summary: `Published announcement "${ann.title}"`,
        req: c.req.raw,
      });
      return c.json({ success: true, message: 'Announcement published.', announcement: serializeAnnouncement(ann) }, 201);
    }

    let targetUserId: number | null = null;
    if (String(targetMobile).trim()) {
      const { data: u } = await sb
        .from('users')
        .select('id')
        .eq('mobile_number', String(targetMobile).trim())
        .eq('role', 'user')
        .maybeSingle();
      if (!u) return c.json({ success: false, message: 'Target mobile user not found.' }, 404);
      targetUserId = Number(u.id);
    }

    const { data: alert } = await sb
      .from('user_notifications')
      .insert({
        title: String(title).trim(),
        message: String(summary).trim(),
        type: mode === 'promo' ? 'promo' : 'alert',
        target_user_id: targetUserId,
        created_by: Number(auth.admin.id),
      })
      .select('*')
      .single();

    await logAdminAction({
      admin: auth.admin,
      action: 'NOTIFICATION_SENT',
      targetType: 'UserNotification',
      targetId: alert.id,
      summary: `Sent ${alert.type} "${alert.title}" (${targetUserId ? 'targeted user' : 'all users'})`,
      req: c.req.raw,
    });

    return c.json({ success: true, message: 'Notification sent.', notification: serializeUserNotification(alert) }, 201);
  });

  app.put('/admin/notifications/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Announcement not found.' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const cleanTitle = String(body.title || '').trim();
    const cleanSummary = String(body.summary || '').trim();
    if (!cleanTitle || !cleanSummary) {
      return c.json({ success: false, message: 'Title and message are required.' }, 400);
    }
    const allowedTags = ['Update', 'New Property', 'Payout', 'Security'];
    const safeTag = allowedTags.includes(body.tag) ? body.tag : 'Update';

    const sb = getSupabaseAdmin();
    const updates: Record<string, any> = {
      title: cleanTitle,
      summary: cleanSummary,
      tag: safeTag,
    };
    if (body.isPinned !== undefined) updates.is_pinned = Boolean(body.isPinned);
    if (body.isActive !== undefined) updates.is_active = Boolean(body.isActive);

    const { data: ann } = await sb.from('announcements').update(updates).eq('id', id).select('*').maybeSingle();
    if (!ann) return c.json({ success: false, message: 'Announcement not found.' }, 404);

    await logAdminAction({
      admin: auth.admin,
      action: 'ANNOUNCEMENT_UPDATED',
      targetType: 'Announcement',
      targetId: id,
      summary: `Updated announcement "${ann.title}"`,
      req: c.req.raw,
    });
    return c.json({ success: true, message: 'Announcement updated.', announcement: serializeAnnouncement(ann) });
  });

  app.patch('/admin/notifications/:id/toggle', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Announcement not found.' }, 404);
    const sb = getSupabaseAdmin();
    const { data: existing } = await sb.from('announcements').select('*').eq('id', id).maybeSingle();
    if (!existing) return c.json({ success: false, message: 'Announcement not found.' }, 404);
    const { data: ann } = await sb
      .from('announcements')
      .update({ is_active: !existing.is_active })
      .eq('id', id)
      .select('*')
      .single();
    return c.json({ success: true, announcement: serializeAnnouncement(ann) });
  });

  app.delete('/admin/notifications/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const id = parseNumericId(c.req.param('id'));
    if (!id) return c.json({ success: false, message: 'Announcement not found.' }, 404);
    const sb = getSupabaseAdmin();
    const { data: ann } = await sb.from('announcements').delete().eq('id', id).select('*').maybeSingle();
    if (!ann) return c.json({ success: false, message: 'Announcement not found.' }, 404);

    await logAdminAction({
      admin: auth.admin,
      action: 'ANNOUNCEMENT_DELETED',
      targetType: 'Announcement',
      targetId: id,
      summary: `Deleted announcement "${ann.title}"`,
      req: c.req.raw,
    });
    return c.json({ success: true, message: 'Announcement deleted.' });
  });

  // ---------------- CSV EXPORT ----------------
  app.get('/admin/reports/export', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const type = c.req.query('type') || 'transactions';
    const sb = getSupabaseAdmin();

    let headers: string[] = [];
    let rows: unknown[][] = [];

    if (type === 'users') {
      const { data: list } = await sb
        .from('users')
        .select('*')
        .eq('role', 'user')
        .order('created_at', { ascending: false })
        .limit(500);
      headers = [
        'FullName',
        'MobileNumber',
        'Status',
        'KYCStatus',
        'WalletBalance',
        'TotalDeposited',
        'TotalInvested',
        'TotalEarnings',
        'TotalWithdrawn',
        'CreatedAt',
      ];
      rows = (list || []).map((u) => [
        u.full_name,
        u.mobile_number,
        u.status,
        u.kyc?.status || 'unverified',
        u.wallet_balance,
        u.total_deposited,
        u.total_invested,
        u.total_earnings,
        u.total_withdrawn,
        u.created_at,
      ]);
    } else if (type === 'withdrawals') {
      const { data: list } = await sb
        .from('withdrawals')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      const uMap = await fetchUsersMap((list || []).map((w) => w.user_id));
      headers = ['ReferenceCode', 'User', 'Mobile', 'Amount', 'NetAmount', 'Bank', 'IFSC', 'Status', 'CreatedAt'];
      rows = (list || []).map((w) => {
        const u = uMap.get(Number(w.user_id));
        return [
          w.reference_code,
          u?.full_name || '',
          u?.mobile_number || '',
          w.amount,
          w.net_amount,
          w.bank_snapshot?.bankName || '',
          w.bank_snapshot?.ifscCode || '',
          w.status,
          w.created_at,
        ];
      });
    } else if (type === 'investments') {
      const { data: list } = await sb
        .from('investments')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      const uMap = await fetchUsersMap((list || []).map((i) => i.user_id));
      headers = [
        'PlanName',
        'User',
        'Mobile',
        'InvestedAmount',
        'DurationDays',
        'YieldCredited',
        'Status',
        'StartDate',
        'MaturityDate',
      ];
      rows = (list || []).map((i) => {
        const u = uMap.get(Number(i.user_id));
        return [
          i.plan_snapshot?.name || '',
          u?.full_name || '',
          u?.mobile_number || '',
          i.invested_amount,
          i.plan_snapshot?.durationDays || 0,
          i.total_yield_credited || 0,
          i.status,
          i.start_date,
          i.maturity_date,
        ];
      });
    } else if (type === 'commissions') {
      const { data: list } = await sb
        .from('commissions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      const uMap = await fetchUsersMap(
        (list || []).flatMap((cm) => [cm.beneficiary_user_id, cm.source_user_id])
      );
      headers = [
        'Beneficiary',
        'BeneficiaryMobile',
        'ReferralName',
        'PlanName',
        'PurchaseAmount',
        'Level',
        'RatePercent',
        'CommissionAmount',
        'Status',
        'CreatedAt',
      ];
      rows = (list || []).map((cm) => {
        const b = uMap.get(Number(cm.beneficiary_user_id));
        const s = uMap.get(Number(cm.source_user_id));
        return [
          b?.full_name || '',
          b?.mobile_number || '',
          cm.referral_name || s?.full_name || '',
          cm.plan_name,
          cm.purchase_amount,
          cm.level,
          cm.rate_percent,
          cm.commission_amount,
          cm.status,
          cm.created_at,
        ];
      });
    } else if (type === 'referrals') {
      const { data: list } = await sb
        .from('referrals')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      const uMap = await fetchUsersMap((list || []).flatMap((r) => [r.referrer_id, r.referred_user_id]));
      headers = [
        'Referrer',
        'ReferrerCode',
        'ReferredUser',
        'ReferredMobile',
        'Status',
        'PlanName',
        'PurchaseAmount',
        'QualifiedAt',
        'RegisteredAt',
      ];
      rows = (list || []).map((r) => {
        const ref = uMap.get(Number(r.referrer_id));
        const red = uMap.get(Number(r.referred_user_id));
        return [
          ref?.full_name || '',
          r.referral_code_used,
          r.referred_name || red?.full_name || '',
          r.referred_mobile_masked || '',
          r.status,
          r.qualifying_plan_name || '',
          r.purchase_amount || 0,
          r.qualified_at || '',
          r.created_at,
        ];
      });
    } else if (type === 'manual_payments' || type === 'bank_collections') {
      const { data: list } = await sb
        .from('manual_payments')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(2000);
      headers = [
        'Bank Name',
        'Transaction ID',
        'User ID',
        'Payment Amount',
        'UTR',
        'Submission Date',
        'Verification Date',
        'Payment Status',
      ];
      rows = (list || []).map((r) => [
        r.bank_name ? `${r.bank_display_name || ''} (${r.bank_name})`.trim() : r.bank_display_name || '',
        r.transaction_id,
        r.user_id,
        r.amount,
        r.utr_number,
        r.created_at,
        r.verified_at || '',
        r.status,
      ]);
    } else {
      const { data: list } = await sb
        .from('transactions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      const uMap = await fetchUsersMap((list || []).map((t) => t.user_id));
      headers = [
        'Type',
        'Direction',
        'User',
        'Mobile',
        'Amount',
        'BalanceAfter',
        'Status',
        'Title',
        'ReferenceId',
        'CreatedAt',
      ];
      rows = (list || []).map((t) => {
        const u = uMap.get(Number(t.user_id));
        return [
          t.type,
          t.direction,
          u?.full_name || '',
          u?.mobile_number || '',
          t.amount,
          t.balance_after,
          t.status,
          t.title,
          t.reference_id,
          t.created_at,
        ];
      });
    }

    const csv = [
      headers.map(escapeCsv).join(','),
      ...rows.map((r) => r.map(escapeCsv).join(',')),
    ].join('\n');

    await logAdminAction({
      admin: auth.admin,
      action: 'CSV_REPORT_EXPORTED',
      targetType: 'Report',
      summary: `Exported ${type} CSV report (${rows.length} rows)`,
      req: c.req.raw,
    });

    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="propvault_${type}_report.csv"`,
        'Access-Control-Allow-Origin': '*',
      },
    });
  });

  // ---------------- ADMIN USER & DATA CLEANUP ----------------
  app.delete('/admin/users/:id', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;
    const userId = parseNumericId(c.req.param('id'));
    if (!userId) return c.json({ success: false, message: 'User account not found.' }, 404);

    const body = await c.req.json().catch(() => ({}));
    const password = String(body.password || '');
    if (!password || !comparePasswordSync(password, auth.admin.password_hash)) {
      return c.json({ success: false, message: 'Incorrect administrator password.' }, 401);
    }

    const sb = getSupabaseAdmin();
    const { data: target } = await sb.from('users').select('*').eq('id', userId).maybeSingle();
    if (!target) return c.json({ success: false, message: 'User account not found.' }, 404);
    if (target.role === 'admin') {
      return c.json({ success: false, message: 'Administrator accounts cannot be deleted.' }, 403);
    }

    const [{ data: convRows }, { data: wdProofs }, { data: userInvs }, { data: mpProofs }] = await Promise.all([
      sb.from('chat_conversations').select('id').eq('user_id', userId),
      sb.from('withdrawals').select('payment_proof_url').eq('user_id', userId),
      sb.from('investments').select('plan_id').eq('user_id', userId),
      sb.from('manual_payments').select('screenshot_path').eq('user_id', userId),
    ]);

    const convIds = (convRows || []).map((r) => Number(r.id)).filter(Boolean);
    let chatImgs: string[] = [];
    if (convIds.length > 0) {
      const { data: msgsWithImg } = await sb
        .from('chat_messages')
        .select('image_url')
        .in('conversation_id', convIds)
        .neq('image_url', '');
      chatImgs = (msgsWithImg || []).map((m) => m.image_url).filter(Boolean);
    }
    const proofUrls = (wdProofs || []).map((w) => w.payment_proof_url).filter(Boolean);
    await deleteStorageObjectsByUrls([...chatImgs, ...proofUrls]);
    const screenshotKeys = (mpProofs || []).map((m) => m.screenshot_path).filter(Boolean);
    if (screenshotKeys.length > 0) {
      await sb.storage.from('payment-screenshots').remove(screenshotKeys).catch(() => {});
    }

    const mustDelete = async (promise: PromiseLike<{ error: any }>, label: string) => {
      const { error } = await promise;
      if (error) {
        throw new Error(`Could not clear ${label}: ${error.message || 'database constraint error'}`);
      }
    };

    try {
      if (convIds.length > 0) {
        await mustDelete(sb.from('chat_messages').delete().in('conversation_id', convIds), 'chat messages');
      }
      await mustDelete(sb.from('chat_messages').delete().eq('sender_id', userId), 'user chat messages');
      await mustDelete(sb.from('chat_conversations').delete().eq('user_id', userId), 'chat conversations');
      await mustDelete(sb.from('user_notifications').delete().eq('target_user_id', userId), 'notifications');
      await mustDelete(sb.from('bonus_ledger').delete().eq('user_id', userId), 'bonus ledger');
      await mustDelete(
        sb.from('commissions').delete().or(`beneficiary_user_id.eq.${userId},source_user_id.eq.${userId}`),
        'commissions'
      );
      await mustDelete(
        sb.from('referral_commissions').delete().or(`beneficiary_user_id.eq.${userId},source_user_id.eq.${userId}`),
        'referral commissions'
      );
      await mustDelete(
        sb.from('referrals').delete().or(`referrer_id.eq.${userId},referred_user_id.eq.${userId}`),
        'referrals'
      );
      await mustDelete(sb.from('scratch_cards').delete().eq('user_id', userId), 'scratch cards');
      await mustDelete(sb.from('withdrawals').delete().eq('user_id', userId), 'withdrawals');
      await mustDelete(sb.from('bank_accounts').delete().eq('user_id', userId), 'bank accounts');
      await mustDelete(sb.from('deposits').delete().eq('user_id', userId), 'deposits');
      await mustDelete(sb.from('manual_payments').delete().eq('user_id', userId), 'manual payments');
      await mustDelete(sb.from('upi_payment_intents').delete().eq('user_id', userId), 'payment intents');
      await mustDelete(sb.from('recharge_orders').delete().eq('user_id', userId), 'recharge orders');

      const planCounts = new Map<number, number>();
      for (const inv of userInvs || []) {
        const pid = Number(inv.plan_id);
        if (pid) planCounts.set(pid, (planCounts.get(pid) || 0) + 1);
      }
      if (planCounts.size > 0) {
        const { data: plans } = await sb
          .from('property_plans')
          .select('id, units_sold')
          .in('id', Array.from(planCounts.keys()));
        for (const p of plans || []) {
          const dec = planCounts.get(Number(p.id)) || 0;
          await sb
            .from('property_plans')
            .update({ units_sold: Math.max(0, Number(p.units_sold || 0) - dec) })
            .eq('id', p.id);
        }
      }

      await mustDelete(sb.from('investments').delete().eq('user_id', userId), 'investments');
      await mustDelete(sb.from('transactions').delete().eq('user_id', userId), 'transactions');

      const { data: downlines } = await sb
        .from('users')
        .select('id, referred_by, referral_path')
        .or(`referred_by.eq.${userId},referral_path.cs.{${userId}}`);
      for (const dl of downlines || []) {
        const nextPath = Array.isArray(dl.referral_path)
          ? dl.referral_path.map(Number).filter((x) => x !== userId)
          : [];
        await sb
          .from('users')
          .update({
            referred_by: Number(dl.referred_by) === userId ? null : dl.referred_by,
            referral_path: nextPath,
          })
          .eq('id', dl.id);
      }

      await mustDelete(sb.from('users').delete().eq('id', userId).neq('role', 'admin'), 'user account');
    } catch (err: any) {
      return c.json({ success: false, message: err?.message || 'Failed to delete user cleanly.' }, 500);
    }

    await logAdminAction({
      admin: auth.admin,
      action: 'USER_DELETED',
      targetType: 'User',
      targetId: userId,
      summary: `Deleted user ${target.full_name} (+91 ${target.mobile_number}) and all associated records`,
      req: c.req.raw,
    });

    return c.json({
      success: true,
      message: `Deleted ${target.full_name} (+91 ${target.mobile_number}) and all associated transactions.`,
    });
  });

  app.post('/admin/settings/reset-user-data', async (c) => {
    const auth = await requireAdmin(c);
    if (auth.error) return auth.error;

    const body = await c.req.json().catch(() => ({}));
    const confirmationText = String(body.confirmationText || '').trim();
    const password = String(body.password || '');

    if (confirmationText !== 'DELETE ALL USER DATA') {
      return c.json(
        { success: false, message: 'Type DELETE ALL USER DATA exactly to confirm reset.' },
        400
      );
    }
    if (!password || !comparePasswordSync(password, auth.admin.password_hash)) {
      return c.json({ success: false, message: 'Incorrect administrator password.' }, 401);
    }

    const sb = getSupabaseAdmin();
    const { count: deletedUsersCount } = await sb
      .from('users')
      .select('id', { count: 'exact', head: true })
      .neq('role', 'admin');

    const mustClear = async (promise: PromiseLike<{ error: any }>, label: string) => {
      const { error } = await promise;
      if (error) {
        throw new Error(`Could not clear ${label}: ${error.message || 'database constraint error'}`);
      }
    };

    try {
      await mustClear(sb.from('chat_messages').delete().gt('id', 0), 'chat messages');
      await mustClear(sb.from('chat_conversations').delete().gt('id', 0), 'chat conversations');
      await mustClear(sb.from('user_notifications').delete().gt('id', 0), 'notifications');
      await mustClear(sb.from('admin_audit_logs').delete().gt('id', 0), 'audit logs');
      await mustClear(sb.from('bonus_ledger').delete().gt('id', 0), 'bonus ledger');
      await mustClear(sb.from('commissions').delete().gt('id', 0), 'commissions');
      await mustClear(sb.from('referral_commissions').delete().gt('id', 0), 'referral commissions');
      await mustClear(sb.from('referrals').delete().gt('id', 0), 'referrals');
      await mustClear(sb.from('scratch_cards').delete().gt('id', 0), 'scratch cards');
      await mustClear(sb.from('withdrawals').delete().gt('id', 0), 'withdrawals');
      await mustClear(sb.from('bank_accounts').delete().gt('id', 0), 'bank accounts');
      await mustClear(sb.from('deposits').delete().gt('id', 0), 'deposits');
      await mustClear(sb.from('payment_audit_logs').delete().gt('id', 0), 'payment audit logs');
      await mustClear(sb.from('manual_payments').delete().gt('id', 0), 'manual payments');
      await mustClear(sb.from('upi_payment_intents').delete().gt('id', 0), 'payment intents');
      await mustClear(sb.from('recharge_orders').delete().gt('id', 0), 'recharge orders');
      await mustClear(sb.from('investments').delete().gt('id', 0), 'investments');
      await mustClear(sb.from('transactions').delete().gt('id', 0), 'transactions');
      await mustClear(sb.from('users').delete().neq('role', 'admin'), 'user accounts');

      await mustClear(
        sb
          .from('users')
          .update({
            wallet_balance: 0,
            bonus_balance: 0,
            cleared_commission_balance: 0,
            pending_commission_balance: 0,
            successful_referrals_count: 0,
            total_deposited: 0,
            total_withdrawn: 0,
            total_invested: 0,
            total_earnings: 0,
            total_referral_commission: 0,
          })
          .eq('role', 'admin'),
        'admin counters'
      );

      await mustClear(sb.from('property_plans').update({ units_sold: 0 }).gt('id', 0), 'plan unit counters');
      await mustClear(
        sb.from('platform_configs').update({ withdrawal_counter: 0 }).eq('key', 'default'),
        'withdrawal counter'
      );

      await clearStorageBuckets(['chat-images', 'withdrawal-proofs', 'payment-screenshots']);
    } catch (err: any) {
      return c.json({ success: false, message: err?.message || 'Reset failed midway.' }, 500);
    }

    return c.json({
      success: true,
      message: `All user accounts (${Number(deletedUsersCount || 0)}), transactions, investments, withdrawals, chats, and storage proofs have been cleared.`,
      deletedUsers: Number(deletedUsersCount || 0),
    });
  });
}
