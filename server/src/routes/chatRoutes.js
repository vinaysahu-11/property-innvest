const express = require('express');
const chatController = require('../controllers/chatController');
const { protect } = require('../middleware/auth');
const { uploadChatImage } = require('../middleware/upload');

const router = express.Router();

router.use(protect);
router.get('/conversations', chatController.listMyConversations);
router.post('/conversations', chatController.createConversation);
router.get('/conversations/:id/messages', chatController.getUserConversationMessages);
router.post('/conversations/:id/messages', chatController.sendUserMessage);
router.post('/upload', uploadChatImage.single('image'), chatController.uploadChatImageAsset);

module.exports = router;
