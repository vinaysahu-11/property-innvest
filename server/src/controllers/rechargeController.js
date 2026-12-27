const crypto = require('crypto');
const Razorpay = require('razorpay');
const RechargeOrder = require('../models/RechargeOrder');
const Deposit = require('../models/Deposit');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const businessRules = require('../config/businessRules');
const { getPlatformRules } = require('../utils/eligibilityUtils');
const { processReferralDepositCommission } = require('../utils/referralUtils');

function hasConfiguredRazorpayKeys() {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
  const isPlaceholder =
    !keyId ||
    !keySecret ||
    keyId.includes('replace_with') ||
    keySecret.includes('replace_with');
  return !isPlaceholder;
}

function getRazorpayClient() {
  if (!hasConfiguredRazorpayKeys()) {
    const err = new Error(
      'Razorpay API credentials are not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server/.env.'
    );
    err.statusCode = 503;
    err.code = 'RAZORPAY_NOT_CONFIGURED';
    throw err;
  }

  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
}

/**
 * Gross-up calculation so after Razorpay deducts 2% fee on the gross payment
 * plus 18% GST on that fee, the net settlement equals `baseAmount` (e.g. ₹25,000 -> ₹25,604.27 paid).
 */
function calculateRechargeFees(baseAmount) {
  const feePercent = businessRules.RECHARGE.FEE_PERCENT ?? 2;
  const gstPercent = businessRules.RECHARGE.GST_ON_FEE_PERCENT ?? 18;
  const effectiveRate = (feePercent / 100) * (1 + gstPercent / 100);

  const basePaise = Math.round(Number(baseAmount) * 100);
  if (basePaise <= 0 || effectiveRate <= 0) {
    return {
      amount: basePaise / 100,
      feePercent,
      gstPercent,
      transactionFee: 0,
      gstAmount: 0,
      totalFee: 0,
      payableAmount: basePaise / 100,
      payablePaise: basePaise,
      netSettlementAmount: basePaise / 100,
    };
  }

  let payablePaise = Math.ceil(basePaise / (1 - effectiveRate));
  const computeDeductions = (grossP) => {
    const feeP = Math.round((grossP * feePercent) / 100);
    const gstP = Math.round((feeP * gstPercent) / 100);
    return { feeP, gstP, totalFeeP: feeP + gstP };
  };

  let { feeP, gstP, totalFeeP } = computeDeductions(payablePaise);
  while (payablePaise - totalFeeP < basePaise) {
    payablePaise += 1;
    ({ feeP, gstP, totalFeeP } = computeDeductions(payablePaise));
  }

  const netPaise = payablePaise - totalFeeP;

  return {
    amount: basePaise / 100,
    feePercent,
    gstPercent,
    transactionFee: feeP / 100,
    gstAmount: gstP / 100,
    totalFee: totalFeeP / 100,
    payableAmount: payablePaise / 100,
    payablePaise,
    netSettlementAmount: netPaise / 100,
  };
}

/**
 * Pure helper to verify Razorpay payment signature using constant-time comparison.
 */
function verifyRazorpaySignature({ orderId, paymentId, signature, secret }) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(String(signature), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

exports.getRechargeConfig = async (req, res, next) => {
  try {
    const platformRules = await getPlatformRules();
    const minDeposit = platformRules.minDepositAmount || businessRules.RECHARGE.MIN_AMOUNT;
    return res.json({
      success: true,
      razorpayConfigured: hasConfiguredRazorpayKeys(),
      keyId: hasConfiguredRazorpayKeys() ? process.env.RAZORPAY_KEY_ID : null,
      rules: {
        ...businessRules.RECHARGE,
        MIN_AMOUNT: minDeposit,
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.createOrder = async (req, res, next) => {
  try {
    const amount = Number(req.body.amount);
    const platformRules = await getPlatformRules();
    const MIN_AMOUNT = platformRules.minDepositAmount || businessRules.RECHARGE.MIN_AMOUNT;
    const { MAX_AMOUNT, CURRENCY } = businessRules.RECHARGE;

    if (!Number.isFinite(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
      return res.status(400).json({
        success: false,
        code: 'MIN_DEPOSIT_REQUIRED',
        message: `Minimum deposit is ₹${MIN_AMOUNT.toLocaleString('en-IN')}. Recharge amount must be between ₹${MIN_AMOUNT.toLocaleString('en-IN')} and ₹${MAX_AMOUNT.toLocaleString('en-IN')}.`,
      });
    }

    const roundedAmount = Math.round(amount);
    const breakdown = calculateRechargeFees(roundedAmount);
    const razorpay = getRazorpayClient();

    const receipt = `pv_${String(req.user._id).slice(-6)}_${Date.now()}`;
    const order = await razorpay.orders.create({
      amount: breakdown.payablePaise, // base wallet credit + 2% domestic fee + 18% GST on fee
      currency: CURRENCY,
      receipt,
      notes: {
        userId: String(req.user._id),
        mobileNumber: req.user.mobileNumber,
        walletCreditAmount: String(breakdown.amount),
        transactionFee: String(breakdown.transactionFee),
        gstAmount: String(breakdown.gstAmount),
      },
    });

    const rechargeDoc = await RechargeOrder.create({
      userId: req.user._id,
      amount: breakdown.amount,
      transactionFee: breakdown.transactionFee,
      gstAmount: breakdown.gstAmount,
      totalFee: breakdown.totalFee,
      payableAmount: breakdown.payableAmount,
      currency: CURRENCY,
      razorpayOrderId: order.id,
      receipt,
      status: 'created',
    });

    return res.status(201).json({
      success: true,
      order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
        receipt: order.receipt,
      },
      breakdown,
      rechargeRecordId: rechargeDoc._id,
      keyId: process.env.RAZORPAY_KEY_ID,
      prefill: {
        name: req.user.fullName,
        contact: `+91${req.user.mobileNumber}`,
        email: `investor.${req.user.mobileNumber}@propvault.in`,
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.verifyPayment = async (req, res, next) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Incomplete Razorpay payment verification payload.',
      });
    }

    if (!hasConfiguredRazorpayKeys()) {
      return res.status(503).json({
        success: false,
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'Razorpay credentials are not configured on the server.',
      });
    }

    const isSignatureValid = verifyRazorpaySignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
      secret: process.env.RAZORPAY_KEY_SECRET,
    });

    if (!isSignatureValid) {
      await RechargeOrder.findOneAndUpdate(
        { razorpayOrderId: razorpay_order_id, userId: req.user._id, status: 'created' },
        { $set: { status: 'failed', failureReason: 'Invalid Razorpay signature' } }
      );
      return res.status(400).json({
        success: false,
        message: 'Payment signature verification failed. Wallet was not credited.',
      });
    }

    // Prevent duplicate payment processing using atomic state transition created -> paid
    const existingAlreadyPaid = await RechargeOrder.findOne({
      $or: [
        { razorpayOrderId: razorpay_order_id, status: 'paid' },
        { razorpayPaymentId: razorpay_payment_id },
      ],
    });

    if (existingAlreadyPaid) {
      return res.status(409).json({
        success: false,
        message: 'This payment has already been processed.',
      });
    }

    const verifiedOrder = await RechargeOrder.findOneAndUpdate(
      {
        razorpayOrderId: razorpay_order_id,
        userId: req.user._id,
        status: 'created',
      },
      {
        $set: {
          status: 'paid',
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          verifiedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!verifiedOrder) {
      return res.status(404).json({
        success: false,
        message: 'Pending recharge order not found or already finalized.',
      });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      {
        $inc: {
          walletBalance: verifiedOrder.amount,
          totalDeposited: verifiedOrder.amount,
        },
      },
      { new: true }
    );

    const depositDoc = await Deposit.findOneAndUpdate(
      { razorpayPaymentId: razorpay_payment_id },
      {
        $setOnInsert: {
          userId: req.user._id,
          rechargeOrderId: verifiedOrder._id,
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
          amount: verifiedOrder.amount,
          transactionFee: verifiedOrder.transactionFee || 0,
          gstAmount: verifiedOrder.gstAmount || 0,
          payableAmount: verifiedOrder.payableAmount || verifiedOrder.amount,
          paymentMethod: 'razorpay',
          status: 'verified',
          verifiedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );

    await processReferralDepositCommission({ depositor: updatedUser, deposit: depositDoc });

    await Transaction.create({
      userId: req.user._id,
      type: 'recharge',
      direction: 'credit',
      amount: verifiedOrder.amount,
      balanceAfter: updatedUser.walletBalance,
      status: 'completed',
      title: 'Wallet Recharge (Razorpay)',
      description: verifiedOrder.payableAmount
        ? `Payment ${razorpay_payment_id} · Paid ₹${verifiedOrder.payableAmount.toFixed(2)} (incl. ₹${verifiedOrder.transactionFee.toFixed(2)} fee + ₹${verifiedOrder.gstAmount.toFixed(2)} GST)`
        : `Verified payment ${razorpay_payment_id}`,
      referenceId: razorpay_payment_id,
      meta: {
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        transactionFee: verifiedOrder.transactionFee || 0,
        gstAmount: verifiedOrder.gstAmount || 0,
        payableAmount: verifiedOrder.payableAmount || verifiedOrder.amount,
      },
    });

    return res.json({
      success: true,
      message: `₹${verifiedOrder.amount.toLocaleString('en-IN')} added to your wallet.`,
      walletBalance: updatedUser.walletBalance,
      order: verifiedOrder,
    });
  } catch (err) {
    next(err);
  }
};

exports.listRechargeHistory = async (req, res, next) => {
  try {
    const orders = await RechargeOrder.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50);
    return res.json({ success: true, orders });
  } catch (err) {
    next(err);
  }
};

exports.verifyRazorpaySignature = verifyRazorpaySignature;
exports.hasConfiguredRazorpayKeys = hasConfiguredRazorpayKeys;
exports.calculateRechargeFees = calculateRechargeFees;
