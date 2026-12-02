import React, { useEffect } from 'react';
import {
  Trophy,
  Crown,
  Sparkles,
  Star,
  Award,
  Handshake,
  Shield,
  BookOpen,
  Puzzle,
  CheckCircle2,
  X,
} from 'lucide-react';
import { Chessboard } from './Chessboard';
import { chessAudio } from '../utils/sound';
import { resolveCelebrationName } from '../utils/celebrationHelpers';

export type CelebrationType =
  | 'engine_win'
  | 'engine_loss'
  | 'engine_draw'
  | 'solo_win'
  | 'solo_draw'
  | 'variation_complete'
  | 'puzzle_solved';

export interface CelebrationAction {
  id?: string;
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'accent' | 'secondary';
  icon?: React.ReactNode;
}

export interface CelebrationStat {
  label: string;
  value: string;
}

export interface CelebrationOverlayProps {
  isOpen: boolean;
  type: CelebrationType;
  userName?: string | null;
  // Optional overrides & context data
  winnerLabel?: string; // e.g., "PLAYER 1 WINS!" / "PLAYER 2 WINS!"
  winnerName?: string; // e.g., custom player name in Solo Chess
  winningColor?: 'w' | 'b' | null;
  reason?: string;
  openingName?: string;
  variationName?: string;
  movesLearned?: number;
  puzzleNumber?: number;
  puzzleMotif?: string;
  finalFen?: string;
  lastMove?: { from: string; to: string } | null;
  flipped?: boolean;
  boardTheme?: string;
  stats?: CelebrationStat[];
  actions: CelebrationAction[];
  onClose?: () => void;
}

const CONFETTI_PARTICLES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 37 + 4) % 94}%`,
  delay: `${(i % 7) * 0.12}s`,
  duration: `${1.8 + (i % 5) * 0.32}s`,
  color: ['#fbbf24', '#38bdf8', '#34d399', '#f472b6', '#a78bfa', '#f97316'][i % 6],
  size: i % 3 === 0 ? 10 : 7,
}));

const FIREWORK_BURSTS = [
  { id: 1, top: '14%', left: '16%', color: '#fbbf24', delay: '0.05s' },
  { id: 2, top: '18%', right: '14%', color: '#38bdf8', delay: '0.35s' },
  { id: 3, top: '36%', left: '10%', color: '#f472b6', delay: '0.65s' },
  { id: 4, top: '34%', right: '10%', color: '#34d399', delay: '0.9s' },
];

const STAR_BURSTS = [
  { id: 1, top: '10%', left: '14%', delay: '0.05s' },
  { id: 2, top: '12%', right: '14%', delay: '0.2s' },
  { id: 3, top: '26%', left: '8%', delay: '0.35s' },
  { id: 4, top: '26%', right: '8%', delay: '0.5s' },
];

export const CelebrationOverlay: React.FC<CelebrationOverlayProps> = ({
  isOpen,
  type,
  userName,
  winnerLabel,
  winnerName,
  winningColor,
  reason,
  openingName,
  variationName,
  movesLearned,
  puzzleNumber,
  puzzleMotif,
  finalFen,
  lastMove,
  flipped = false,
  boardTheme = 'maple',
  stats = [],
  actions,
  onClose,
}) => {
  const displayName = resolveCelebrationName(userName);

  // Trigger subtle celebration sound once when opened (strictly respects soundEnabled)
  useEffect(() => {
    if (!isOpen) return;
    if (type === 'engine_win' || type === 'solo_win') {
      chessAudio.playVictoryFanfare();
    } else if (type === 'puzzle_solved' || type === 'variation_complete') {
      chessAudio.playPuzzleSolvedChime();
    } else {
      chessAudio.playEncouragementChime();
    }
  }, [isOpen, type]);

  if (!isOpen) return null;

  const showConfetti =
    type === 'engine_win' || type === 'solo_win' || type === 'puzzle_solved';
  const showFireworks = type === 'engine_win';
  const showStars = type === 'puzzle_solved' || type === 'variation_complete';

  const getActionClass = (variant: CelebrationAction['variant'] = 'secondary') => {
    if (variant === 'primary') {
      return 'bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-zinc-950 font-black shadow-lg shadow-amber-500/20';
    }
    if (variant === 'accent') {
      return 'bg-gradient-to-r from-cyan-400 to-sky-500 hover:from-cyan-300 hover:to-sky-400 text-zinc-950 font-black shadow-lg shadow-cyan-500/20';
    }
    return 'border border-zinc-700 bg-zinc-800/90 hover:bg-zinc-700 text-zinc-100 font-bold';
  };

  // Card styling tailored to each activity's unique visual identity
  const cardThemeClass =
    type === 'engine_win'
      ? 'border-amber-400/70 bg-gradient-to-b from-[#241d10] via-[#171622] to-[#10121b] shadow-[0_0_55px_rgba(251,191,36,0.35)]'
      : type === 'engine_loss'
      ? 'border-indigo-400/45 bg-gradient-to-b from-[#17192d] via-[#141624] to-[#10121b] shadow-[0_0_35px_rgba(99,102,241,0.22)]'
      : type === 'engine_draw' || type === 'solo_draw'
      ? 'border-cyan-400/50 bg-gradient-to-b from-[#11202c] via-[#131824] to-[#10121b] shadow-[0_0_35px_rgba(56,189,248,0.24)]'
      : type === 'solo_win'
      ? 'border-rose-400/60 bg-gradient-to-b from-[#261425] via-[#181524] to-[#10121b] shadow-[0_0_50px_rgba(244,63,94,0.3)]'
      : type === 'variation_complete'
      ? 'border-emerald-400/60 bg-gradient-to-b from-[#10241d] via-[#131a22] to-[#10121b] shadow-[0_0_50px_rgba(52,211,153,0.28)]'
      : 'border-purple-400/65 bg-gradient-to-b from-[#211430] via-[#161526] to-[#10121b] shadow-[0_0_50px_rgba(168,85,247,0.32)]';

  return (
    <div
      data-testid={`celebration-overlay-${type}`}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/78 backdrop-blur-[3px] p-3 sm:p-4 overflow-hidden"
    >
      {/* Lightweight GPU-accelerated keyframes (Android friendly) */}
      <style>{`
        @keyframes celebZoomIn {
          0% { transform: scale(0.84) translateY(16px); opacity: 0; }
          65% { transform: scale(1.02) translateY(-2px); opacity: 1; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        @keyframes celebTextRise {
          0% { transform: translateY(10px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
        @keyframes celebConfettiFall {
          0% { transform: translateY(-10vh) rotate(0deg); opacity: 1; }
          82% { opacity: 1; }
          100% { transform: translateY(105vh) rotate(520deg); opacity: 0; }
        }
        @keyframes celebFireworkRing {
          0% { transform: scale(0.2); opacity: 0.95; }
          70% { transform: scale(1.65); opacity: 0.45; }
          100% { transform: scale(2.1); opacity: 0; }
        }
        @keyframes celebTrophyFloat {
          0%, 100% { transform: translateY(0) scale(1); }
          50% { transform: translateY(-6px) scale(1.06); }
        }
        @keyframes celebSpotlightSpin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes celebStarPop {
          0% { transform: scale(0) rotate(-30deg); opacity: 0; }
          60% { transform: scale(1.2) rotate(12deg); opacity: 1; }
          100% { transform: scale(1) rotate(0deg); opacity: 0.9; }
        }
      `}</style>

      {/* Confetti Layer (Engine Win, Solo Win, Puzzle Solved) */}
      {showConfetti && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          {CONFETTI_PARTICLES.map((p) => (
            <span
              key={p.id}
              style={{
                position: 'absolute',
                top: '-14px',
                left: p.left,
                width: `${p.size}px`,
                height: `${p.size * 1.4}px`,
                backgroundColor: p.color,
                borderRadius: '2px',
                animation: `celebConfettiFall ${p.duration} ease-in ${p.delay} 2 forwards`,
              }}
            />
          ))}
        </div>
      )}

      {/* Fireworks Layer (Exclusive to Play With Engine Grand Victory) */}
      {showFireworks && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          {FIREWORK_BURSTS.map((fw) => (
            <div
              key={fw.id}
              style={{
                position: 'absolute',
                top: fw.top,
                left: fw.left,
                right: fw.right,
                width: '72px',
                height: '72px',
                borderRadius: '9999px',
                border: `3px dashed ${fw.color}`,
                boxShadow: `0 0 24px ${fw.color}`,
                animation: `celebFireworkRing 1.5s ease-out ${fw.delay} 2 forwards`,
              }}
            />
          ))}
        </div>
      )}

      {/* Main Celebration Card */}
      <div
        style={{ animation: 'celebZoomIn 360ms cubic-bezier(0.2, 0.9, 0.25, 1) forwards' }}
        className={`relative z-10 w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border p-5 sm:p-6 text-center space-y-4 ${cardThemeClass}`}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close celebration"
            className="absolute right-3 top-3 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100 cursor-pointer transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {/* Starburst Accents (Puzzle & Variation themes) */}
        {showStars &&
          STAR_BURSTS.map((st) => (
            <Star
              key={st.id}
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: st.top,
                left: st.left,
                right: st.right,
                animation: `celebStarPop 600ms ease-out ${st.delay} both`,
              }}
              className={`h-4 w-4 pointer-events-none ${
                type === 'puzzle_solved'
                  ? 'text-purple-300 fill-purple-400/50'
                  : 'text-amber-300 fill-amber-400/50'
              }`}
            />
          ))}

        {/* ================= THEME 1: PLAY WITH ENGINE VICTORY ================= */}
        {type === 'engine_win' && (
          <>
            <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-amber-400/25 blur-xl animate-pulse" />
              <div
                style={{ animation: 'celebTrophyFloat 2.2s ease-in-out infinite' }}
                className="relative flex h-18 w-18 items-center justify-center rounded-2xl border-2 border-amber-300/70 bg-gradient-to-br from-amber-400/30 to-yellow-600/20 text-amber-300 shadow-lg shadow-amber-500/30"
              >
                <Trophy className="h-10 w-10 text-amber-300 drop-shadow" />
                <Crown className="absolute -top-3 h-5 w-5 text-yellow-200 fill-amber-300" />
              </div>
            </div>

            <div style={{ animation: 'celebTextRise 420ms ease-out 80ms both' }} className="space-y-1.5">
              <div className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">
                CONGRATULATIONS!
              </div>
              <h3 className="text-2xl sm:text-3xl font-black break-words bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent">
                You Won, Mr. {displayName}!
              </h3>
              {reason && <p className="text-xs font-semibold text-zinc-300">{reason}</p>}
            </div>
          </>
        )}

        {/* ================= ENGINE LOSS (ENCOURAGING, NO VICTORY ANIMATION) ================= */}
        {type === 'engine_loss' && (
          <>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-indigo-400/40 bg-indigo-500/15 text-indigo-300">
              <Shield className="h-8 w-8" />
            </div>
            <div style={{ animation: 'celebTextRise 380ms ease-out both' }} className="space-y-1.5">
              <h3 className="text-xl sm:text-2xl font-black break-words text-indigo-200">
                GOOD GAME, {displayName}!
              </h3>
              <p className="text-sm font-medium text-zinc-300">
                Every game makes you stronger. Keep improving!
              </p>
              {reason && <p className="text-xs text-zinc-400">{reason}</p>}
            </div>
          </>
        )}

        {/* ================= ENGINE DRAW (BALANCED BATTLE) ================= */}
        {type === 'engine_draw' && (
          <>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/45 bg-cyan-500/15 text-cyan-300">
              <Handshake className="h-8 w-8" />
            </div>
            <div style={{ animation: 'celebTextRise 380ms ease-out both' }} className="space-y-1.5">
              <h3 className="text-xl sm:text-2xl font-black break-words text-cyan-200">
                WELL PLAYED, {displayName}!
              </h3>
              <p className="text-sm font-medium text-zinc-300">An evenly matched battle!</p>
              {reason && <p className="text-xs text-zinc-400">{reason}</p>}
            </div>
          </>
        )}

        {/* ================= THEME 2: SOLO CHESS TWO-PLAYER VICTORY ================= */}
        {type === 'solo_win' && (
          <>
            <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
              <div
                aria-hidden="true"
                style={{ animation: 'celebSpotlightSpin 10s linear infinite' }}
                className="absolute inset-0 rounded-full border-2 border-dashed border-rose-400/50 bg-rose-500/10"
              />
              <div
                style={{ animation: 'celebTrophyFloat 2s ease-in-out infinite' }}
                className="relative flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-300/70 bg-gradient-to-br from-rose-500/25 to-amber-500/25 text-4xl shadow-lg"
              >
                <span aria-hidden="true">{winningColor === 'b' ? '♚' : '♔'}</span>
              </div>
            </div>

            <div style={{ animation: 'celebTextRise 400ms ease-out 60ms both' }} className="space-y-1.5">
              <div className="text-xs font-black uppercase tracking-[0.22em] text-rose-300">
                CONGRATULATIONS!
              </div>
              <h3 className="text-2xl sm:text-3xl font-black bg-gradient-to-r from-amber-200 via-rose-200 to-amber-300 bg-clip-text text-transparent">
                {winnerLabel || 'PLAYER 1 WINS!'}
              </h3>
              {winnerName && (
                <p className="text-sm font-bold text-white break-words">
                  Winner: <span className="text-amber-300">{winnerName}</span>
                </p>
              )}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {winningColor && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-0.5 text-xs font-bold text-amber-200">
                    <Crown className="h-3.5 w-3.5" />
                    {winningColor === 'w' ? 'White Wins' : 'Black Wins'}
                  </span>
                )}
                {reason && (
                  <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-xs font-semibold text-zinc-300">
                    {reason}
                  </span>
                )}
              </div>
            </div>
          </>
        )}

        {/* ================= SOLO CHESS DRAW (BALANCED DUAL-KING) ================= */}
        {type === 'solo_draw' && (
          <>
            <div className="mx-auto flex items-center justify-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/10 text-2xl">
                ♔
              </span>
              <Handshake className="h-6 w-6 text-cyan-300" />
              <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/10 text-2xl">
                ♚
              </span>
            </div>
            <div style={{ animation: 'celebTextRise 380ms ease-out both' }} className="space-y-1">
              <div className="text-xs font-black uppercase tracking-[0.22em] text-cyan-300">
                WELL PLAYED!
              </div>
              <h3 className="text-2xl sm:text-3xl font-black text-white">IT&apos;S A DRAW!</h3>
              {reason && <p className="text-xs font-semibold text-zinc-400">{reason}</p>}
            </div>
          </>
        )}

        {/* ================= THEME 3: OPENING VARIATION COMPLETION ================= */}
        {type === 'variation_complete' && (
          <>
            <div className="flex items-center justify-center gap-2">
              <div
                style={{ animation: 'celebTrophyFloat 2.4s ease-in-out infinite' }}
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/60 bg-emerald-500/15 text-emerald-300 shadow-md shadow-emerald-500/20"
              >
                <Award className="h-7 w-7 text-amber-300" />
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Variation Mastered
              </span>
            </div>

            <div style={{ animation: 'celebTextRise 400ms ease-out 60ms both' }} className="space-y-1">
              <h3 className="text-xl sm:text-2xl font-black break-words bg-gradient-to-r from-emerald-200 via-amber-200 to-emerald-300 bg-clip-text text-transparent">
                EXCELLENT WORK, {displayName}!
              </h3>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Variation Successfully Completed!
              </p>
            </div>

            {/* Chessboard Preview with Final Move Highlighted */}
            {finalFen && (
              <div className="mx-auto w-full max-w-[200px] rounded-xl ring-2 ring-emerald-400/60 shadow-lg shadow-emerald-500/20 overflow-hidden">
                <Chessboard
                  fen={finalFen}
                  flipped={flipped}
                  theme={boardTheme}
                  lastMove={lastMove}
                  interactive={false}
                />
              </div>
            )}

            {/* Opening & Variation Details */}
            <div className="rounded-xl border border-emerald-500/30 bg-black/30 p-3 space-y-1 text-xs">
              {openingName && (
                <div className="flex items-center justify-center gap-1.5 font-black text-amber-300 text-sm">
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>{openingName}</span>
                </div>
              )}
              {variationName && (
                <div className="font-bold text-zinc-100">{variationName}</div>
              )}
              {typeof movesLearned === 'number' && movesLearned > 0 && (
                <div className="text-emerald-300 font-semibold">
                  {movesLearned} Moves Successfully Learned!
                </div>
              )}
            </div>
          </>
        )}

        {/* ================= THEME 4: PUZZLE COMPLETION ================= */}
        {type === 'puzzle_solved' && (
          <>
            <div className="flex items-center justify-center gap-2">
              <div
                style={{ animation: 'celebTrophyFloat 2s ease-in-out infinite' }}
                className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-purple-400/60 bg-gradient-to-br from-purple-500/25 to-amber-500/20 text-amber-300 shadow-lg shadow-purple-500/25"
              >
                <Puzzle className="h-7 w-7 text-purple-200" />
              </div>
            </div>

            <div style={{ animation: 'celebTextRise 380ms ease-out 50ms both' }} className="space-y-1">
              <h3 className="text-xl sm:text-2xl font-black break-words bg-gradient-to-r from-purple-200 via-amber-200 to-cyan-200 bg-clip-text text-transparent">
                BRILLIANT, {displayName}!
              </h3>
              <p className="text-xs font-bold uppercase tracking-wider text-purple-300">
                Puzzle Solved Successfully!
              </p>
              {(puzzleNumber || puzzleMotif) && (
                <p className="text-xs text-zinc-300">
                  {puzzleNumber ? `Puzzle #${puzzleNumber}` : ''}
                  {puzzleNumber && puzzleMotif ? ' · ' : ''}
                  {puzzleMotif || ''}
                </p>
              )}
            </div>

            {/* Tactical Final Position Preview with Glowing Move Highlight */}
            {finalFen && (
              <div className="mx-auto w-full max-w-[190px] rounded-xl ring-2 ring-purple-400/70 shadow-lg shadow-purple-500/25 overflow-hidden">
                <Chessboard
                  fen={finalFen}
                  flipped={flipped}
                  theme={boardTheme}
                  lastMove={lastMove}
                  interactive={false}
                />
              </div>
            )}
          </>
        )}

        {/* Optional Stats Row */}
        {stats.length > 0 && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            {stats.map((s) => (
              <div
                key={s.label}
                className="rounded-lg border border-zinc-800 bg-black/30 px-2.5 py-1.5 text-center"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  {s.label}
                </div>
                <div className="text-xs font-black text-zinc-100">{s.value}</div>
              </div>
            ))}
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-1 gap-2 pt-1">
          {actions.map((action, idx) => (
            <button
              key={`${action.label}-${idx}`}
              id={action.id}
              type="button"
              onClick={action.onClick}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm transition-all cursor-pointer ${getActionClass(
                action.variant
              )}`}
            >
              {action.icon}
              <span>{action.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
