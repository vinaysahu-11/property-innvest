const express = require('express');
const { requireAdmin } = require('../middleware/auth');
const { upload, uploadChatImage, uploadWithdrawalProof } = require('../middleware/upload');

const adminAuthController = require('../controllers/admin/adminAuthController');
const adminDashboardController = require('../controllers/admin/adminDashboardController');
const adminUserController = require('../controllers/admin/adminUserController');
const adminPropertyController = require('../controllers/admin/adminPropertyController');
const adminPlanController = require('../controllers/admin/adminPlanController');
const adminFinanceController = require('../controllers/admin/adminFinanceController');
const adminOperationsController = require('../controllers/admin/adminOperationsController');
const chatController = require('../controllers/chatController');

const router = express.Router();

// Public Admin Auth Login
router.post('/auth/login', adminAuthController.login);

// Strictly protected Admin endpoints
router.use(requireAdmin);

router.get('/auth/me', adminAuthController.getMe);
router.put('/settings/profile', adminAuthController.updateProfile);
router.put('/settings/change-password', adminAuthController.changePassword);
router.get('/settings/audit-logs', adminAuthController.getAuditLogs);

router.get('/dashboard', adminDashboardController.getDashboardStats);

router.get('/users', adminUserController.listUsers);
router.get('/users/:id', adminUserController.getUserDetails);
router.patch('/users/:id/status', adminUserController.updateUserStatus);
router.patch('/users/:id/eligibility', adminUserController.updateUserEligibility);

router.get('/properties', adminPropertyController.listProperties);
router.post('/properties/upload', upload.single('file'), adminPropertyController.uploadPropertyAsset);
router.post('/properties', adminPropertyController.createProperty);
router.put('/properties/:id', adminPropertyController.updateProperty);
router.patch('/properties/:id/archive', adminPropertyController.toggleArchiveProperty);

router.get('/plans', adminPlanController.listPlans);
router.post('/plans', adminPlanController.createPlan);
router.put('/plans/:id', adminPlanController.updatePlan);
router.patch('/plans/:id/toggle', adminPlanController.togglePlanStatus);
router.get('/investments', adminPlanController.listAllInvestments);

router.get('/recharges', adminFinanceController.listRecharges);
router.post('/recharges/:id/verify-razorpay', adminFinanceController.verifyRechargeWithRazorpay);

router.get('/banks', adminFinanceController.listUserBankAccounts);
router.get('/banks/user/:userId', adminFinanceController.getUserBankHistory);

router.get('/withdrawals', adminFinanceController.listWithdrawals);
router.post('/withdrawals/upload-proof', uploadWithdrawalProof.single('file'), adminFinanceController.uploadWithdrawalProof);
router.patch('/withdrawals/:id/approve', adminFinanceController.approveWithdrawal);
router.patch('/withdrawals/:id/mark-paid', adminFinanceController.markWithdrawalPaid);
router.patch('/withdrawals/:id/reject', adminFinanceController.rejectWithdrawal);

router.get('/chat/conversations', chatController.adminListConversations);
router.get('/chat/conversations/:id/messages', chatController.adminGetConversationMessages);
router.post('/chat/conversations/:id/messages', chatController.adminSendMessage);
router.patch('/chat/conversations/:id/status', chatController.adminUpdateConversationStatus);
router.post('/chat/upload', uploadChatImage.single('image'), chatController.uploadChatImageAsset);

router.get('/referrals', adminOperationsController.getReferralAnalytics);
router.put('/referrals/rules', adminOperationsController.updateReferralRules);
router.get('/commissions', adminOperationsController.listCommissions);
router.patch('/commissions/:id/approve', adminOperationsController.approveCommission);
router.patch('/commissions/:id/reject', adminOperationsController.rejectCommission);

router.get('/kyc', adminOperationsController.listKycApplications);
router.patch('/kyc/:userId/review', adminOperationsController.reviewKyc);

router.get('/scratch-cards', adminOperationsController.listAdminScratchCards);
router.post('/scratch-cards', adminOperationsController.createAdminScratchCampaign);
router.put('/scratch-cards/config', adminOperationsController.updateScratchSettings);

router.get('/notifications', adminOperationsController.listNotifications);
router.post('/notifications', adminOperationsController.createNotification);
router.put('/notifications/:id', adminOperationsController.updateAnnouncement);
router.patch('/notifications/:id/toggle', adminOperationsController.toggleAnnouncement);
router.delete('/notifications/:id', adminOperationsController.deleteAnnouncement);

router.get('/reports/export', adminOperationsController.exportCsvReport);

module.exports = router;
