const express = require('express');
const referralController = require('../controllers/referralController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);
router.get('/', referralController.getReferralOverview);

module.exports = router;
