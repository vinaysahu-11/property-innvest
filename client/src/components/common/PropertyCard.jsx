import { memo } from 'react';
import { Link } from 'react-router-dom';
import {
  Zap,
  MapPin,
  ShieldCheck,
  TrendingUp,
  Clock,
  Building2,
  Leaf,
  Info,
} from 'lucide-react';
import { formatINR } from '../../utils/format';
import PropertyImage from './PropertyImage';

export default memo(function PropertyCard({ plan, onBuy, priority = false }) {
  const remainingUnits = Math.max(0, (plan.totalUnitsAvailable || 0) - (plan.unitsSold || 0));

  return (
    <article
      style={priority ? undefined : { contentVisibility: 'auto', containIntrinsicSize: 'auto 460px' }}
      className="bg-white rounded-[26px] shadow-card border border-emerald-100/80 p-4 sm:p-5 flex flex-col justify-between transition-all hover:shadow-float"
    >
      <div>
        {/* Centered Header matching Screenshots 1 & 2 */}
        <div className="text-center mb-3">
          <h3 className="text-lg font-extrabold text-brand-900 tracking-tight leading-snug">
            {plan.name}
          </h3>
          <div className="mt-1 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500">
            <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>{plan.location}</span>
          </div>
        </div>

        {/* Property Image Banner with Badge + Vertical Icon Strip matching Screenshots 1 & 2 */}
        <Link
          to={`/products/${plan._id}`}
          className="relative block rounded-2xl overflow-hidden aspect-[16/9] bg-emerald-950 group"
        >
          <PropertyImage
            src={plan.imageUrl}
            alt={plan.name}
            priority={priority}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-emerald-950/60 via-transparent to-transparent" />

          {/* Top-left Pill Badge */}
          <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-badge border border-white/25 text-white text-[11px] font-extrabold tracking-wider uppercase shadow">
            <Zap className="w-3.5 h-3.5 text-emerald-300 fill-emerald-300" />
            <span>{plan.badgeText || plan.category}</span>
          </div>

          {/* Left-side feature icon badges */}
          <div className="hidden sm:flex flex-col gap-1.5 absolute left-3 bottom-3">
            {[ShieldCheck, TrendingUp, Clock, Building2, Leaf].map((Icon, idx) => (
              <span
                key={idx}
                className="w-6 h-6 rounded-full bg-emerald-950/75 border border-white/25 text-emerald-100 flex items-center justify-center"
              >
                <Icon className="w-3 h-3" />
              </span>
            ))}
          </div>

          {/* Bottom-right availability chip */}
          <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur text-[11px] font-bold text-emerald-950 shadow-sm">
            {remainingUnits} units left
          </div>
        </Link>

        {/* 4 Metric Tiles matching Screenshots 1 & 2 */}
        <div className="mt-3.5 grid grid-cols-4 gap-2">
          <div className="bg-surface-soft rounded-xl py-2.5 px-1.5 text-center border border-slate-100">
            <p className="text-sm sm:text-base font-extrabold text-slate-900">
              {formatINR(plan.investmentAmount)}
            </p>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
              Price
            </p>
          </div>

          <div className="bg-emerald-50/90 rounded-xl py-2.5 px-1.5 text-center border border-emerald-300/80">
            <p className="text-sm sm:text-base font-extrabold text-emerald-800">
              {formatINR(plan.expectedDailyReturn)}
            </p>
            <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider mt-0.5">
              Est. Daily
            </p>
          </div>

          <div className="bg-surface-soft rounded-xl py-2.5 px-1.5 text-center border border-slate-100">
            <p className="text-sm sm:text-base font-extrabold text-slate-900">
              {plan.durationDays}
            </p>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
              Days
            </p>
          </div>

          <div className="bg-surface-soft rounded-xl py-2.5 px-1.5 text-center border border-slate-100">
            <p className="text-sm sm:text-base font-extrabold text-slate-900">
              {formatINR(plan.expectedTotalReturn)}
            </p>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
              Est. Total
            </p>
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="mt-3.5 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => onBuy(plan)}
          className="w-full btn-primary-gradient text-white font-extrabold text-sm sm:text-base py-3.5 rounded-full shadow-md flex items-center justify-center gap-2 active:scale-[0.99] transition-transform"
        >
          <Zap className="w-4 h-4 fill-white" />
          <span>Buy now ({formatINR(plan.investmentAmount)})</span>
        </button>

        <Link
          to={`/products/${plan._id}`}
          className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-brand-700 hover:text-brand-900 py-1 transition-colors"
        >
          <Info className="w-3.5 h-3.5" />
          <span>View property details & legal terms</span>
        </Link>
      </div>
    </article>
  );
});
