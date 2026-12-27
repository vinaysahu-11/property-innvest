const express = require('express');
const userController = require('../controllers/userController');
const bankAccountController = require('../controllers/bankAccountController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);
router.get('/profile', userController.getProfile);
router.put('/profile', userController.updateProfile);
router.get('/bank-accounts', bankAccountController.listBankAccounts);
router.post('/bank-accounts', bankAccountController.addBankAccount);
router.put('/bank-accounts/:id', bankAccountController.rejectBankModification);
router.patch('/bank-accounts/:id', bankAccountController.rejectBankModification);
router.delete('/bank-accounts/:id', bankAccountController.rejectBankModification);
router.put('/bank-details', bankAccountController.rejectBankModification);
router.put('/change-password', userController.changePassword);
router.put('/change-recovery-pin', userController.changeRecoveryPin);
router.get('/notifications', userController.getUserNotifications);

module.exports = router;
