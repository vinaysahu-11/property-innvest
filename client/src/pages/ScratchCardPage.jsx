import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles, Ticket, CheckCircle2, Gift, Clock, Lock, Trophy } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractApiError, formatDate, formatINR } from '../utils/format';

function InteractiveScratchTile({ card, onReveal, revealing }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const revealedTriggeredRef = useRef(false);
  const [scratchedPct, setScratchedPct] = useState(0);

  useEffect(() => {
    if (card.isScratched) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#047857');
    grad.addColorStop(0.5, '#0D9488');
    grad.addColorStop(1, '#064E3B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let x = 16; x < w; x += 26) {
      for (let y = 16; y < h; y += 26) {
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 16px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SCRATCH HERE TO REVEAL', w / 2, h / 2 - 4);
    ctx.font = '600 12px Plus Jakarta Sans, sans-serif';
    ctx.fillStyle = '#A7F3D0';
    ctx.fillText('Swipe or tap reveal below', w / 2, h / 2 + 18);
  }, [card._id, card.isScratched]);

  const scratchAt = (clientX, clientY) => {
    if (card.isScratched || revealedTriggeredRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;

    const ctx = canvas.getContext('2d');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();

    // Estimate cleared ratio sparsely
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let cleared = 0;
    const totalPixels = canvas.width * canvas.height;
    for (let i = 3; i < imgData.length; i += 16) {
      if (imgData[i] < 60) cleared += 4;
    }
    const pct = Math.min(100, Math.round((cleared / totalPixels) * 100));
    setScratchedPct(pct);

    if (pct >= 38 && !revealedTriggeredRef.current) {
      revealedTriggeredRef.current = true;
      onReveal(card._id);
    }
  };

  return (
    <div className="bg-white rounded-[26px] shadow-card border border-emerald-100 p-4 sm:p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
              <Gift className="w-3 h-3" /> {card.sourceType.replace('_', ' ')}
            </span>
            {card.cycleDay ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase">
                Day {card.cycleDay} / 10
              </span>
            ) : null}
          </div>
          <h3 className="mt-1.5 text-base font-extrabold text-slate-900">{card.title}</h3>
          <p className="text-xs text-slate-500">{card.subtitle}</p>
        </div>
        {card.isScratched ? (
          <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
        ) : (
          <Ticket className="w-6 h-6 text-teal-600 shrink-0" />
        )}
      </div>

      {/* Scratch Foil Area */}
      <div className="relative h-36 rounded-2xl overflow-hidden bg-gradient-to-br from-emerald-50 via-white to-teal-50 border border-emerald-200 flex flex-col items-center justify-center select-none">
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Wallet Reward</p>
        <p className="text-3xl font-extrabold text-emerald-900 mt-1">
          {card.isScratched ? formatINR(card.rewardAmount) : '₹••'}
        </p>
        <p className="text-[11px] font-medium text-slate-500 mt-1">
          {card.isScratched ? `Credited on ${formatDate(card.scratchedAt)}` : 'Swipe foil to unlock'}
        </p>

        {!card.isScratched && (
          <canvas
            ref={canvasRef}
            width={360}
            height={144}
            onMouseDown={(e) => {
              drawingRef.current = true;
              scratchAt(e.clientX, e.clientY);
            }}
            onMouseMove={(e) => {
              if (drawingRef.current) scratchAt(e.clientX, e.clientY);
            }}
            onMouseUp={() => {
              drawingRef.current = false;
            }}
            onMouseLeave={() => {
              drawingRef.current = false;
            }}
            onTouchStart={(e) => {
              drawingRef.current = true;
              if (e.touches[0]) scratchAt(e.touches[0].clientX, e.touches[0].clientY);
            }}
            onTouchMove={(e) => {
              if (drawingRef.current && e.touches[0]) {
                scratchAt(e.touches[0].clientX, e.touches[0].clientY);
              }
            }}
            onTouchEnd={() => {
              drawingRef.current = false;
            }}
            className="absolute inset-0 w-full h-full cursor-pointer touch-none"
          />
        )}
      </div>

      {!card.isScratched && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-400 inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Expires {formatDate(card.expiresAt)}
          </span>
          <button
            type="button"
            disabled={revealing}
            onClick={() => onReveal(card._id)}
            className="px-4 py-1.5 rounded-full btn-primary-gradient text-white text-xs font-bold shadow-sm disabled:opacity-60"
          >
            {revealing ? 'Claiming...' : scratchedPct > 5 ? `Claim (${scratchedPct}%)` : 'Tap to Scratch'}
          </button>
        </div>
      )}
    </div>
  );
}

export default function ScratchCardPage() {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [claimingDaily, setClaimingDaily] = useState(false);
  const [revealingId, setRevealingId] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['scratch-cards'],
    queryFn: () => api.get('/scratch-cards').then((r) => r.data),
  });

  const cards = data?.cards || [];
  const dailyIssuedToday = Boolean(data?.dailyIssuedToday);
  const dailySchedule = data?.dailySchedule || null;
  const loading = isLoading && cards.length === 0;

  const handleClaimDaily = async () => {
    setClaimingDaily(true);
    try {
      const { data: resData } = await api.post('/scratch-cards/claim-daily');
      showToast(resData.message, 'success');
      await queryClient.invalidateQueries({ queryKey: ['scratch-cards'] });
    } catch (err) {
      showToast(extractApiError(err, 'Daily card already claimed.'), 'info');
    } finally {
      setClaimingDaily(false);
    }
  };

  const handleReveal = async (cardId) => {
    setRevealingId(cardId);
    try {
      const { data: resData } = await api.post(`/scratch-cards/${cardId}/reveal`);
      showToast(resData.message, 'success');
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({ queryKey: ['scratch-cards'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet'] }),
      ]);
    } catch (err) {
      showToast(extractApiError(err, 'Unable to reveal scratch card.'), 'error');
    } finally {
      setRevealingId(null);
    }
  };

  return (
    <AppShell>
      <header className="hero-gradient hero-dots pt-6 pb-12 px-4 sm:px-6 text-white rounded-b-[32px]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-200">
              Investor Loyalty Rewards
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight mt-0.5 flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-emerald-300" />
              <span>Scratch Cards</span>
            </h1>
          </div>

          <button
            type="button"
            disabled={dailyIssuedToday || claimingDaily}
            onClick={handleClaimDaily}
            className="px-4 py-2 rounded-full bg-white text-emerald-950 font-extrabold text-xs shadow-md disabled:opacity-60 hover:bg-emerald-50 transition-colors shrink-0"
          >
            {dailyIssuedToday
              ? 'Today Claimed ✓'
              : claimingDaily
              ? 'Unlocking...'
              : dailySchedule?.nextDay
              ? `Get Day ${dailySchedule.nextDay} Card`
              : 'Get Daily Card'}
          </button>
        </div>
      </header>

      <div className="px-4 sm:px-6 -mt-6 pb-10 space-y-5">
        {dailySchedule?.days?.length > 0 && (
          <section className="bg-white rounded-[26px] shadow-card border border-emerald-100 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  <span>{dailySchedule.totalDays}-Day Daily Scratch Schedule</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Claim daily &amp; scratch your card to reveal today’s reward — Day{' '}
                  {dailySchedule.totalDays} holds the final bonus!
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold">
                {dailySchedule.completedDays} / {dailySchedule.totalDays} Claimed
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {dailySchedule.days.map((item) => {
                const isScratched = item.status === 'scratched';
                const isUnscratched = item.status === 'unscratched';
                const isReady = item.status === 'ready';
                return (
                  <button
                    key={item.day}
                    type="button"
                    disabled={!isReady || claimingDaily}
                    onClick={() => isReady && handleClaimDaily()}
                    className={`rounded-2xl px-1 py-2 sm:p-2.5 border text-center transition-all flex flex-col items-center justify-center gap-0.5 ${
                      isScratched
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : isUnscratched
                        ? 'bg-teal-50 border-teal-400 text-teal-900'
                        : isReady
                        ? 'bg-gradient-to-br from-emerald-600 to-teal-600 border-emerald-700 text-white shadow-sm hover:scale-[1.03] cursor-pointer'
                        : item.isFinalDay
                        ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                        : 'bg-surface-soft border-slate-200 text-slate-600'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-bold uppercase whitespace-nowrap ${
                        isReady ? 'text-emerald-100' : item.isFinalDay ? 'text-amber-700' : 'text-slate-400'
                      }`}
                    >
                      Day {item.day}
                    </span>
                    <span className="text-sm sm:text-base font-extrabold leading-tight">
                      {isScratched && item.rewardAmount !== null ? formatINR(item.rewardAmount) : '₹••'}
                    </span>
                    <span className="text-[9px] font-bold inline-flex items-center gap-0.5 mt-0.5 whitespace-nowrap">
                      {isScratched ? (
                        <>
                          <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                          <span>Done</span>
                        </>
                      ) : isUnscratched ? (
                        <span>Scratch</span>
                      ) : isReady ? (
                        <span>Claim</span>
                      ) : item.isFinalDay ? (
                        <>
                          <Trophy className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                          <span>Final</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          <span>Next</span>
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[1, 2].map((n) => (
              <div key={n} className="bg-white rounded-[26px] h-56 animate-pulse shadow-card" />
            ))}
          </div>
        ) : cards.length === 0 ? (
          <div className="bg-white rounded-[26px] p-8 text-center shadow-card border border-emerald-100">
            <Ticket className="w-10 h-10 text-emerald-600 mx-auto" />
            <h2 className="mt-3 text-base font-extrabold text-slate-900">No Scratch Cards Yet</h2>
            <p className="mt-1 text-xs text-slate-500">
              Claim your daily check-in scratch card above or activate your first property plan!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {cards.map((card) => (
              <InteractiveScratchTile
                key={card._id}
                card={card}
                onReveal={handleReveal}
                revealing={revealingId === card._id}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
