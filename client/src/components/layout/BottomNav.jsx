import { memo } from 'react';
import { NavLink } from 'react-router-dom';
import { Home, Building2, Ticket, Users, User } from 'lucide-react';
import { prefetchRoute } from '../../utils/prefetch';

const LEFT_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/products', label: 'Products', icon: Building2 },
];

const RIGHT_ITEMS = [
  { to: '/team', label: 'Team', icon: Users },
  { to: '/account', label: 'My', icon: User },
];

export default memo(function BottomNav() {
  const renderTab = ({ to, label, icon: Icon, end }) => (
    <NavLink
      key={to}
      to={to}
      end={end}
      onMouseEnter={() => prefetchRoute(to)}
      onTouchStart={() => prefetchRoute(to)}
      onFocus={() => prefetchRoute(to)}
      className={({ isActive }) =>
        `flex flex-col items-center justify-center gap-1 py-1.5 px-2 transition-all ${
          isActive ? 'text-brand-800' : 'text-slate-400 hover:text-slate-600'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <div
            className={`w-10 h-8 rounded-xl flex items-center justify-center transition-all ${
              isActive
                ? 'btn-primary-gradient text-white shadow-md scale-105'
                : 'bg-transparent text-slate-400'
            }`}
          >
            <Icon className="w-5 h-5 stroke-[2.2]" />
          </div>
          <span className={`text-[11px] font-semibold tracking-tight ${isActive ? 'text-brand-900 font-bold' : ''}`}>
            {label}
          </span>
        </>
      )}
    </NavLink>
  );

  return (
    <nav
      aria-label="Primary bottom navigation"
      className="fixed bottom-0 left-0 right-0 z-40 flex justify-center pointer-events-none"
    >
      <div className="pointer-events-auto w-full max-w-2xl md:mb-3 bg-white/95 backdrop-blur-md border-t md:border border-emerald-100/90 rounded-t-[26px] md:rounded-[26px] shadow-dock px-3 pt-1.5 pb-2.5 grid grid-cols-5 items-end">
        {LEFT_ITEMS.map(renderTab)}

        {/* Elevated Center Scratch Card Orb matching reference screenshots */}
        <NavLink
          to="/scratch-card"
          onMouseEnter={() => prefetchRoute('/scratch-card')}
          onTouchStart={() => prefetchRoute('/scratch-card')}
          onFocus={() => prefetchRoute('/scratch-card')}
          className="flex flex-col items-center justify-end group"
        >
          {({ isActive }) => (
            <>
              <div
                className={`w-14 h-14 -mt-8 rounded-full border-4 border-white flex items-center justify-center shadow-float transition-transform duration-200 group-hover:scale-105 ${
                  isActive
                    ? 'bg-gradient-to-br from-emerald-500 via-teal-600 to-emerald-900 ring-4 ring-emerald-200/70'
                    : 'bg-gradient-to-br from-teal-500 to-emerald-800'
                }`}
              >
                <Ticket className="w-6 h-6 text-white rotate-[-10deg]" />
              </div>
              <span
                className={`mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-tight transition-colors ${
                  isActive
                    ? 'btn-primary-gradient text-white shadow-sm'
                    : 'bg-emerald-950 text-white'
                }`}
              >
                Scratch Card
              </span>
            </>
          )}
        </NavLink>

        {RIGHT_ITEMS.map(renderTab)}
      </div>
    </nav>
  );
});
