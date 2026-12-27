const express = require('express');
const scratchCardController = require('../controllers/scratchCardController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);
router.get('/', scratchCardController.listScratchCards);
router.post('/claim-daily', scratchCardController.claimDailyCard);
router.post('/:id/reveal', scratchCardController.revealScratchCard);

module.exports = router;
