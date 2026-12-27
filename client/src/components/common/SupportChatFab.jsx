import { memo, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../api/axios';
import { prefetchRoute } from '../../utils/prefetch';

export default memo(function SupportChatFab() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const [liveIncrement, setLiveIncrement] = useState(0);

  const { data } = useQuery({
    queryKey: ['chat-unread'],
    queryFn: () => api.get('/chat/conversations').then((r) => r.data.unreadCount || 0),
    staleTime: 30_000,
    enabled: Boolean(localStorage.getItem('pv_token')) && location.pathname !== '/support',
  });

  useEffect(() => {
    setLiveIncrement(0);
  }, [data]);

  // Lazy-load socket.io-client only after idle so initial bundle & LCP stay lightweight
  useEffect(() => {
    const token = localStorage.getItem('pv_token');
    if (!token) return undefined;

    let socket = null;
    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        const { io } = await import('socket.io-client');
        if (cancelled) return;
        socket = io('/', { auth: { token }, transports: ['websocket', 'polling'] });
        socket.on('chat:conversation_updated', ({ message }) => {
          if (message?.senderRole === 'admin') {
            setLiveIncrement((n) => n + 1);
            queryClient.invalidateQueries({ queryKey: ['chat-unread'] });
          }
        });
      } catch {
        // ignore background socket load error
      }
    }, 900);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      socket?.disconnect();
    };
  }, [queryClient]);

  if (location.pathname === '/support') return null;
  const unread = (data || 0) + liveIncrement;

  return (
    <Link
      to="/support"
      onMouseEnter={() => prefetchRoute('/support')}
      onTouchStart={() => prefetchRoute('/support')}
      aria-label="Live Support Chat"
      className="fixed bottom-24 right-4 sm:right-6 z-30 w-13 h-13 px-3.5 py-3 rounded-full btn-dark-gradient text-white shadow-float border-2 border-white flex items-center gap-2 hover:scale-105 transition-transform"
    >
      <MessageCircle className="w-5 h-5 text-emerald-300" />
      <span className="hidden sm:inline text-xs font-extrabold">Support</span>
      {unread > 0 && (
        <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold flex items-center justify-center">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </Link>
  );
});
