import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { generateWithdrawalFeedRecords } from '../../utils/withdrawalFeedGenerator';

const TOTAL_RECORDS = 1000;
const ROW_HEIGHT = 64; // px per item so container scrolls tear-free at 60fps
const VISIBLE_SLOTS = 8; // 6 visible rows (384px) + 2 offscreen buffer rows
const SCROLL_SPEED_PX_PER_SEC = 34;

const STATUS_PILL_STYLES = {
  Processing: 'bg-amber-100 text-amber-800 border-amber-200',
  Approved: 'bg-sky-100 text-sky-800 border-sky-200',
  Paid: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

function wrapIndex(index, length) {
  if (length <= 0) return 0;
  return ((index % length) + length) % length;
}

export default memo(function WithdrawalActivityFeed() {
  const records = useMemo(() => generateWithdrawalFeedRecords(TOTAL_RECORDS), []);
  const [startIndex, setStartIndex] = useState(0);

  const trackRef = useRef(null);
  const offsetRef = useRef(0);
  const renderedStartRef = useRef(0);

  // Sync rendered window reference before paint whenever React shifts startIndex
  useLayoutEffect(() => {
    const safeStart = wrapIndex(startIndex, records.length);
    renderedStartRef.current = safeStart;
    if (trackRef.current) {
      const delta = Math.max(0, Math.min(ROW_HEIGHT, offsetRef.current - safeStart * ROW_HEIGHT));
      trackRef.current.style.transform = `translate3d(0, -${delta.toFixed(2)}px, 0)`;
    }
  }, [startIndex, records.length]);

  useEffect(() => {
    if (records.length === 0) return undefined;

    let rafId = 0;
    let lastTime = null;
    const loopHeight = records.length * ROW_HEIGHT;

    const tick = (now) => {
      if (lastTime === null) {
        lastTime = now;
      }
      // Guard against negative delta when rAF frame timestamp precedes commit performance.now()
      const dtSec = Math.max(0, Math.min(0.1, (now - lastTime) / 1000));
      lastTime = now;

      let nextOffset = offsetRef.current + SCROLL_SPEED_PX_PER_SEC * dtSec;
      nextOffset = ((nextOffset % loopHeight) + loopHeight) % loopHeight;
      offsetRef.current = nextOffset;

      const targetStart = wrapIndex(Math.floor(nextOffset / ROW_HEIGHT), records.length);
      if (targetStart !== renderedStartRef.current) {
        setStartIndex(targetStart);
      }

      if (trackRef.current) {
        let delta = nextOffset - renderedStartRef.current * ROW_HEIGHT;
        if (delta < 0) delta += loopHeight;
        trackRef.current.style.transform = `translate3d(0, -${delta.toFixed(2)}px, 0)`;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [records.length]);

  const visibleItems = useMemo(() => {
    if (records.length === 0) return [];
    const slotCount = Math.min(VISIBLE_SLOTS, records.length);
    const slice = new Array(slotCount);
    for (let i = 0; i < slotCount; i += 1) {
      const idx = wrapIndex(startIndex + i, records.length);
      slice[i] = records[idx];
    }
    return slice.filter(Boolean);
  }, [records, startIndex]);

  return (
    <section aria-label="Withdrawal Activity Feed">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-1 h-5 rounded-full bg-brand-700 shrink-0" />
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
            Withdrawal Activity Feed
          </h2>
        </div>
      </div>

      <div className="bg-white rounded-[26px] shadow-card border border-emerald-100/80 overflow-hidden relative">
        {/* Subtle edge fades for smooth continuous entrance/exit */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-4 bg-gradient-to-b from-white to-transparent z-10" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-white to-transparent z-10" />

        <div className="h-[384px] overflow-hidden relative select-none">
          <div
            ref={trackRef}
            className="will-change-transform"
            style={{ transform: 'translate3d(0, 0, 0)' }}
          >
            {visibleItems.map((item) => (
              <div
                key={item.id}
                style={{ height: `${ROW_HEIGHT}px` }}
                className="px-3.5 sm:px-4 flex items-center justify-between gap-2.5 border-b border-slate-100/90"
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <ArrowUpRight className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                      <span className="font-mono">{item.maskedMobile}</span>
                      <span className="text-slate-400 mx-1.5 font-bold">—</span>
                      <span className="text-emerald-800">{item.formattedAmount}</span>
                    </p>
                    <p className="text-[10px] sm:text-[11px] font-medium text-slate-400 truncate mt-0.5">
                      {item.formattedDateTime}
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold tracking-wide border shrink-0 ${
                    STATUS_PILL_STYLES[item.status] || 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
});
