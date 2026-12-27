import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  ArrowLeft,
  MessageCircle,
  Plus,
  Send,
  ImagePlus,
  Circle,
  X,
} from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import StatusBadge from '../components/common/StatusBadge';
import api from '../api/axios';
import { useToast } from '../context/ToastContext';
import useSafeBack from '../hooks/useSafeBack';
import { extractApiError, formatDateTime } from '../utils/format';

export default function SupportChatPage() {
  const handleBack = useSafeBack('/account');
  const { showToast } = useToast();

  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [adminOnline, setAdminOnline] = useState(false);

  const [text, setText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);

  const [newOpen, setNewOpen] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [creating, setCreating] = useState(false);

  const socketRef = useRef(null);
  const bottomRef = useRef(null);

  const loadConversations = async (preserveId = null) => {
    try {
      const { data } = await api.get('/chat/conversations');
      const list = data.conversations || [];
      setConversations(list);
      setAdminOnline(Boolean(data.presence?.adminOnline));
      if (!preserveId && list.length > 0 && !selectedId) {
        setSelectedId(list[0]._id);
      }
    } catch (err) {
      showToast(extractApiError(err, 'Unable to load support conversations.'), 'error');
    }
  };

  const loadMessages = async (convId) => {
    if (!convId) return;
    try {
      const { data } = await api.get(`/chat/conversations/${convId}/messages`);
      setActiveConv(data.conversation);
      setMessages(data.messages || []);
      setAdminOnline(Boolean(data.presence?.adminOnline));
      setConversations((prev) =>
        prev.map((c) => (c._id === convId ? { ...c, unreadByUser: 0 } : c))
      );
      socketRef.current?.emit('chat:join', { conversationId: convId });
      socketRef.current?.emit('chat:read', { conversationId: convId });
    } catch (err) {
      showToast(extractApiError(err, 'Failed to load messages.'), 'error');
    }
  };

  useEffect(() => {
    loadConversations();
    const token = localStorage.getItem('pv_token');
    if (!token) return;

    const socket = io('/', { auth: { token }, transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('presence:update', (presence) => {
      setAdminOnline(Boolean(presence?.adminOnline));
    });

    socket.on('chat:message', ({ conversation, message }) => {
      setConversations((prev) => {
        const filtered = prev.filter((c) => c._id !== conversation._id);
        return [conversation, ...filtered];
      });
      setMessages((prev) => {
        if (prev.some((m) => m._id === message._id)) return prev;
        if (conversation._id !== selectedIdRef.current) return prev;
        return [...prev, message];
      });
      if (conversation._id === selectedIdRef.current && message.senderRole === 'admin') {
        socket.emit('chat:read', { conversationId: conversation._id });
      }
    });

    socket.on('chat:conversation_updated', ({ conversation }) => {
      setConversations((prev) => {
        const exists = prev.some((c) => c._id === conversation._id);
        if (!exists) return [conversation, ...prev];
        return prev.map((c) => (c._id === conversation._id ? conversation : c));
      });
    });

    socket.on('chat:status', ({ conversation }) => {
      setConversations((prev) =>
        prev.map((c) => (c._id === conversation._id ? conversation : c))
      );
      if (conversation._id === selectedIdRef.current) {
        setActiveConv(conversation);
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const selectedIdRef = useRef(selectedId);
  useEffect(() => {
    selectedIdRef.current = selectedId;
    if (selectedId) {
      loadMessages(selectedId);
    }
  }, [selectedId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleStartConversation = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const { data } = await api.post('/chat/conversations', {
        subject: newSubject || 'Help & Support',
        initialMessage: newMessage,
      });
      setNewOpen(false);
      setNewSubject('');
      setNewMessage('');
      await loadConversations(data.conversation._id);
      setSelectedId(data.conversation._id);
      showToast('Support chat started.', 'success');
    } catch (err) {
      showToast(extractApiError(err, 'Failed to start conversation.'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSendText = async (e) => {
    e.preventDefault();
    if (!selectedId || !text.trim()) return;
    setSending(true);
    try {
      const { data } = await api.post(`/chat/conversations/${selectedId}/messages`, {
        text: text.trim(),
      });
      setText('');
      setMessages((prev) =>
        prev.some((m) => m._id === data.message._id) ? prev : [...prev, data.message]
      );
    } catch (err) {
      showToast(extractApiError(err, 'Unable to send message.'), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSendImage = async (file) => {
    if (!file || !selectedId) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const up = await api.post('/chat/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const { data } = await api.post(`/chat/conversations/${selectedId}/messages`, {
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

  return (
    <AppShell>
      <header className="hero-gradient hero-dots pt-5 pb-12 px-4 sm:px-6 text-white rounded-b-[32px]">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBack}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="text-center">
            <h1 className="text-base font-extrabold">Help & Live Support</h1>
            <p className="text-[11px] text-emerald-100 inline-flex items-center gap-1.5">
              <Circle
                className={`w-2.5 h-2.5 ${
                  adminOnline ? 'fill-emerald-400 text-emerald-400' : 'fill-slate-400 text-slate-400'
                }`}
              />
              <span>{adminOnline ? 'Support Agent Online' : 'Support Offline (Replies Saved)'}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="px-3 py-1.5 rounded-full bg-white text-emerald-950 text-xs font-extrabold inline-flex items-center gap-1 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" /> New
          </button>
        </div>
      </header>

      <div className="px-4 sm:px-6 -mt-6">
        <div className="bg-white rounded-[26px] shadow-float border border-emerald-100 overflow-hidden grid grid-cols-1 md:grid-cols-3 min-h-[520px]">
          {/* Conversations List */}
          <aside
            className={`border-b md:border-b-0 md:border-r border-emerald-100 flex flex-col ${
              selectedId ? 'hidden md:flex' : 'flex'
            }`}
          >
            <div className="p-3.5 border-b border-emerald-100 flex items-center justify-between bg-surface-soft">
              <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                Conversations ({conversations.length})
              </span>
              <button
                type="button"
                onClick={() => setNewOpen(true)}
                className="text-xs font-bold text-brand-700 hover:text-brand-900"
              >
                + Start Chat
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {conversations.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 space-y-3">
                  <MessageCircle className="w-9 h-9 text-emerald-600 mx-auto" />
                  <p>Need help with a plan, recharge, or withdrawal?</p>
                  <button
                    type="button"
                    onClick={() => setNewOpen(true)}
                    className="px-4 py-2 rounded-full btn-primary-gradient text-white font-bold"
                  >
                    Start New Conversation
                  </button>
                </div>
              ) : (
                conversations.map((conv) => (
                  <button
                    key={conv._id}
                    type="button"
                    onClick={() => setSelectedId(conv._id)}
                    className={`w-full text-left p-3.5 hover:bg-surface-soft transition-colors ${
                      selectedId === conv._id ? 'bg-emerald-50/90 border-l-4 border-emerald-600' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-slate-900 truncate">{conv.subject}</p>
                      {conv.unreadByUser > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold">
                          {conv.unreadByUser}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{conv.lastMessageText}</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <StatusBadge status={conv.status} />
                      <span className="text-[10px] text-slate-400">
                        {formatDateTime(conv.lastMessageAt)}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </aside>

          {/* Active Chat Window */}
          <section
            className={`md:col-span-2 flex flex-col h-[520px] ${
              selectedId ? 'flex' : 'hidden md:flex'
            }`}
          >
            {!activeConv ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-400">
                <MessageCircle className="w-10 h-10 text-emerald-600 mb-2" />
                <p className="font-bold text-slate-600">Select or start a conversation</p>
                <p className="mt-1">Real-time support replies and image uploads are supported.</p>
              </div>
            ) : (
              <>
                <div className="px-4 py-3 border-b border-emerald-100 bg-surface-soft flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(null);
                        setActiveConv(null);
                      }}
                      className="md:hidden p-1.5 rounded-lg bg-white border border-emerald-100"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-slate-900 truncate">
                        {activeConv.subject}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        Started {formatDateTime(activeConv.createdAt)}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={activeConv.status} />
                </div>

                {/* Message Bubbles */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-surface-canvas/50">
                  {messages.map((m) => {
                    const isUser = m.senderRole === 'user';
                    return (
                      <div
                        key={m._id}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs shadow-sm ${
                            isUser
                              ? 'btn-primary-gradient text-white rounded-br-none'
                              : 'bg-white border border-emerald-100 text-slate-800 rounded-bl-none'
                          }`}
                        >
                          {m.imageUrl && (
                            <a href={m.imageUrl} target="_blank" rel="noreferrer" className="block mb-1.5">
                              <img
                                src={m.imageUrl}
                                alt="Attachment"
                                className="max-h-48 rounded-xl object-cover"
                              />
                            </a>
                          )}
                          {m.text && <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>}
                        </div>
                        <span className="mt-1 text-[10px] text-slate-400">
                          {isUser ? 'You' : 'Support'} · {formatDateTime(m.createdAt)}
                        </span>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                {/* Input Bar */}
                {activeConv.status === 'closed' ? (
                  <div className="p-3.5 bg-slate-100 text-center text-xs font-bold text-slate-500">
                    This conversation is closed. Start a new chat if you need further assistance.
                  </div>
                ) : (
                  <form
                    onSubmit={handleSendText}
                    className="p-3 border-t border-emerald-100 bg-white flex items-center gap-2"
                  >
                    <label className="w-10 h-10 rounded-xl bg-surface-soft border border-emerald-100 hover:bg-emerald-50 text-emerald-700 flex items-center justify-center cursor-pointer shrink-0">
                      <ImagePlus className="w-5 h-5" />
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => {
                          handleSendImage(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder={uploading ? 'Uploading image...' : 'Type your message...'}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-surface-soft border border-emerald-100 focus:border-brand-600 outline-none text-xs font-semibold"
                    />
                    <button
                      type="submit"
                      disabled={sending || uploading || !text.trim()}
                      className="w-10 h-10 rounded-xl btn-primary-gradient text-white flex items-center justify-center shrink-0 disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      {/* Start New Conversation Modal */}
      {newOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleStartConversation}
            className="w-full max-w-md bg-white rounded-[28px] shadow-float border border-emerald-100 p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">Start Support Chat</h3>
              <button
                type="button"
                onClick={() => setNewOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-bold uppercase text-slate-500 mb-1">Topic / Subject</label>
              <input
                type="text"
                required
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="e.g. Withdrawal Query / Bank Account / Plan Help"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-soft border border-emerald-100 font-semibold outline-none"
              />
            </div>
            <div>
              <label className="block font-bold uppercase text-slate-500 mb-1">Message</label>
              <textarea
                rows={3}
                required
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder="Describe your question or request..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-soft border border-emerald-100 font-medium outline-none"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setNewOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="flex-1 py-2.5 rounded-xl btn-primary-gradient text-white font-extrabold"
              >
                {creating ? 'Starting...' : 'Start Chat'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
