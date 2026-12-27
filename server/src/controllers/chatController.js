const ChatConversation = require('../models/ChatConversation');
const ChatMessage = require('../models/ChatMessage');
const { emitChatMessage, emitConversationStatus, getPresenceState } = require('../socket/chatSocket');
const { logAdminAction } = require('../utils/auditLogger');

// ---------------- USER CHAT CONTROLLERS ----------------
exports.listMyConversations = async (req, res, next) => {
  try {
    const conversations = await ChatConversation.find({ userId: req.user._id })
      .sort({ lastMessageAt: -1 })
      .limit(50);

    const unreadCount = conversations.reduce((sum, c) => sum + (c.unreadByUser || 0), 0);

    return res.json({
      success: true,
      conversations,
      unreadCount,
      presence: getPresenceState(),
    });
  } catch (err) {
    next(err);
  }
};

exports.createConversation = async (req, res, next) => {
  try {
    const { subject = 'Help & Support', initialMessage = '' } = req.body;
    const cleanSubject = String(subject || 'Help & Support').trim().slice(0, 120) || 'Help & Support';
    const cleanMsg = String(initialMessage || '').trim();

    const conversation = await ChatConversation.create({
      userId: req.user._id,
      subject: cleanSubject,
      status: 'active',
      lastMessageText: cleanMsg || 'Conversation started',
      lastMessageAt: new Date(),
      unreadByAdmin: cleanMsg ? 1 : 0,
      unreadByUser: 0,
    });

    let firstMessage = null;
    if (cleanMsg) {
      firstMessage = await ChatMessage.create({
        conversationId: conversation._id,
        senderId: req.user._id,
        senderRole: 'user',
        messageType: 'text',
        text: cleanMsg,
      });
      emitChatMessage({ conversation, message: firstMessage });
    }

    return res.status(201).json({
      success: true,
      conversation,
      firstMessage,
    });
  } catch (err) {
    next(err);
  }
};

exports.getUserConversationMessages = async (req, res, next) => {
  try {
    const conv = await ChatConversation.findOne({
      _id: req.params.id,
      userId: req.user._id,
    });
    if (!conv) {
      return res.status(404).json({ success: false, message: 'Conversation not found.' });
    }

    await ChatMessage.updateMany(
      { conversationId: conv._id, senderRole: 'admin', isRead: false },
      { $set: { isRead: true } }
    );
    if (conv.unreadByUser > 0) {
      conv.unreadByUser = 0;
      await conv.save();
    }

    const messages = await ChatMessage.find({ conversationId: conv._id }).sort({ createdAt: 1 }).limit(300);

    return res.json({
      success: true,
      conversation: conv,
      messages,
      presence: getPresenceState(),
    });
  } catch (err) {
    next(err);
  }
};

exports.sendUserMessage = async (req, res, next) => {
  try {
    const conv = await ChatConversation.findOne({
      _id: req.params.id,
      userId: req.user._id,
    });
    if (!conv) {
      return res.status(404).json({ success: false, message: 'Conversation not found.' });
    }
    if (conv.status === 'closed') {
      return res.status(400).json({
        success: false,
        message: 'This conversation is closed. Please start a new conversation.',
      });
    }

    const text = String(req.body.text || '').trim();
    const imageUrl = String(req.body.imageUrl || '').trim();
    if (!text && !imageUrl) {
      return res.status(400).json({ success: false, message: 'Message text or image is required.' });
    }

    const msg = await ChatMessage.create({
      conversationId: conv._id,
      senderId: req.user._id,
      senderRole: 'user',
      messageType: imageUrl && !text ? 'image' : 'text',
      text,
      imageUrl,
    });

    conv.lastMessageText = text || '[Image Attachment]';
    conv.lastMessageAt = msg.createdAt;
    if (conv.status === 'resolved') conv.status = 'active';
    conv.unreadByAdmin += 1;
    await conv.save();

    emitChatMessage({ conversation: conv, message: msg });

    return res.status(201).json({ success: true, message: msg, conversation: conv });
  } catch (err) {
    next(err);
  }
};

exports.uploadChatImageAsset = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No image file provided.' });
  }
  return res.status(201).json({
    success: true,
    url: `/uploads/chat/${req.file.filename}`,
    fileName: req.file.originalname,
  });
};

// ---------------- ADMIN CHAT CONTROLLERS ----------------
exports.adminListConversations = async (req, res, next) => {
  try {
    const { status = 'all', search = '' } = req.query;
    const filter = {};
    if (status === 'unread') {
      filter.unreadByAdmin = { $gt: 0 };
    } else if (['active', 'resolved', 'closed'].includes(status)) {
      filter.status = status;
    }

    let conversations = await ChatConversation.find(filter)
      .populate('userId', 'fullName mobileNumber status')
      .sort({ lastMessageAt: -1 })
      .limit(150);

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      conversations = conversations.filter(
        (c) =>
          c.subject?.toLowerCase().includes(q) ||
          c.userId?.fullName?.toLowerCase().includes(q) ||
          c.userId?.mobileNumber?.includes(q)
      );
    }

    const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadByAdmin || 0), 0);

    return res.json({
      success: true,
      conversations,
      totalUnread,
      presence: getPresenceState(),
    });
  } catch (err) {
    next(err);
  }
};

exports.adminGetConversationMessages = async (req, res, next) => {
  try {
    const conv = await ChatConversation.findById(req.params.id).populate(
      'userId',
      'fullName mobileNumber walletBalance totalInvested'
    );
    if (!conv) {
      return res.status(404).json({ success: false, message: 'Conversation not found.' });
    }

    await ChatMessage.updateMany(
      { conversationId: conv._id, senderRole: 'user', isRead: false },
      { $set: { isRead: true } }
    );
    if (conv.unreadByAdmin > 0) {
      conv.unreadByAdmin = 0;
      await conv.save();
    }

    const messages = await ChatMessage.find({ conversationId: conv._id }).sort({ createdAt: 1 }).limit(300);

    return res.json({
      success: true,
      conversation: conv,
      messages,
      presence: getPresenceState(),
    });
  } catch (err) {
    next(err);
  }
};

exports.adminSendMessage = async (req, res, next) => {
  try {
    const conv = await ChatConversation.findById(req.params.id);
    if (!conv) {
      return res.status(404).json({ success: false, message: 'Conversation not found.' });
    }
    if (conv.status === 'closed') {
      return res.status(400).json({ success: false, message: 'Reopen conversation before replying.' });
    }

    const text = String(req.body.text || '').trim();
    const imageUrl = String(req.body.imageUrl || '').trim();
    if (!text && !imageUrl) {
      return res.status(400).json({ success: false, message: 'Reply message or image is required.' });
    }

    const msg = await ChatMessage.create({
      conversationId: conv._id,
      senderId: req.admin._id,
      senderRole: 'admin',
      messageType: imageUrl && !text ? 'image' : 'text',
      text,
      imageUrl,
    });

    conv.lastMessageText = text || '[Image Attachment]';
    conv.lastMessageAt = msg.createdAt;
    conv.unreadByUser += 1;
    await conv.save();

    emitChatMessage({ conversation: conv, message: msg });

    return res.status(201).json({ success: true, message: msg, conversation: conv });
  } catch (err) {
    next(err);
  }
};

exports.adminUpdateConversationStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['active', 'resolved', 'closed'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be active, resolved, or closed.' });
    }

    const conv = await ChatConversation.findById(req.params.id);
    if (!conv) {
      return res.status(404).json({ success: false, message: 'Conversation not found.' });
    }

    conv.status = status;
    if (status === 'resolved') conv.resolvedAt = new Date();
    if (status === 'closed') conv.closedAt = new Date();
    await conv.save();

    emitConversationStatus({ conversation: conv });

    await logAdminAction({
      req,
      action: `CHAT_${status.toUpperCase()}`,
      targetType: 'ChatConversation',
      targetId: conv._id,
      summary: `Marked support conversation "${conv.subject}" as ${status}`,
    });

    return res.json({
      success: true,
      message: `Conversation marked as ${status}.`,
      conversation: conv,
    });
  } catch (err) {
    next(err);
  }
};
