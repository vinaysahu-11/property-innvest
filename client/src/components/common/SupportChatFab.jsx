import { memo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import api from '../../api/axios';
import { prefetchRoute } from '../../utils/prefetch';

export default memo(function SupportChatFab() {
  const location = useLocation();

  const { data: unread = 0 } = useQuery({
    queryKey: ['chat-unread'],
    queryFn: () => api.get('/chat/conversations').then((r) => r.data.unreadCount || 0),
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    enabled: Boolean(localStorage.getItem('pv_token')) && location.pathname !== '/support',
  });

  if (location.pathname === '/support') return null;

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
