const express = require('express');
const withdrawalController = require('../controllers/withdrawalController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);
router.get('/config', withdrawalController.getWithdrawalConfig);
router.get('/eligibility', withdrawalController.getWithdrawalEligibility);
router.get('/', withdrawalController.listWithdrawals);
router.post('/', withdrawalController.createWithdrawal);

module.exports = router;
