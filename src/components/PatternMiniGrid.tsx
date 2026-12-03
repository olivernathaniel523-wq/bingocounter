import React from 'react';
import { Star } from 'lucide-react';
import { BINGO_COLUMNS } from '../lib/bingoEngine.ts';

interface PatternMiniGridProps {
  mask: boolean[][];
  centerFreeEnabled?: boolean;
  size?: 'xs' | 'sm' | 'md';
  variant?: 'crimson' | 'emerald';
  showHeader?: boolean;
  interactive?: boolean;
  onToggleCell?: (row: number, col: number) => void;
}

export const PatternMiniGrid: React.FC<PatternMiniGridProps> = ({
  mask,
  centerFreeEnabled = true,
  size = 'md',
  variant = 'crimson',
  showHeader = true,
  interactive = false,
  onToggleCell,
}) => {
  const activeBg = variant === 'crimson' ? 'bg-[#B91C1C] text-white' : 'bg-[#065F46] text-white';
  const inactiveBg = 'bg-neutral-200/80 text-neutral-400';

  if (size === 'xs') {
    return (
      <div className="grid grid-cols-5 gap-[2px] shrink-0" aria-hidden="true">
        {mask.map((row, r) =>
          row.map((active, c) => (
            <span
              key={`${r}-${c}`}
              className={`block h-1.5 w-1.5 rounded-[1px] ${
                active ? (variant === 'crimson' ? 'bg-[#B91C1C]' : 'bg-[#065F46]') : 'bg-neutral-200'
              }`}
            />
          )),
        )}
      </div>
    );
  }

  const cellSizeClass = size === 'sm' ? 'h-4 w-4' : 'h-[18px] w-[18px]';
  const starClass = size === 'sm' ? 'h-2.5 w-2.5' : 'h-2.5 w-2.5';

  return (
    <div className="inline-flex flex-col items-center shrink-0">
      {showHeader && (
        <div className="mb-1 grid grid-cols-5 gap-1 w-full">
          {BINGO_COLUMNS.map((letter) => (
            <span
              key={letter}
              className="text-center font-mono text-[9px] font-bold text-neutral-500 leading-none"
            >
              {letter}
            </span>
          ))}
        </div>
      )}
      <div className="grid grid-cols-5 gap-1">
        {mask.map((row, r) =>
          row.map((active, c) => {
            const isCenter = r === 2 && c === 2;
            const classes = `${cellSizeClass} flex items-center justify-center rounded-[3px] transition-colors ${
              active ? activeBg : inactiveBg
            } ${interactive ? 'cursor-pointer hover:opacity-85' : ''}`;

            if (interactive && onToggleCell) {
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => onToggleCell(r, c)}
                  title={`Toggle row ${r + 1}, col ${BINGO_COLUMNS[c]}`}
                  className={classes}
                >
                  {isCenter && centerFreeEnabled && (
                    <Star className={`${starClass} fill-current`} />
                  )}
                </button>
              );
            }

            return (
              <span key={`${r}-${c}`} className={classes}>
                {isCenter && centerFreeEnabled && (
                  <Star className={`${starClass} fill-current`} />
                )}
              </span>
            );
          }),
        )}
      </div>
    </div>
  );
};
