import { memo } from 'react';

export default memo(function StatusBadge({ status = 'pending', label }) {
  const s = String(status).toLowerCase();

  const styleMap = {
    active: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    completed: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    paid: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    resolved: 'bg-teal-100 text-teal-800 border-teal-200',
    verified: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    credited: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    qualified: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    registered: 'bg-slate-100 text-slate-700 border-slate-200',
    matured: 'bg-teal-100 text-teal-800 border-teal-200',
    approved: 'bg-sky-100 text-sky-800 border-sky-200',
    processing: 'bg-sky-100 text-sky-800 border-sky-200',
    pending: 'bg-amber-100 text-amber-800 border-amber-200',
    created: 'bg-slate-100 text-slate-700 border-slate-200',
    closed: 'bg-slate-100 text-slate-700 border-slate-200',
    archived: 'bg-amber-100 text-amber-800 border-amber-200',
    available: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    limited: 'bg-amber-100 text-amber-800 border-amber-200',
    sold_out: 'bg-rose-100 text-rose-800 border-rose-200',
    failed: 'bg-rose-100 text-rose-800 border-rose-200',
    rejected: 'bg-rose-100 text-rose-800 border-rose-200',
    suspended: 'bg-rose-100 text-rose-800 border-rose-200',
    cancelled: 'bg-rose-100 text-rose-800 border-rose-200',
  };

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide border ${
        styleMap[s] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      {label || status.toUpperCase()}
    </span>
  );
});
