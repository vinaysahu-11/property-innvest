const express = require('express');
const walletController = require('../controllers/walletController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);
router.get('/', walletController.getWalletSummary);
router.get('/transactions', walletController.getTransactions);
router.get('/bonus-ledger', walletController.getBonusLedger);
router.get('/deposits', walletController.getDeposits);

module.exports = router;
