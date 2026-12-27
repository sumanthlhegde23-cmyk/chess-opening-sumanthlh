import React from 'react';

export interface StreakTierVisual {
  label: string;
  flameFill: string;
  flameInner: string;
  flameStroke: string;
  textColorClass: string;
  pieceSymbol: string | null;
  pieceName: string | null;
  pieceColor: string;
}

/**
 * Exact 10-tier streak flame sequence:
 *   1–10   (and 0): Blue (flame only)
 *   11–25         : Lime Yellow (flame only)
 *   26–99         : Dark Yellow with Pawn inside flame
 *   100–199       : Dark Red (flame only)
 *   200–299       : Dark Red with Pawn inside flame
 *   300–399       : Dark Red with Knight inside flame
 *   400–499       : Dark Red with Bishop inside flame
 *   500–599       : Dark Red with Rook inside flame
 *   600–699       : Dark Dark Blue with Queen inside flame
 *   700+          : Dark Purple with King inside flame
 */
export function getStreakTierVisual(streak: number): StreakTierVisual {
  if (streak >= 700) {
    return {
      label: 'Dark Purple · King',
      flameFill: '#4c1d95',
      flameInner: '#6b21a8',
      flameStroke: '#c084fc',
      textColorClass: 'text-purple-400',
      pieceSymbol: '♚',
      pieceName: 'King',
      pieceColor: '#faf5ff',
    };
  }
  if (streak >= 600) {
    return {
      label: 'Deep Dark Blue · Queen',
      flameFill: '#172554',
      flameInner: '#1e3a8a',
      flameStroke: '#60a5fa',
      textColorClass: 'text-blue-400',
      pieceSymbol: '♛',
      pieceName: 'Queen',
      pieceColor: '#eff6ff',
    };
  }
  if (streak >= 500) {
    return {
      label: 'Dark Red · Rook',
      flameFill: '#7f1d1d',
      flameInner: '#b91c1c',
      flameStroke: '#f87171',
      textColorClass: 'text-red-400',
      pieceSymbol: '♜',
      pieceName: 'Rook',
      pieceColor: '#fef2f2',
    };
  }
  if (streak >= 400) {
    return {
      label: 'Dark Red · Bishop',
      flameFill: '#7f1d1d',
      flameInner: '#b91c1c',
      flameStroke: '#f87171',
      textColorClass: 'text-red-400',
      pieceSymbol: '♝',
      pieceName: 'Bishop',
      pieceColor: '#fef2f2',
    };
  }
  if (streak >= 300) {
    return {
      label: 'Dark Red · Knight',
      flameFill: '#7f1d1d',
      flameInner: '#b91c1c',
      flameStroke: '#f87171',
      textColorClass: 'text-red-400',
      pieceSymbol: '♞',
      pieceName: 'Knight',
      pieceColor: '#fef2f2',
    };
  }
  if (streak >= 200) {
    return {
      label: 'Dark Red · Pawn',
      flameFill: '#7f1d1d',
      flameInner: '#b91c1c',
      flameStroke: '#f87171',
      textColorClass: 'text-red-400',
      pieceSymbol: '♟',
      pieceName: 'Pawn',
      pieceColor: '#fef2f2',
    };
  }
  if (streak >= 100) {
    return {
      label: 'Dark Red Flame',
      flameFill: '#7f1d1d',
      flameInner: '#b91c1c',
      flameStroke: '#f87171',
      textColorClass: 'text-red-400',
      pieceSymbol: null,
      pieceName: null,
      pieceColor: '#fef2f2',
    };
  }
  if (streak >= 26) {
    return {
      label: 'Dark Yellow · Pawn',
      flameFill: '#a16207',
      flameInner: '#ca8a04',
      flameStroke: '#facc15',
      textColorClass: 'text-yellow-500',
      pieceSymbol: '♟',
      pieceName: 'Pawn',
      pieceColor: '#1c1917',
    };
  }
  if (streak >= 11) {
    return {
      label: 'Lime Yellow Flame',
      flameFill: '#a3e635',
      flameInner: '#d9f99d',
      flameStroke: '#bef264',
      textColorClass: 'text-lime-400',
      pieceSymbol: null,
      pieceName: null,
      pieceColor: '#1a2e05',
    };
  }
  // Days 0–10: Blue (flame only)
  return {
    label: 'Blue Flame',
    flameFill: '#2563eb',
    flameInner: '#60a5fa',
    flameStroke: '#93c5fd',
    textColorClass: 'text-blue-400',
    pieceSymbol: null,
    pieceName: null,
    pieceColor: '#eff6ff',
  };
}

interface StreakFlameBadgeProps {
  streak: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 20, fontSize: 10 },
  md: { box: 36, fontSize: 16 },
  lg: { box: 84, fontSize: 34 },
};

export const StreakFlameBadge: React.FC<StreakFlameBadgeProps> = ({
  streak,
  size = 'sm',
  className = '',
}) => {
  const tier = getStreakTierVisual(streak);
  const dims = SIZE_MAP[size];

  return (
    <span
      className={`inline-flex items-center justify-center relative shrink-0 select-none ${className}`}
      style={{ width: dims.box, height: dims.box }}
      title={`${streak} day streak (${tier.label})`}
      aria-label={tier.pieceName ? `${tier.label} streak flame` : tier.label}
    >
      <svg
        viewBox="0 0 32 32"
        width={dims.box}
        height={dims.box}
        className="block overflow-visible"
        aria-hidden="true"
      >
        {/* Outer Flame */}
        <path
          d="M16.5 2.2C17.2 7.2 12.6 9.8 11.4 13.8C10.9 12.4 10.6 10.8 10.9 9.2C7.4 11.8 5.2 15.8 5.4 20.1C5.6 25.6 10.2 29.8 16 29.8C21.9 29.8 26.6 25.4 26.6 19.6C26.6 13.8 22.8 8.9 16.5 2.2Z"
          fill={tier.flameFill}
          stroke={tier.flameStroke}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Inner Glow Core */}
        <path
          d="M16.1 10.2C16.4 13.4 13.8 15.1 13.2 17.5C12.9 16.7 12.8 15.9 13 15.1C11 16.7 9.9 19 10 21.6C10.2 24.9 12.8 27.3 16 27.3C19.3 27.3 22 24.8 22 21.3C22 17.7 19.7 14.3 16.1 10.2Z"
          fill={tier.flameInner}
          opacity="0.72"
        />
      </svg>
      {tier.pieceSymbol && (
        <span
          aria-hidden="true"
          style={{
            color: tier.pieceColor,
            fontSize: `${dims.fontSize}px`,
            lineHeight: 1,
            position: 'absolute',
            top: '57%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            textShadow:
              tier.pieceColor === '#1c1917'
                ? '0 0 2px rgba(254, 240, 138, 0.7)'
                : '0 1px 2px rgba(0, 0, 0, 0.75)',
          }}
        >
          {tier.pieceSymbol}
        </span>
      )}
    </span>
  );
};
