const Razorpay = require('razorpay');
const RechargeOrder = require('../../models/RechargeOrder');
const Deposit = require('../../models/Deposit');
const Withdrawal = require('../../models/Withdrawal');
const BankAccount = require('../../models/BankAccount');
const User = require('../../models/User');
const Transaction = require('../../models/Transaction');
const UserNotification = require('../../models/UserNotification');
const { hasConfiguredRazorpayKeys } = require('../rechargeController');
const { STATUS_LABELS, formatWithdrawalForAdmin } = require('../withdrawalController');
const { processReferralDepositCommission } = require('../../utils/referralUtils');
const { logAdminAction } = require('../../utils/auditLogger');

exports.listRecharges = async (req, res, next) => {
  try {
    const { status = 'all', search = '' } = req.query;
    const filter = {};
    if (['created', 'paid', 'failed'].includes(status)) {
      filter.status = status;
    }

    let orders = await RechargeOrder.find(filter)
      .populate('userId', 'fullName mobileNumber')
      .sort({ createdAt: -1 })
      .limit(150);

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      orders = orders.filter(
        (o) =>
          o.razorpayOrderId?.toLowerCase().includes(q) ||
          o.razorpayPaymentId?.toLowerCase().includes(q) ||
          o.receipt?.toLowerCase().includes(q) ||
          o.userId?.fullName?.toLowerCase().includes(q) ||
          o.userId?.mobileNumber?.includes(q)
      );
    }

    return res.json({ success: true, recharges: orders });
  } catch (err) {
    next(err);
  }
};

/**
 * Queries Razorpay Orders/Payments API directly from the server to reconcile
 * an unverified 'created' recharge order safely and atomically.
 */
exports.verifyRechargeWithRazorpay = async (req, res, next) => {
  try {
    if (!hasConfiguredRazorpayKeys()) {
      return res.status(503).json({
        success: false,
        message: 'Razorpay credentials are not configured on the server.',
      });
    }

    const orderDoc = await RechargeOrder.findById(req.params.id);
    if (!orderDoc) {
      return res.status(404).json({ success: false, message: 'Recharge order not found.' });
    }
    if (orderDoc.status === 'paid') {
      return res.status(409).json({ success: false, message: 'Order is already verified and credited.' });
    }

    const rzp = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });

    const paymentsResp = await rzp.orders.fetchPayments(orderDoc.razorpayOrderId);
    const capturedPayment = (paymentsResp?.items || []).find((p) => p.status === 'captured');

    if (!capturedPayment) {
      return res.status(400).json({
        success: false,
        message: 'No captured payment found on Razorpay for this order yet.',
      });
    }

    const existingPaymentDup = await RechargeOrder.findOne({ razorpayPaymentId: capturedPayment.id });
    if (existingPaymentDup) {
      return res.status(409).json({ success: false, message: 'Duplicate payment ID detected.' });
    }

    const updatedOrder = await RechargeOrder.findOneAndUpdate(
      { _id: orderDoc._id, status: 'created' },
      {
        $set: {
          status: 'paid',
          razorpayPaymentId: capturedPayment.id,
          verifiedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!updatedOrder) {
      return res.status(409).json({ success: false, message: 'Order state changed concurrently.' });
    }

    const updatedUser = await User.findByIdAndUpdate(
      updatedOrder.userId,
      {
        $inc: {
          walletBalance: updatedOrder.amount,
          totalDeposited: updatedOrder.amount,
        },
      },
      { new: true }
    );

    const depositDoc = await Deposit.findOneAndUpdate(
      { razorpayPaymentId: capturedPayment.id },
      {
        $setOnInsert: {
          userId: updatedOrder.userId,
          rechargeOrderId: updatedOrder._id,
          razorpayOrderId: updatedOrder.razorpayOrderId,
          razorpayPaymentId: capturedPayment.id,
          amount: updatedOrder.amount,
          transactionFee: updatedOrder.transactionFee || 0,
          gstAmount: updatedOrder.gstAmount || 0,
          payableAmount: updatedOrder.payableAmount || updatedOrder.amount,
          paymentMethod: 'razorpay',
          status: 'verified',
          verifiedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );

    await processReferralDepositCommission({ depositor: updatedUser, deposit: depositDoc });

    await Transaction.create({
      userId: updatedOrder.userId,
      type: 'recharge',
      direction: 'credit',
      amount: updatedOrder.amount,
      balanceAfter: updatedUser.walletBalance,
      status: 'completed',
      title: 'Wallet Recharge (Admin Razorpay Reconcile)',
      description: `Razorpay payment ${capturedPayment.id} verified server-side`,
      referenceId: capturedPayment.id,
      meta: {
        razorpayOrderId: updatedOrder.razorpayOrderId,
        razorpayPaymentId: capturedPayment.id,
        reconciledByAdmin: req.admin._id,
      },
    });

    await logAdminAction({
      req,
      action: 'RECHARGE_VERIFIED_WITH_RAZORPAY',
      targetType: 'RechargeOrder',
      targetId: updatedOrder._id,
      summary: `Server-verified Razorpay payment ${capturedPayment.id} for ₹${updatedOrder.amount}`,
    });

    return res.json({
      success: true,
      message: `Verified Razorpay payment ${capturedPayment.id} and credited ₹${updatedOrder.amount}.`,
      recharge: updatedOrder,
    });
  } catch (err) {
    next(err);
  }
};

exports.listUserBankAccounts = async (req, res, next) => {
  try {
    const { search = '' } = req.query;
    let accounts = await BankAccount.find()
      .populate('userId', 'fullName mobileNumber status')
      .sort({ createdAt: -1 })
      .limit(200);

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      accounts = accounts.filter(
        (a) =>
          a.accountCode?.toLowerCase().includes(q) ||
          a.bankName?.toLowerCase().includes(q) ||
          a.ifscCode?.toLowerCase().includes(q) ||
          a.accountHolderName?.toLowerCase().includes(q) ||
          a.userId?.fullName?.toLowerCase().includes(q) ||
          a.userId?.mobileNumber?.includes(q)
      );
    }

    return res.json({ success: true, bankAccounts: accounts });
  } catch (err) {
    next(err);
  }
};

exports.getUserBankHistory = async (req, res, next) => {
  try {
    const [accounts, withdrawals] = await Promise.all([
      BankAccount.find({ userId: req.params.userId }).sort({ createdAt: -1 }),
      Withdrawal.find({ userId: req.params.userId }).sort({ createdAt: -1 }).limit(50),
    ]);

    return res.json({
      success: true,
      bankAccounts: accounts,
      withdrawals: withdrawals.map(formatWithdrawalForAdmin),
    });
  } catch (err) {
    next(err);
  }
};

exports.uploadWithdrawalProof = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No payment proof file uploaded.' });
  }
  return res.status(201).json({
    success: true,
    url: `/uploads/proofs/${req.file.filename}`,
    fileName: req.file.originalname,
  });
};

exports.listWithdrawals = async (req, res, next) => {
  try {
    const { status = 'all', search = '' } = req.query;
    const filter = {};
    if (status === 'awaiting') {
      filter.status = 'approved';
    } else if (['pending', 'processing', 'approved', 'paid', 'rejected'].includes(status)) {
      filter.status = status;
    }

    let withdrawals = await Withdrawal.find(filter)
      .populate('userId', 'fullName mobileNumber')
      .sort({ createdAt: -1 })
      .limit(150);

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      withdrawals = withdrawals.filter(
        (w) =>
          w.requestId?.toLowerCase().includes(q) ||
          w.referenceCode?.toLowerCase().includes(q) ||
          w.utrNumber?.toLowerCase().includes(q) ||
          w.userId?.fullName?.toLowerCase().includes(q) ||
          w.userId?.mobileNumber?.includes(q)
      );
    }

    return res.json({
      success: true,
      withdrawals: withdrawals.map(formatWithdrawalForAdmin),
    });
  } catch (err) {
    next(err);
  }
};

exports.approveWithdrawal = async (req, res, next) => {
  try {
    const { remarks } = req.body;
    const now = new Date();
    const note = remarks || 'Approved by admin';

    const updated = await Withdrawal.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ['pending', 'processing'] } },
      {
        $set: {
          status: 'approved',
          approvedAt: now,
          remarks: note,
        },
        $push: {
          statusTimeline: {
            status: 'approved',
            label: STATUS_LABELS.approved,
            note,
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        success: false,
        message: 'Withdrawal request not found or no longer pending.',
      });
    }

    await UserNotification.create({
      title: `Withdrawal ${updated.requestId || updated.referenceCode} Approved`,
      message: `Your withdrawal of ₹${updated.amount.toLocaleString('en-IN')} has been approved.`,
      type: 'alert',
      targetUserId: updated.userId,
      createdBy: req.admin._id,
    });

    await logAdminAction({
      req,
      action: 'WITHDRAWAL_APPROVED_AWAITING_PAYMENT',
      targetType: 'Withdrawal',
      targetId: updated._id,
      summary: `Approved withdrawal ${updated.requestId || updated.referenceCode} (₹${updated.amount}) — awaiting manual transfer`,
      details: { amount: updated.amount, netAmount: updated.netAmount },
    });

    return res.json({
      success: true,
      message: `Withdrawal ${updated.requestId || updated.referenceCode} approved (awaiting manual transfer).`,
      withdrawal: formatWithdrawalForAdmin(updated),
    });
  } catch (err) {
    next(err);
  }
};

exports.markWithdrawalPaid = async (req, res, next) => {
  try {
    const { utrNumber, transferDate, paymentProofUrl = '', remarks = '' } = req.body;
    const cleanUtr = String(utrNumber || '').trim();
    if (cleanUtr.length < 4) {
      return res.status(400).json({
        success: false,
        message: 'Valid UTR / Bank Transaction Reference is required before marking as Paid.',
      });
    }

    const parsedDate = transferDate ? new Date(transferDate) : new Date();
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Valid transfer date is required.' });
    }

    const now = new Date();
    const note =
      remarks || `Bank transfer completed · UTR ${cleanUtr} on ${parsedDate.toLocaleDateString('en-IN')}`;

    const updated = await Withdrawal.findOneAndUpdate(
      { _id: req.params.id, status: 'approved' },
      {
        $set: {
          status: 'paid',
          utrNumber: cleanUtr,
          transferDate: parsedDate,
          paymentProofUrl: String(paymentProofUrl || '').trim(),
          paidAt: now,
          processedAt: now,
          remarks: note,
        },
        $push: {
          statusTimeline: {
            status: 'paid',
            label: STATUS_LABELS.paid,
            note,
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        success: false,
        message: 'Only approved withdrawals awaiting payment can be marked as Paid.',
      });
    }

    await Transaction.findOneAndUpdate(
      { referenceId: updated.referenceCode, userId: updated.userId },
      {
        $set: {
          status: 'completed',
          description: `Bank transfer completed · UTR ${cleanUtr} · A/C ${updated.bankSnapshot?.accountNumberMasked}`,
        },
      }
    );

    await UserNotification.create({
      title: `Withdrawal ${updated.requestId || updated.referenceCode} Paid`,
      message: `Bank transfer of ₹${updated.netAmount.toLocaleString('en-IN')} completed (UTR: ${cleanUtr}).`,
      type: 'alert',
      targetUserId: updated.userId,
      createdBy: req.admin._id,
    });

    await logAdminAction({
      req,
      action: 'WITHDRAWAL_MARKED_PAID',
      targetType: 'Withdrawal',
      targetId: updated._id,
      summary: `Marked withdrawal ${updated.requestId || updated.referenceCode} PAID (UTR: ${cleanUtr})`,
      details: { utrNumber: cleanUtr, transferDate: parsedDate, paymentProofUrl },
    });

    return res.json({
      success: true,
      message: `Withdrawal ${updated.requestId || updated.referenceCode} marked as Paid – Transfer Completed.`,
      withdrawal: formatWithdrawalForAdmin(updated),
    });
  } catch (err) {
    next(err);
  }
};

exports.rejectWithdrawal = async (req, res, next) => {
  try {
    const { remarks } = req.body;
    const now = new Date();
    const note = remarks || 'Rejected by administrator — reserved amount refunded to wallet';

    const updated = await Withdrawal.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ['pending', 'processing', 'approved'] } },
      {
        $set: {
          status: 'rejected',
          remarks: note,
          processedAt: now,
        },
        $push: {
          statusTimeline: {
            status: 'rejected',
            label: STATUS_LABELS.rejected,
            note,
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        success: false,
        message: 'Withdrawal request not found or already finalized.',
      });
    }

    // Refund reserved wallet balance atomically on rejection
    const updatedUser = await User.findByIdAndUpdate(
      updated.userId,
      {
        $inc: {
          walletBalance: updated.amount,
          totalWithdrawn: -updated.amount,
        },
      },
      { new: true }
    );

    await Transaction.findOneAndUpdate(
      { referenceId: updated.referenceCode, userId: updated.userId },
      { $set: { status: 'reversed' } }
    );

    await Transaction.create({
      userId: updated.userId,
      type: 'withdrawal_refund',
      direction: 'credit',
      amount: updated.amount,
      balanceAfter: updatedUser ? updatedUser.walletBalance : 0,
      status: 'completed',
      title: `Withdrawal Refund (${updated.requestId || updated.referenceCode})`,
      description: updated.remarks,
      referenceId: updated.referenceCode,
      meta: { withdrawalId: updated._id },
    });

    await UserNotification.create({
      title: `Withdrawal ${updated.requestId || updated.referenceCode} Rejected`,
      message: `₹${updated.amount.toLocaleString('en-IN')} was refunded to your wallet. Note: ${note}`,
      type: 'alert',
      targetUserId: updated.userId,
      createdBy: req.admin._id,
    });

    await logAdminAction({
      req,
      action: 'WITHDRAWAL_REJECTED',
      targetType: 'Withdrawal',
      targetId: updated._id,
      summary: `Rejected withdrawal ${updated.requestId || updated.referenceCode} and refunded ₹${updated.amount}`,
      details: { remarks: note },
    });

    return res.json({
      success: true,
      message: `Withdrawal ${updated.requestId || updated.referenceCode} rejected and ₹${updated.amount} refunded.`,
      withdrawal: formatWithdrawalForAdmin(updated),
    });
  } catch (err) {
    next(err);
  }
};
