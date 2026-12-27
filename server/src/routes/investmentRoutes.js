const express = require('express');
const investmentController = require('../controllers/investmentController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);
router.get('/', investmentController.listMyInvestments);
router.post('/', investmentController.createInvestment);
router.post('/:id/claim-yield', investmentController.claimYield);

module.exports = router;
