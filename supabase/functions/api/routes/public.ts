import { Hono } from 'jsr:@hono/hono@^4.7.0';
import { getSupabaseAdmin } from '../lib/db.ts';
import {
  BUSINESS_RULES,
  normalizeMobileNumber,
  isValidMobileNumber,
  maskMobileNumber,
} from '../lib/pureLogic.mjs';
import {
  comparePasswordSync,
  hashPasswordSync,
  logAdminAction,
  parseNumericId,
  signJwt,
} from '../lib/auth.ts';
import { getPlatformRules } from '../lib/eligibility.ts';
import {
  serializeUser,
  serializeAdmin,
  serializePlan,
  serializeAnnouncement,
} from '../lib/serializers.ts';

async function generateUniqueReferralCode(): Promise<string> {
  const sb = getSupabaseAdmin();
  for (let i = 0; i < 12; i += 1) {
    const code = String(Math.floor(10000 + Math.random() * 89999));
    const { data } = await sb.from('users').select('id').eq('referral_code', code).maybeSingle();
    if (!data) return code;
  }
  return `PV${Date.now().toString().slice(-5)}`;
}

function buildPlatformNotice(rules: any) {
  return {
    requiredReferrals: rules.referralTarget.requiredReferrals,
    enforceForWithdrawal: rules.referralTarget.enforceForWithdrawal,
    requireFirstPlanCompletion: rules.referralTarget.requireFirstPlanCompletion,
    minDepositAmount: rules.minDepositAmount,
    eligiblePlanMinAmount: rules.commissionSettings.eligiblePlanMinAmount,
    flatCommissionAmount: rules.commissionSettings.flatCommissionAmount,
    commissionMode: rules.commissionSettings.mode,
    signupBonusRestrictionNote: rules.signupBonus.usageRestrictionNote,
  };
}

export function registerPublicRoutes(app: Hono) {
  app.get('/health', (c) => {
    return c.json({
      success: true,
      status: 'ok',
      service: 'PropVault Property Investment Supabase API',
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/auth/register', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const { fullName, mobileNumber, password, recoveryPin, referralCode: inviteCode } = body;

    const normalizedMobile = normalizeMobileNumber(mobileNumber);
    if (!isValidMobileNumber(normalizedMobile)) {
      return c.json({ success: false, message: 'Please enter a valid 10-digit mobile number.' }, 400);
    }

    if (!password || String(password).length < 6) {
      return c.json({ success: false, message: 'Password must be at least 6 characters long.' }, 400);
    }

    const pinStr = String(recoveryPin || '').trim();
    if (!/^\d{4,6}$/.test(pinStr)) {
      return c.json(
        {
          success: false,
          message: 'Please set a 4 to 6 digit numeric Security Recovery PIN (used if you forget your password).',
        },
        400
      );
    }

    const sb = getSupabaseAdmin();
    const { data: existing } = await sb
      .from('users')
      .select('id')
      .eq('mobile_number', normalizedMobile)
      .maybeSingle();
    if (existing) {
      return c.json({ success: false, message: 'An account with this mobile number already exists.' }, 409);
    }

    let referredBy: number | null = null;
    let referralPath: number[] = [];
    let cleanInviteCode = '';

    if (inviteCode && String(inviteCode).trim()) {
      cleanInviteCode = String(inviteCode).trim().toUpperCase();
      const { data: inviter } = await sb
        .from('users')
        .select('id, mobile_number, referral_path')
        .eq('referral_code', cleanInviteCode)
        .maybeSingle();

      if (!inviter) {
        return c.json(
          { success: false, message: 'Invalid referral code. Leave blank or check with your sponsor.' },
          400
        );
      }
      if (inviter.mobile_number === normalizedMobile) {
        return c.json({ success: false, message: 'Self-referral is not permitted.' }, 400);
      }
      referredBy = Number(inviter.id);
      const existingPath = Array.isArray(inviter.referral_path) ? inviter.referral_path.map(Number) : [];
      referralPath = [referredBy, ...existingPath].slice(0, 3);
    }

    const rules = await getPlatformRules();
    const signupBonusAmount =
      rules.signupBonus.enabled && rules.signupBonus.amount > 0 ? Number(rules.signupBonus.amount) : 0;

    const passwordHash = hashPasswordSync(String(password));
    const recoveryPinHash = hashPasswordSync(pinStr);
    const myReferralCode = await generateUniqueReferralCode();
    const resolvedName =
      fullName && String(fullName).trim()
        ? String(fullName).trim()
        : `Investor ${normalizedMobile.slice(-4)}`;

    const isOwnerUnrestricted = normalizedMobile === '9770850156';
    const { data: createdUser, error: insertErr } = await sb
      .from('users')
      .insert({
        full_name: resolvedName,
        mobile_number: normalizedMobile,
        password_hash: passwordHash,
        recovery_pin_hash: recoveryPinHash,
        referral_code: myReferralCode,
        referred_by: referredBy,
        referral_path: referralPath,
        bonus_balance: signupBonusAmount,
        role: 'user',
        status: 'active',
        unrestricted_deposit: isOwnerUnrestricted,
        custom_min_deposit: isOwnerUnrestricted ? 1 : null,
      })
      .select('*')
      .single();

    if (insertErr || !createdUser) {
      return c.json({ success: false, message: insertErr?.message || 'Unable to register account.' }, 400);
    }

    if (signupBonusAmount > 0) {
      await sb.from('bonus_ledger').insert({
        user_id: createdUser.id,
        type: 'signup_bonus',
        direction: 'credit',
        amount: signupBonusAmount,
        balance_after: signupBonusAmount,
        is_withdrawable: Boolean(rules.signupBonus.withdrawable),
        description: `Promotional ₹${signupBonusAmount} welcome signup bonus`,
        reference_id: `SIGNUP_${createdUser.id}`,
      });
    }

    if (referredBy) {
      await sb.from('referrals').insert({
        referrer_id: referredBy,
        referred_user_id: createdUser.id,
        referred_name: createdUser.full_name,
        referred_mobile_masked: maskMobileNumber(createdUser.mobile_number),
        referral_code_used: cleanInviteCode,
        level: 1,
        status: 'registered',
      });
    }

    const expiresAt = new Date(
      Date.now() + BUSINESS_RULES.SCRATCH_CARD.EXPIRY_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    await sb.from('scratch_cards').insert({
      user_id: createdUser.id,
      title: 'Welcome Investor Bonus',
      subtitle: 'Thank you for joining PropVault Realty. Scratch to claim your welcome card!',
      source_type: 'welcome',
      reward_amount: rules.scratchCardSettings.welcomeBonus ?? BUSINESS_RULES.SCRATCH_CARD.WELCOME_BONUS,
      expires_at: expiresAt,
      issue_date_key: 'welcome',
    });

    const token = await signJwt({ id: String(createdUser.id), role: 'user' });
    return c.json(
      {
        success: true,
        message: 'Account registered successfully.',
        token,
        user: serializeUser(createdUser),
      },
      201
    );
  });

  app.post('/auth/login', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const rawMobile = String(body.mobileNumber || body.identifier || '').trim();
    const password = String(body.password || '');
    const normalizedMobile = normalizeMobileNumber(rawMobile);

    if (!isValidMobileNumber(normalizedMobile) || !password) {
      return c.json(
        {
          success: false,
          message: 'Please enter a valid 10-digit mobile number and your password.',
        },
        400
      );
    }

    const sb = getSupabaseAdmin();
    const { data: user } = await sb
      .from('users')
      .select('*')
      .eq('mobile_number', normalizedMobile)
      .maybeSingle();

    if (!user) {
      return c.json(
        {
          success: false,
          message: 'Incorrect mobile number or password. Please double-check your details and try again.',
        },
        401
      );
    }

    if (user.status === 'suspended') {
      return c.json(
        {
          success: false,
          message: 'This account is currently inactive. Please contact support for assistance.',
        },
        403
      );
    }

    const isMatch = comparePasswordSync(password, user.password_hash);
    if (!isMatch) {
      return c.json(
        {
          success: false,
          message: 'Incorrect mobile number or password. Please double-check your details and try again.',
        },
        401
      );
    }

    if (user.role === 'admin') {
      const token = await signJwt({ id: String(user.id), role: 'admin' });
      await logAdminAction({
        admin: user,
        action: 'ADMIN_LOGIN',
        targetType: 'User',
        targetId: user.id,
        summary: `Administrator ${user.username || user.mobile_number} signed in`,
        req: c.req.raw,
      });

      return c.json({
        success: true,
        message: 'Signed in successfully.',
        token,
        user: serializeUser(user),
        admin: serializeAdmin(user),
      });
    }

    const token = await signJwt({ id: String(user.id), role: 'user' });
    return c.json({
      success: true,
      message: 'Signed in successfully.',
      token,
      user: serializeUser(user),
    });
  });

  app.post('/auth/forgot-password', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const { mobileNumber, recoveryPin, newPassword } = body;
    const normalizedMobile = normalizeMobileNumber(mobileNumber);

    if (!isValidMobileNumber(normalizedMobile)) {
      return c.json({ success: false, message: 'Please enter a valid 10-digit mobile number.' }, 400);
    }

    if (!recoveryPin || !/^\d{4,6}$/.test(String(recoveryPin).trim())) {
      return c.json(
        { success: false, message: 'Please enter your 4 to 6 digit Security Recovery PIN.' },
        400
      );
    }

    if (!newPassword || String(newPassword).length < 6) {
      return c.json(
        { success: false, message: 'New password must be at least 6 characters long.' },
        400
      );
    }

    const sb = getSupabaseAdmin();
    const { data: user } = await sb
      .from('users')
      .select('id, role, recovery_pin_hash')
      .eq('mobile_number', normalizedMobile)
      .maybeSingle();

    if (!user || user.role === 'admin') {
      return c.json({ success: false, message: 'No investor account found for this mobile number.' }, 404);
    }

    const pinValid = comparePasswordSync(String(recoveryPin).trim(), user.recovery_pin_hash);
    if (!pinValid) {
      return c.json({ success: false, message: 'Incorrect Security Recovery PIN.' }, 401);
    }

    await sb
      .from('users')
      .update({ password_hash: hashPasswordSync(String(newPassword)) })
      .eq('id', user.id);

    return c.json({
      success: true,
      message: 'Password updated successfully. You can now sign in with your new password.',
    });
  });

  app.get('/plans', async (c) => {
    const category = c.req.query('category') || 'All';
    const featured = c.req.query('featured') || '';

    const sb = getSupabaseAdmin();
    let query = sb
      .from('property_plans')
      .select('*')
      .eq('is_active', true)
      .eq('is_archived', false)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (category && category !== 'All') {
      query = query.eq('category', category);
    }
    if (featured === 'true') {
      query = query.eq('is_featured', true);
    }

    const [{ data: plans }, rules] = await Promise.all([query, getPlatformRules()]);
    c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    return c.json({
      success: true,
      plans: (plans || []).map(serializePlan),
      platformNotice: buildPlatformNotice(rules),
    });
  });

  app.get('/plans/:id', async (c) => {
    const planId = parseNumericId(c.req.param('id'));
    if (!planId) {
      return c.json({ success: false, message: 'Property investment plan not found.' }, 404);
    }

    const sb = getSupabaseAdmin();
    const [{ data: plan }, rules] = await Promise.all([
      sb.from('property_plans').select('*').eq('id', planId).maybeSingle(),
      getPlatformRules(),
    ]);

    if (!plan || !plan.is_active || plan.is_archived) {
      return c.json({ success: false, message: 'Property investment plan not found.' }, 404);
    }

    c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    return c.json({
      success: true,
      plan: serializePlan(plan),
      platformNotice: buildPlatformNotice(rules),
    });
  });

  app.get('/announcements', async (c) => {
    const sb = getSupabaseAdmin();
    const { data: rows } = await sb
      .from('announcements')
      .select('id, title, summary, tag, is_pinned, is_active, published_at, created_at')
      .eq('is_active', true)
      .order('is_pinned', { ascending: false })
      .order('published_at', { ascending: false })
      .limit(20);

    c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    return c.json({
      success: true,
      announcements: (rows || []).map(serializeAnnouncement),
    });
  });
}
