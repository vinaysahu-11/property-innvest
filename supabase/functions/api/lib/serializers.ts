import { maskMobileNumber, computeYieldState, buildUpiDeepLinks } from './pureLogic.mjs';
import { getPublicQrImageUrl } from './storage.ts';

export const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  processing: 'Pending',
  approved: 'Approved – Awaiting Manual Payment',
  paid: 'Paid – Transfer Completed',
  rejected: 'Rejected',
};

export const USER_STATUS_LABELS: Record<string, string> = {
  ...STATUS_LABELS,
  approved: 'Approved',
};

export function sanitizeUserWithdrawalNote(text?: string | null): string {
  if (!text) return text || '';
  let cleaned = String(text);
  cleaned = cleaned.replace(
    /Approved(?:\s+by\s+admin)?\s*[—–-]\s*awaiting manual (?:bank )?transfer/gi,
    'Approved'
  );
  cleaned = cleaned.replace(/Manual (bank )?transfer completed/gi, 'Bank transfer completed');
  cleaned = cleaned.replace(/\bmanual\b\s*/gi, '');
  return cleaned.replace(/\s{2,}/g, ' ').trim();
}

export function serializeUser(row: Record<string, any>) {
  const id = String(row.id);
  return {
    _id: id,
    id,
    fullName: row.full_name,
    mobileNumber: row.mobile_number,
    maskedMobile: maskMobileNumber(row.mobile_number),
    referralCode: row.referral_code,
    referredBy: row.referred_by_user
      ? {
          _id: String(row.referred_by_user.id),
          id: String(row.referred_by_user.id),
          fullName: row.referred_by_user.full_name,
          mobileNumber: row.referred_by_user.mobile_number,
          referralCode: row.referred_by_user.referral_code,
        }
      : row.referred_by
      ? String(row.referred_by)
      : null,
    walletBalance: Number(row.wallet_balance || 0),
    bonusBalance: Number(row.bonus_balance || 0),
    clearedCommissionBalance: Number(row.cleared_commission_balance || 0),
    pendingCommissionBalance: Number(row.pending_commission_balance || 0),
    successfulReferralsCount: Number(row.successful_referrals_count || 0),
    referralTargetOverride:
      row.referral_target_override === null || row.referral_target_override === undefined
        ? null
        : Number(row.referral_target_override),
    totalDeposited: Number(row.total_deposited || 0),
    totalWithdrawn: Number(row.total_withdrawn || 0),
    totalInvested: Number(row.total_invested || 0),
    totalEarnings: Number(row.total_earnings || 0),
    totalReferralCommission: Number(row.total_referral_commission || 0),
    bankDetails: row.bank_details || {},
    kyc: row.kyc || { status: 'unverified' },
    role: row.role || 'user',
    username: row.username || undefined,
    status: row.status || 'active',
    isSpecialAccount: Boolean(row.is_special_account),
    specialAccountEnabledAt: row.special_account_enabled_at || null,
    specialAccountNote: row.special_account_note || '',
    unrestrictedDeposit:
      Boolean(row.unrestricted_deposit) && String(row.mobile_number || '') === '9770850156',
    customMinDeposit:
      String(row.mobile_number || '') === '9770850156' &&
      row.custom_min_deposit !== null &&
      row.custom_min_deposit !== undefined
        ? Number(row.custom_min_deposit)
        : null,
    lastScratchCardDate: row.last_scratch_card_date || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeAdmin(row: Record<string, any>) {
  const id = String(row.id);
  return {
    _id: id,
    id,
    fullName: row.full_name,
    username: row.username || 'admin',
    mobileNumber: row.mobile_number,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function serializeProperty(row: Record<string, any>) {
  const id = String(row.id);
  return {
    _id: id,
    id,
    name: row.name,
    location: row.location,
    description: row.description || '',
    category: row.category || 'Residential',
    price: Number(row.price || 0),
    imageUrl: row.image_url || '/images/properties/smart-villa.jpg',
    documents: Array.isArray(row.documents) ? row.documents : [],
    availabilityStatus: row.availability_status || 'available',
    totalUnits: Number(row.total_units || 500),
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializePlan(row: Record<string, any>) {
  const id = String(row.id);
  const investmentAmount = Number(row.investment_amount || 0);
  const durationDays = Number(row.duration_days || 1);
  const expectedDailyReturn = Number(row.expected_daily_return || 0);
  const expectedTotalReturn = Number(row.expected_total_return || expectedDailyReturn * durationDays);
  const projectedAnnualYieldPercent =
    row.projected_annual_yield_percent !== null && row.projected_annual_yield_percent !== undefined
      ? Number(row.projected_annual_yield_percent)
      : investmentAmount > 0 && durationDays > 0
      ? Number((((expectedTotalReturn - investmentAmount) / investmentAmount) * (365 / durationDays) * 100).toFixed(1))
      : 0;
  return {
    _id: id,
    id,
    code: row.code,
    name: row.name,
    subtitle: row.subtitle || 'Configured Property Investment Plan',
    category: row.category || 'Residential',
    badgeText: row.badge_text || 'PROPERTY',
    location: row.location,
    imageUrl: row.image_url || '/images/properties/smart-villa.jpg',
    propertyId: row.property_id ? String(row.property_id) : null,
    investmentAmount,
    minInvestment: Number(row.min_investment ?? investmentAmount),
    maxInvestment: Number(row.max_investment ?? investmentAmount * 10),
    durationDays,
    expectedDailyReturn,
    expectedTotalReturn,
    projectedAnnualYieldPercent,
    payoutFrequency: row.payout_frequency || 'Credited on cycle completion',
    riskRating: row.risk_rating || 'Moderate',
    totalUnitsAvailable: Number(row.total_units_available || 500),
    unitsSold: Number(row.units_sold || 0),
    isFeatured: Boolean(row.is_featured),
    isActive: row.is_active !== false,
    isArchived: Boolean(row.is_archived),
    documents: Array.isArray(row.documents) ? row.documents : [],
    highlights: Array.isArray(row.highlights) ? row.highlights : [],
    propertyOverview: row.property_overview || '',
    legalDisclosure: row.legal_disclosure || '',
    sortOrder: Number(row.sort_order ?? 10),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeInvestment(row: Record<string, any>) {
  const id = String(row.id);
  const userObj = row.user || null;
  const serialized = {
    _id: id,
    id,
    userId: userObj
      ? {
          _id: String(userObj.id),
          id: String(userObj.id),
          fullName: userObj.full_name,
          mobileNumber: userObj.mobile_number,
        }
      : String(row.user_id),
    planId: row.plan_id ? String(row.plan_id) : null,
    planSnapshot: row.plan_snapshot || {},
    investedAmount: Number(row.invested_amount || 0),
    startDate: row.start_date,
    maturityDate: row.maturity_date,
    status: row.status || 'active',
    daysCredited: Number(row.days_credited || 0),
    totalYieldCredited: Number(row.total_yield_credited || 0),
    lastCreditedAt: row.last_credited_at || null,
    maturedAt: row.matured_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  return {
    ...serialized,
    yieldState: computeYieldState(serialized),
  };
}

export function serializeBankAccount(row: Record<string, any>, includeUser = false) {
  const id = String(row.id);
  const userObj = row.user || null;
  return {
    _id: id,
    id,
    userId:
      includeUser && userObj
        ? {
            _id: String(userObj.id),
            id: String(userObj.id),
            fullName: userObj.full_name,
            mobileNumber: userObj.mobile_number,
            status: userObj.status,
          }
        : String(row.user_id),
    accountCode: row.account_code,
    accountHolderName: row.account_holder_name,
    bankName: row.bank_name,
    accountNumberMasked: row.account_number_masked,
    accountNumberLast4: row.account_number_last4,
    ifscCode: row.ifsc_code,
    upiId: row.upi_id || '',
    isLocked: row.is_locked !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeWithdrawal(
  row: Record<string, any>,
  { forUser = false }: { forUser?: boolean } = {}
) {
  const id = String(row.id);
  const labels = forUser ? USER_STATUS_LABELS : STATUS_LABELS;
  const rawTimeline = Array.isArray(row.status_timeline) ? row.status_timeline : [];
  const statusTimeline = forUser
    ? rawTimeline.map((step: any) => ({
        ...step,
        label: step.status === 'approved' ? labels.approved : step.label,
        note: sanitizeUserWithdrawalNote(step.note),
      }))
    : rawTimeline;

  const userObj = row.user || null;
  const remarks = forUser && row.remarks ? sanitizeUserWithdrawalNote(row.remarks) : row.remarks || '';
  return {
    _id: id,
    id,
    userId:
      !forUser && userObj
        ? {
            _id: String(userObj.id),
            id: String(userObj.id),
            fullName: userObj.full_name,
            mobileNumber: userObj.mobile_number,
          }
        : String(row.user_id),
    bankAccountId: row.bank_account_id ? String(row.bank_account_id) : null,
    amount: Number(row.amount || 0),
    feeAmount: Number(row.fee_amount || 0),
    netAmount: Number(row.net_amount || row.amount || 0),
    bankSnapshot: row.bank_snapshot || {},
    status: row.status,
    requestId: row.request_id || row.reference_code,
    referenceCode: row.reference_code,
    utrNumber: row.utr_number || '',
    transferDate: row.transfer_date || null,
    paymentProofUrl: row.payment_proof_url || '',
    approvedAt: row.approved_at || null,
    paidAt: row.paid_at || null,
    processedAt: row.processed_at || null,
    remarks,
    statusLabel: labels[row.status] || row.status,
    statusTimeline,
    eligibilitySnapshot: row.eligibility_snapshot || {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeRechargeOrder(row: Record<string, any>, includeUser = false) {
  const id = String(row.id);
  const userObj = row.user || null;
  return {
    _id: id,
    id,
    userId:
      includeUser && userObj
        ? {
            _id: String(userObj.id),
            id: String(userObj.id),
            fullName: userObj.full_name,
            mobileNumber: userObj.mobile_number,
          }
        : String(row.user_id),
    amount: Number(row.amount || 0),
    transactionFee: Number(row.transaction_fee || 0),
    gstAmount: Number(row.gst_amount || 0),
    totalFee: Number(row.total_fee || 0),
    payableAmount: Number(row.payable_amount || row.amount || 0),
    currency: row.currency || 'INR',
    razorpayOrderId: row.razorpay_order_id,
    razorpayPaymentId: row.razorpay_payment_id || '',
    receipt: row.receipt || '',
    status: row.status,
    verifiedAt: row.verified_at || null,
    failureReason: row.failure_reason || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeDeposit(row: Record<string, any>) {
  const id = String(row.id);
  return {
    _id: id,
    id,
    userId: String(row.user_id),
    rechargeOrderId: row.recharge_order_id ? String(row.recharge_order_id) : null,
    manualPaymentId: row.manual_payment_id ? String(row.manual_payment_id) : null,
    razorpayOrderId: row.razorpay_order_id || '',
    razorpayPaymentId: row.razorpay_payment_id || '',
    utrNumber: row.utr_number || '',
    bankAccountId: row.bank_account_id ? String(row.bank_account_id) : null,
    bankName: row.bank_name || '',
    receivingUpiId: row.receiving_upi_id || '',
    amount: Number(row.amount || 0),
    transactionFee: Number(row.transaction_fee || 0),
    gstAmount: Number(row.gst_amount || 0),
    payableAmount: Number(row.payable_amount || row.amount || 0),
    paymentMethod: row.payment_method || 'manual_upi',
    status: row.status || 'verified',
    verifiedAt: row.verified_at || null,
    createdAt: row.created_at,
  };
}

export function serializeUpiBank(
  row: Record<string, any>,
  { activeBankId = null, stats = null }: { activeBankId?: string | number | null; stats?: any } = {}
) {
  const id = String(row.id);
  const isActive = Boolean(activeBankId && String(activeBankId) === id);
  const isConfigured = Boolean(
    String(row.bank_name || '').trim() &&
      String(row.account_holder || '').trim() &&
      String(row.upi_id || '').trim()
  );
  return {
    _id: id,
    id,
    slotNumber: Number(row.slot_number),
    displayName: row.display_name || `Bank ${row.slot_number}`,
    bankName: row.bank_name || '',
    accountHolder: row.account_holder || '',
    upiId: row.upi_id || '',
    qrImagePath: row.qr_image_path || '',
    qrImageUrl: getPublicQrImageUrl(row.qr_image_path || ''),
    isEnabled: Boolean(row.is_enabled),
    isActive,
    isConfigured,
    ...(stats ? { stats } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializePaymentIntent(row: Record<string, any>) {
  const id = String(row.id);
  const amount = Number(row.amount || 0);
  const upiLinks = buildUpiDeepLinks({
    upiId: row.receiving_upi_id || '',
    accountHolder: row.account_holder || row.bank_name || 'Merchant',
    amount,
    transactionRef: row.request_code || '',
    transactionNote: row.plan_name ? `${row.plan_name}` : `PropVault ${row.request_code || ''}`,
  });
  return {
    _id: id,
    id,
    requestCode: row.request_code,
    userId: String(row.user_id),
    planId: row.plan_id ? String(row.plan_id) : null,
    planName: row.plan_name || '',
    amount,
    bankAccountId: row.bank_account_id ? String(row.bank_account_id) : null,
    slotNumber: Number(row.slot_number || 1),
    bankDisplayName: row.bank_display_name || `Bank ${row.slot_number || 1}`,
    bankName: row.bank_name || '',
    accountHolder: row.account_holder || '',
    receivingUpiId: row.receiving_upi_id || '',
    qrImagePath: row.qr_image_path || '',
    qrImageUrl: getPublicQrImageUrl(row.qr_image_path || ''),
    upiLinks,
    status: row.status || 'initiated',
    manualPaymentId: row.manual_payment_id ? String(row.manual_payment_id) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const MANUAL_PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Payment Pending',
  verified: 'Payment Verified',
  rejected: 'Payment Rejected',
};

export function serializeManualPayment(
  row: Record<string, any>,
  {
    includeUser = false,
    screenshotUrl = '',
    auditLogs = null,
    verifiedByAdmin = null,
  }: {
    includeUser?: boolean;
    screenshotUrl?: string;
    auditLogs?: any[] | null;
    verifiedByAdmin?: Record<string, any> | null;
  } = {}
) {
  const id = String(row.id);
  const userObj = row.user || null;
  const adminObj = verifiedByAdmin || row.verified_by_admin || null;
  return {
    _id: id,
    id,
    transactionId: row.transaction_id,
    intentId: row.intent_id ? String(row.intent_id) : null,
    userId:
      includeUser && userObj
        ? {
            _id: String(userObj.id),
            id: String(userObj.id),
            fullName: userObj.full_name,
            mobileNumber: userObj.mobile_number,
          }
        : String(row.user_id),
    userNumericId: String(row.user_id),
    planId: row.plan_id ? String(row.plan_id) : null,
    planName: row.plan_name || '',
    amount: Number(row.amount || 0),
    bankAccountId: row.bank_account_id ? String(row.bank_account_id) : null,
    slotNumber: Number(row.slot_number || 1),
    bankDisplayName: row.bank_display_name || `Bank ${row.slot_number || 1}`,
    bankName: row.bank_name || '',
    accountHolder: row.account_holder || '',
    receivingUpiId: row.receiving_upi_id || '',
    qrImageUrl: getPublicQrImageUrl(row.qr_image_path || ''),
    utrNumber: row.utr_number || '',
    screenshotPath: row.screenshot_path || '',
    screenshotUrl: screenshotUrl || '',
    status: row.status || 'pending',
    statusLabel: MANUAL_PAYMENT_STATUS_LABELS[row.status] || row.status,
    verifiedBy: adminObj
      ? {
          id: String(adminObj.id),
          fullName: adminObj.full_name,
          username: adminObj.username || adminObj.mobile_number,
        }
      : row.verified_by
      ? String(row.verified_by)
      : null,
    verifiedAt: row.verified_at || null,
    rejectionReason: row.rejection_reason || '',
    adminNote: row.admin_note || '',
    depositId: row.deposit_id ? String(row.deposit_id) : null,
    investmentId: row.investment_id ? String(row.investment_id) : null,
    ...(auditLogs ? { auditLogs } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializePaymentAuditLog(row: Record<string, any>) {
  const id = String(row.id);
  return {
    _id: id,
    id,
    paymentId: String(row.payment_id),
    adminId: row.admin_id ? String(row.admin_id) : null,
    actorRole: row.actor_role || 'admin',
    action: row.action,
    previousStatus: row.previous_status || '',
    newStatus: row.new_status,
    note: row.note || '',
    metadata: row.metadata || {},
    createdAt: row.created_at,
  };
}

export function serializeTransaction(row: Record<string, any>, includeUser = false) {
  const id = String(row.id);
  const userObj = row.user || null;
  return {
    _id: id,
    id,
    userId:
      includeUser && userObj
        ? {
            _id: String(userObj.id),
            id: String(userObj.id),
            fullName: userObj.full_name,
            mobileNumber: userObj.mobile_number,
          }
        : String(row.user_id),
    type: row.type,
    direction: row.direction,
    amount: Number(row.amount || 0),
    balanceAfter: Number(row.balance_after || 0),
    status: row.status,
    title: row.title,
    description: row.description || '',
    referenceId: row.reference_id || '',
    meta: row.meta || {},
    createdAt: row.created_at,
  };
}

export function serializeBonusLedger(row: Record<string, any>) {
  const id = String(row.id);
  return {
    _id: id,
    id,
    userId: String(row.user_id),
    type: row.type,
    direction: row.direction,
    amount: Number(row.amount || 0),
    balanceAfter: Number(row.balance_after || 0),
    isWithdrawable: Boolean(row.is_withdrawable),
    description: row.description || '',
    referenceId: row.reference_id || '',
    metadata: row.metadata || {},
    createdAt: row.created_at,
  };
}

export function serializeReferral(row: Record<string, any>, populateUsers = false) {
  const id = String(row.id);
  const referrerObj = row.referrer || null;
  const referredObj = row.referred || null;
  return {
    _id: id,
    id,
    referrerId:
      populateUsers && referrerObj
        ? {
            _id: String(referrerObj.id),
            id: String(referrerObj.id),
            fullName: referrerObj.full_name,
            mobileNumber: referrerObj.mobile_number,
            referralCode: referrerObj.referral_code,
          }
        : String(row.referrer_id),
    referredUserId:
      populateUsers && referredObj
        ? {
            _id: String(referredObj.id),
            id: String(referredObj.id),
            fullName: referredObj.full_name,
            mobileNumber: referredObj.mobile_number,
            totalDeposited: Number(referredObj.total_deposited || 0),
            totalInvested: Number(referredObj.total_invested || 0),
            createdAt: referredObj.created_at,
          }
        : String(row.referred_user_id),
    referredName: row.referred_name || referredObj?.full_name || 'Investor',
    referredMobileMasked: row.referred_mobile_masked || '',
    referralCodeUsed: row.referral_code_used || '',
    level: Number(row.level || 1),
    status: row.status || 'registered',
    qualifyingInvestmentId: row.qualifying_investment_id ? String(row.qualifying_investment_id) : null,
    qualifyingDepositId: row.qualifying_deposit_id ? String(row.qualifying_deposit_id) : null,
    qualifyingPlanName: row.qualifying_plan_name || '',
    purchaseAmount: Number(row.purchase_amount || 0),
    depositAmount: Number(row.deposit_amount || 0),
    qualifiedAt: row.qualified_at || null,
    createdAt: row.created_at,
  };
}

export function serializeCommission(row: Record<string, any>, populateUsers = false) {
  const id = String(row.id);
  const benObj = row.beneficiary || null;
  const srcObj = row.source || null;
  return {
    _id: id,
    id,
    beneficiaryUserId:
      populateUsers && benObj
        ? {
            _id: String(benObj.id),
            id: String(benObj.id),
            fullName: benObj.full_name,
            mobileNumber: benObj.mobile_number,
            referralCode: benObj.referral_code,
          }
        : String(row.beneficiary_user_id),
    sourceUserId:
      populateUsers && srcObj
        ? {
            _id: String(srcObj.id),
            id: String(srcObj.id),
            fullName: srcObj.full_name,
            mobileNumber: srcObj.mobile_number,
          }
        : String(row.source_user_id),
    referralId: row.referral_id ? String(row.referral_id) : null,
    investmentId: row.investment_id ? String(row.investment_id) : null,
    depositId: row.deposit_id ? String(row.deposit_id) : null,
    referralName: row.referral_name || srcObj?.full_name || 'Investor',
    sourceMobileMasked: row.source_mobile_masked || '',
    planName: row.plan_name || '',
    purchaseAmount: Number(row.purchase_amount || 0),
    level: Number(row.level || 1),
    ratePercent: Number(row.rate_percent || 0),
    commissionAmount: Number(row.commission_amount || 0),
    status: row.status || 'pending',
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewedAt: row.reviewed_at || null,
    rejectionReason: row.rejection_reason || '',
    creditedAt: row.credited_at || null,
    createdAt: row.created_at,
  };
}

export function serializeScratchCard(
  row: Record<string, any>,
  { hideUnscratched = false, includeUser = false }: { hideUnscratched?: boolean; includeUser?: boolean } = {}
) {
  const id = String(row.id);
  const isScratched = Boolean(row.is_scratched);
  const userObj = row.user || null;
  return {
    _id: id,
    id,
    userId:
      includeUser && userObj
        ? {
            _id: String(userObj.id),
            id: String(userObj.id),
            fullName: userObj.full_name,
            mobileNumber: userObj.mobile_number,
          }
        : String(row.user_id),
    title: row.title,
    subtitle: row.subtitle || '',
    sourceType: row.source_type,
    campaignName: row.campaign_name || '',
    rewardAmount: hideUnscratched && !isScratched ? null : Number(row.reward_amount || 0),
    isScratched,
    scratchedAt: row.scratched_at || null,
    expiresAt: row.expires_at,
    issueDateKey: row.issue_date_key || '',
    cycleDay: row.cycle_day === null || row.cycle_day === undefined ? null : Number(row.cycle_day),
    createdAt: row.created_at,
  };
}

export function serializeAnnouncement(row: Record<string, any>) {
  const id = String(row.id);
  return {
    _id: id,
    id,
    title: row.title,
    summary: row.summary,
    tag: row.tag || 'Update',
    isPinned: Boolean(row.is_pinned),
    isActive: row.is_active !== false,
    publishedAt: row.published_at || row.created_at,
    createdAt: row.created_at,
  };
}

export function serializeUserNotification(row: Record<string, any>, includeUser = false) {
  const id = String(row.id);
  const userObj = row.user || null;
  return {
    _id: id,
    id,
    title: row.title,
    message: row.message,
    type: row.type || 'alert',
    targetUserId:
      includeUser && userObj
        ? {
            _id: String(userObj.id),
            id: String(userObj.id),
            fullName: userObj.full_name,
            mobileNumber: userObj.mobile_number,
          }
        : row.target_user_id
        ? String(row.target_user_id)
        : null,
    isRead: Boolean(row.is_read),
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

export function serializeChatConversation(row: Record<string, any>, includeUser = false) {
  const id = String(row.id);
  const userObj = row.user || null;
  return {
    _id: id,
    id,
    userId:
      includeUser && userObj
        ? {
            _id: String(userObj.id),
            id: String(userObj.id),
            fullName: userObj.full_name,
            mobileNumber: userObj.mobile_number,
            status: userObj.status,
            walletBalance: Number(userObj.wallet_balance || 0),
            totalInvested: Number(userObj.total_invested || 0),
          }
        : String(row.user_id),
    subject: row.subject || 'Help & Support',
    status: row.status || 'active',
    lastMessageText: row.last_message_text || '',
    lastMessageAt: row.last_message_at || row.created_at,
    unreadByUser: Number(row.unread_by_user || 0),
    unreadByAdmin: Number(row.unread_by_admin || 0),
    resolvedAt: row.resolved_at || null,
    closedAt: row.closed_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializeChatMessage(row: Record<string, any>) {
  const id = String(row.id);
  return {
    _id: id,
    id,
    conversationId: String(row.conversation_id),
    senderId: String(row.sender_id),
    senderRole: row.sender_role,
    messageType: row.message_type || 'text',
    text: row.text || '',
    imageUrl: row.image_url || '',
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
  };
}

export function serializeAuditLog(row: Record<string, any>) {
  const id = String(row.id);
  return {
    _id: id,
    id,
    adminId: row.admin_id ? String(row.admin_id) : null,
    adminIdentifier: row.admin_identifier || '',
    action: row.action,
    targetType: row.target_type || '',
    targetId: row.target_id || '',
    summary: row.summary || '',
    details: row.details || {},
    ipAddress: row.ip_address || '',
    createdAt: row.created_at,
  };
}
