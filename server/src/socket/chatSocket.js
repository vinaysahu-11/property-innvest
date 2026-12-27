const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ChatConversation = require('../models/ChatConversation');
const ChatMessage = require('../models/ChatMessage');
const { getJwtSecret } = require('../middleware/auth');

let ioInstance = null;
const onlineUserSockets = new Map(); // userId -> Set<socketId>
const onlineAdminSockets = new Set();

function getPresenceState() {
  return {
    adminOnline: onlineAdminSockets.size > 0,
    onlineUserIds: Array.from(onlineUserSockets.keys()),
  };
}

function broadcastPresence() {
  if (!ioInstance) return;
  ioInstance.emit('presence:update', getPresenceState());
}

function initChatSocket(httpServer) {
  const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
    },
  });

  // Authenticate every socket connection via JWT
  ioInstance.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim();

      if (!token) {
        return next(new Error('Authentication token required'));
      }

      const decoded = jwt.verify(token, getJwtSecret());
      const user = await User.findById(decoded.userId).select('fullName mobileNumber role status username');
      if (!user || user.status === 'suspended') {
        return next(new Error('Account unauthorized or suspended'));
      }

      // Enforce role match if token was issued specifically as admin or user
      const effectiveRole = decoded.role === 'admin' && user.role === 'admin' ? 'admin' : 'user';
      socket.user = {
        id: String(user._id),
        role: effectiveRole,
        fullName: user.fullName,
        mobileNumber: user.mobileNumber,
      };
      next();
    } catch {
      next(new Error('Invalid or expired authentication token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const { id: userId, role } = socket.user;

    if (role === 'admin') {
      onlineAdminSockets.add(socket.id);
      socket.join('admins');
    } else {
      if (!onlineUserSockets.has(userId)) {
        onlineUserSockets.set(userId, new Set());
      }
      onlineUserSockets.get(userId).add(socket.id);
      socket.join(`user:${userId}`);
    }

    socket.emit('presence:update', getPresenceState());
    broadcastPresence();

    socket.on('chat:join', async ({ conversationId }) => {
      try {
        if (!conversationId) return;
        const conv = await ChatConversation.findById(conversationId);
        if (!conv) return;
        if (role !== 'admin' && String(conv.userId) !== userId) return;
        socket.join(`conv:${conversationId}`);
      } catch {
        // Ignore invalid room join
      }
    });

    socket.on('chat:send', async (payload, ack) => {
      try {
        const { conversationId, text = '', imageUrl = '' } = payload || {};
        const cleanText = String(text || '').trim();
        const cleanImg = String(imageUrl || '').trim();

        if (!conversationId || (!cleanText && !cleanImg)) {
          if (ack) ack({ success: false, message: 'Message content is required.' });
          return;
        }

        const conv = await ChatConversation.findById(conversationId);
        if (!conv) {
          if (ack) ack({ success: false, message: 'Conversation not found.' });
          return;
        }
        if (role !== 'admin' && String(conv.userId) !== userId) {
          if (ack) ack({ success: false, message: 'Access denied.' });
          return;
        }
        if (conv.status === 'closed') {
          if (ack) ack({ success: false, message: 'This conversation is closed. Please start a new chat.' });
          return;
        }

        const msg = await ChatMessage.create({
          conversationId: conv._id,
          senderId: userId,
          senderRole: role,
          messageType: cleanImg && !cleanText ? 'image' : 'text',
          text: cleanText,
          imageUrl: cleanImg,
          isRead: false,
        });

        conv.lastMessageText = cleanText || '[Image Attachment]';
        conv.lastMessageAt = msg.createdAt;
        if (conv.status === 'resolved' && role === 'user') {
          conv.status = 'active';
        }
        if (role === 'admin') {
          conv.unreadByUser += 1;
        } else {
          conv.unreadByAdmin += 1;
        }
        await conv.save();

        emitChatMessage({ conversation: conv, message: msg });
        if (ack) ack({ success: true, message: msg, conversation: conv });
      } catch (err) {
        if (ack) ack({ success: false, message: err.message || 'Failed to send message.' });
      }
    });

    socket.on('chat:read', async ({ conversationId }) => {
      try {
        if (!conversationId) return;
        const conv = await ChatConversation.findById(conversationId);
        if (!conv) return;
        if (role !== 'admin' && String(conv.userId) !== userId) return;

        const opposingRole = role === 'admin' ? 'user' : 'admin';
        await ChatMessage.updateMany(
          { conversationId: conv._id, senderRole: opposingRole, isRead: false },
          { $set: { isRead: true } }
        );

        if (role === 'admin') {
          conv.unreadByAdmin = 0;
        } else {
          conv.unreadByUser = 0;
        }
        await conv.save();

        ioInstance.to(`conv:${conversationId}`).emit('chat:read_ack', {
          conversationId: String(conv._id),
          readBy: role,
        });
      } catch {
        // Ignore
      }
    });

    socket.on('disconnect', () => {
      if (role === 'admin') {
        onlineAdminSockets.delete(socket.id);
      } else {
        const set = onlineUserSockets.get(userId);
        if (set) {
          set.delete(socket.id);
          if (set.size === 0) onlineUserSockets.delete(userId);
        }
      }
      broadcastPresence();
    });
  });

  return ioInstance;
}

function emitChatMessage({ conversation, message }) {
  if (!ioInstance) return;
  const convId = String(conversation._id);
  const ownerId = String(conversation.userId?._id || conversation.userId);
  const payload = { conversation, message };

  ioInstance.to(`conv:${convId}`).emit('chat:message', payload);
  ioInstance.to(`user:${ownerId}`).emit('chat:conversation_updated', payload);
  ioInstance.to('admins').emit('chat:conversation_updated', payload);
}

function emitConversationStatus({ conversation }) {
  if (!ioInstance) return;
  const convId = String(conversation._id);
  const ownerId = String(conversation.userId?._id || conversation.userId);

  ioInstance.to(`conv:${convId}`).emit('chat:status', { conversation });
  ioInstance.to(`user:${ownerId}`).emit('chat:status', { conversation });
  ioInstance.to('admins').emit('chat:status', { conversation });
}

module.exports = {
  initChatSocket,
  emitChatMessage,
  emitConversationStatus,
  getPresenceState,
};
