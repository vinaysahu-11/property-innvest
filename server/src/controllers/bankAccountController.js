const BankAccount = require('../models/BankAccount');
const User = require('../models/User');

function maskAccountNumber(acc = '') {
  const str = String(acc);
  const last4 = str.slice(-4);
  return {
    masked: `${'*'.repeat(Math.max(4, str.length - 4))}${last4}`,
    last4,
  };
}

function serializeBankAccount(doc) {
  return {
    id: doc._id,
    _id: doc._id,
    accountCode: doc.accountCode,
    accountHolderName: doc.accountHolderName,
    bankName: doc.bankName,
    accountNumberMasked: doc.accountNumberMasked,
    accountNumberLast4: doc.accountNumberLast4,
    ifscCode: doc.ifscCode,
    upiId: doc.upiId || '',
    isLocked: true,
    createdAt: doc.createdAt,
  };
}

/**
 * Safely bridges any legacy User.bankDetails into a locked BankAccount document
 * without altering or deleting existing user records.
 */
async function ensureLegacyBankMigrated(user) {
  const existingCount = await BankAccount.countDocuments({ userId: user._id });
  if (existingCount > 0) return;

  const legacy = user.bankDetails;
  if (legacy?.accountNumber && legacy?.ifscCode && legacy?.accountHolderName && legacy?.bankName) {
    const { masked, last4 } = maskAccountNumber(legacy.accountNumber);
    const accountCode = `BNK${String(user._id).slice(-4).toUpperCase()}${last4}`;
    try {
      await BankAccount.create({
        userId: user._id,
        accountCode,
        accountHolderName: legacy.accountHolderName,
        bankName: legacy.bankName,
        accountNumber: legacy.accountNumber,
        accountNumberMasked: masked,
        accountNumberLast4: last4,
        ifscCode: legacy.ifscCode,
        upiId: legacy.upiId || '',
        isLocked: true,
      });
    } catch (err) {
      if (err.code !== 11000) console.error('[Bank Migration]', err.message);
    }
  }
}

exports.listBankAccounts = async (req, res, next) => {
  try {
    await ensureLegacyBankMigrated(req.user);
    const accounts = await BankAccount.find({ userId: req.user._id }).sort({ createdAt: -1 });
    return res.json({
      success: true,
      bankAccounts: accounts.map(serializeBankAccount),
    });
  } catch (err) {
    next(err);
  }
};

exports.addBankAccount = async (req, res, next) => {
  try {
    const { accountHolderName, bankName, accountNumber, confirmAccountNumber, ifscCode, upiId } =
      req.body;

    if (!accountHolderName || String(accountHolderName).trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Account holder name is required.' });
    }
    if (!bankName || String(bankName).trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Bank name is required.' });
    }

    const cleanAcc = String(accountNumber || '').replace(/\s+/g, '');
    const cleanConfirm = String(confirmAccountNumber || '').replace(/\s+/g, '');
    if (!/^\d{8,18}$/.test(cleanAcc)) {
      return res
        .status(400)
        .json({ success: false, message: 'Enter a valid 8–18 digit bank account number.' });
    }
    if (cleanAcc !== cleanConfirm) {
      return res.status(400).json({
        success: false,
        message: 'Account Number and Confirm Account Number do not match.',
      });
    }

    const cleanIfsc = String(ifscCode || '').trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid 11-character IFSC code (e.g. HDFC0001234).',
      });
    }

    const duplicate = await BankAccount.findOne({
      userId: req.user._id,
      accountNumber: cleanAcc,
      ifscCode: cleanIfsc,
    });
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: 'This bank account is already saved to your profile.',
      });
    }

    const { masked, last4 } = maskAccountNumber(cleanAcc);
    const accountCode = `BNK${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 89)}`;

    const created = await BankAccount.create({
      userId: req.user._id,
      accountCode,
      accountHolderName: String(accountHolderName).trim(),
      bankName: String(bankName).trim(),
      accountNumber: cleanAcc,
      accountNumberMasked: masked,
      accountNumberLast4: last4,
      ifscCode: cleanIfsc,
      upiId: String(upiId || '').trim(),
      isLocked: true,
    });

    if (!req.user.bankDetails?.accountNumber) {
      await User.findByIdAndUpdate(req.user._id, {
        $set: {
          bankDetails: {
            accountHolderName: created.accountHolderName,
            accountNumber: cleanAcc,
            ifscCode: created.ifscCode,
            bankName: created.bankName,
            upiId: created.upiId,
            updatedAt: new Date(),
          },
        },
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Bank account added and locked securely.',
      bankAccount: serializeBankAccount(created),
    });
  } catch (err) {
    next(err);
  }
};

exports.rejectBankModification = (_req, res) => {
  return res.status(403).json({
    success: false,
    message: 'Saved bank accounts are permanently locked and cannot be edited or deleted. Add a new bank account instead.',
  });
};

exports.ensureLegacyBankMigrated = ensureLegacyBankMigrated;
exports.serializeBankAccount = serializeBankAccount;
