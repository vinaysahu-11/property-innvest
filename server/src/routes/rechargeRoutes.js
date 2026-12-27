const express = require('express');
const rechargeController = require('../controllers/rechargeController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);
router.get('/config', rechargeController.getRechargeConfig);
router.get('/history', rechargeController.listRechargeHistory);
router.post('/create-order', rechargeController.createOrder);
router.post('/verify', rechargeController.verifyPayment);

module.exports = router;
