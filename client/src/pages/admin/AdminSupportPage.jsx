import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Search,
  Send,
  ImagePlus,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Circle,
  MessageSquare,
} from 'lucide-react';
import AdminLayout from '../../components/layout/AdminLayout';
import StatusBadge from '../../components/common/StatusBadge';
import adminApi from '../../api/adminAxios';
import { useToast } from '../../context/ToastContext';
import { extractApiError, formatDateTime, formatINR } from '../../utils/format';

export default function AdminSupportPage() {
  const { showToast } = useToast();
  const [conversations, setConversations] = useState([]);
  const [filterStatus, setFilterStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [totalUnread, setTotalUnread] = useState(0);

  const [selectedId, setSelectedId] = useState(null);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [replyText, setReplyText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);

  const socketRef = useRef(null);
  const selectedIdRef = useRef(selectedId);
  const bottomRef = useRef(null);

  const loadConversations = async () => {
    try {
      const { data } = await adminApi.get('/chat/conversations', {
        params: { status: filterStatus, search },
      });
      setConversations(data.conversations || []);
      setTotalUnread(data.totalUnread || 0);
      setOnlineUserIds(data.presence?.onlineUserIds || []);
    } catch (err) {
      showToast(extractApiError(err, 'Failed to fetch support inbox.'), 'error');
    }
  };

  const loadThread = async (convId) => {
    if (!convId) return;
    try {
      const { data } = await adminApi.get(`/chat/conversations/${convId}/messages`);
      setActiveConv(data.conversation);
      setMessages(data.messages || []);
      setOnlineUserIds(data.presence?.onlineUserIds || []);
      setConversations((prev) =>
        prev.map((c) => (c._id === convId ? { ...c, unreadByAdmin: 0 } : c))
      );
      socketRef.current?.emit('chat:join', { conversationId: convId });
      socketRef.current?.emit('chat:read', { conversationId: convId });
    } catch (err) {
      showToast(extractApiError(err, 'Unable to load conversation messages.'), 'error');
    }
  };

  useEffect(() => {
    loadConversations();
  }, [filterStatus]);

  useEffect(() => {
    const token = localStorage.getItem('pv_admin_token');
    if (!token) return;

    const socket = io('/', { auth: { token }, transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('presence:update', (presence) => {
      setOnlineUserIds(presence?.onlineUserIds || []);
    });

    socket.on('chat:message', ({ conversation, message }) => {
      setConversations((prev) => {
        const existing = prev.find((c) => c._id === conversation._id);
        const merged = existing
          ? { ...existing, ...conversation, userId: existing.userId || conversation.userId }
          : conversation;
        return [merged, ...prev.filter((c) => c._id !== conversation._id)];
      });
      setMessages((prev) => {
        if (prev.some((m) => m._id === message._id)) return prev;
        if (conversation._id !== selectedIdRef.current) return prev;
        return [...prev, message];
      });
      if (conversation._id === selectedIdRef.current && message.senderRole === 'user') {
        socket.emit('chat:read', { conversationId: conversation._id });
      }
    });

    socket.on('chat:conversation_updated', () => {
      loadConversations();
    });

    socket.on('chat:status', ({ conversation }) => {
      setConversations((prev) =>
        prev.map((c) => (c._id === conversation._id ? { ...c, status: conversation.status } : c))
      );
      if (conversation._id === selectedIdRef.current) {
        setActiveConv((prev) => (prev ? { ...prev, status: conversation.status } : prev));
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    if (selectedId) loadThread(selectedId);
  }, [selectedId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!selectedId || !replyText.trim()) return;
    setSending(true);
    try {
      const { data } = await adminApi.post(`/chat/conversations/${selectedId}/messages`, {
        text: replyText.trim(),
      });
      setReplyText('');
      setMessages((prev) =>
        prev.some((m) => m._id === data.message._id) ? prev : [...prev, data.message]
      );
    } catch (err) {
      showToast(extractApiError(err, 'Failed to send reply.'), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleUploadImage = async (file) => {
    if (!file || !selectedId) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const up = await adminApi.post('/chat/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const { data } = await adminApi.post(`/chat/conversations/${selectedId}/messages`, {
        imageUrl: up.data.url,
      });
      setMessages((prev) =>
        prev.some((m) => m._id === data.message._id) ? prev : [...prev, data.message]
      );
    } catch (err) {
      showToast(extractApiError(err, 'Image upload failed.'), 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleUpdateStatus = async (status) => {
    if (!selectedId) return;
    try {
      const { data } = await adminApi.patch(`/chat/conversations/${selectedId}/status`, { status });
      showToast(data.message, 'success');
      setActiveConv((prev) => (prev ? { ...prev, status } : prev));
      await loadConversations();
    } catch (err) {
      showToast(extractApiError(err, 'Status update failed.'), 'error');
    }
  };

  return (
    <AdminLayout
      title="Live Support Inbox"
      subtitle={`Real-time investor support conversations (${totalUnread} unread)`}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[600px]">
        {/* Left Conversation Inbox */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
          <div className="p-3.5 border-b border-slate-200 space-y-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadConversations();
              }}
              className="flex gap-1.5"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search user or topic..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                Go
              </button>
            </form>

            <div className="flex flex-wrap gap-1">
              {['all', 'unread', 'active', 'resolved', 'closed'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterStatus(tab)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize ${
                    filterStatus === tab
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {conversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No conversations match this filter.
              </div>
            ) : (
              conversations.map((conv) => {
                const isOnline = onlineUserIds.includes(String(conv.userId?._id));
                return (
                  <button
                    key={conv._id}
                    type="button"
                    onClick={() => setSelectedId(conv._id)}
                    className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors ${
                      selectedId === conv._id ? 'bg-emerald-50/80 border-l-4 border-emerald-600' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900 truncate">
                        <Circle
                          className={`w-2 h-2 shrink-0 ${
                            isOnline ? 'fill-emerald-500 text-emerald-500' : 'fill-slate-300 text-slate-300'
                          }`}
                        />
                        {conv.userId?.fullName || 'Investor'}
                      </span>
                      {conv.unreadByAdmin > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                          {conv.unreadByAdmin}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-bold text-emerald-800 truncate mt-0.5">
                      {conv.subject}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{conv.lastMessageText}</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <StatusBadge status={conv.status} />
                      <span className="text-[10px] text-slate-400">
                        {formatDateTime(conv.lastMessageAt)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Chat Window */}
        <div className="lg:col-span-8 flex flex-col h-[600px]">
          {!activeConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-400">
              <MessageSquare className="w-10 h-10 text-emerald-600 mb-2" />
              <p className="font-bold text-slate-700">Select a conversation from the inbox</p>
              <p className="mt-1">Real-time Socket.IO replies, images, and ticket resolution ready.</p>
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      {activeConv.userId?.fullName || 'Investor'}
                    </h2>
                    <StatusBadge status={activeConv.status} />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    +91 {activeConv.userId?.mobileNumber} · {activeConv.subject}
                    {activeConv.userId?.walletBalance !== undefined
                      ? ` · Wallet ${formatINR(activeConv.userId.walletBalance, 2)}`
                      : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {activeConv.status !== 'resolved' && activeConv.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('resolved')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Mark Resolved
                    </button>
                  )}
                  {activeConv.status !== 'closed' ? (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('closed')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Close Chat
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('active')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reopen
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/50">
                {messages.map((m) => {
                  const isAdmin = m.senderRole === 'admin';
                  return (
                    <div
                      key={m._id}
                      className={`flex flex-col ${isAdmin ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-xs shadow-sm ${
                          isAdmin
                            ? 'bg-emerald-600 text-white rounded-br-none'
                            : 'bg-white border border-slate-200 text-slate-800 rounded-bl-none'
                        }`}
                      >
                        {m.imageUrl && (
                          <a href={m.imageUrl} target="_blank" rel="noreferrer" className="block mb-1.5">
                            <img
                              src={m.imageUrl}
                              alt="Attachment"
                              className="max-h-52 rounded-xl object-cover"
                            />
                          </a>
                        )}
                        {m.text && <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>}
                      </div>
                      <span className="mt-1 text-[10px] text-slate-400">
                        {isAdmin ? 'Admin' : activeConv.userId?.fullName || 'User'} ·{' '}
                        {formatDateTime(m.createdAt)}
                      </span>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {activeConv.status === 'closed' ? (
                <div className="p-3.5 bg-slate-100 text-center text-xs font-bold text-slate-500">
                  Conversation closed. Click Reopen above to reply.
                </div>
              ) : (
                <form
                  onSubmit={handleSendReply}
                  className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2"
                >
                  <label className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer shrink-0">
                    <ImagePlus className="w-5 h-5" />
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => {
                        handleUploadImage(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={uploading ? 'Uploading image...' : 'Write a reply to the user...'}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:border-emerald-600 outline-none text-xs font-semibold"
                  />
                  <button
                    type="submit"
                    disabled={sending || uploading || !replyText.trim()}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" /> Send
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
