import React from 'react';
import { Award, CheckCircle2, Star } from 'lucide-react';
import { BINGO_COLUMNS, formatBallLabel, isCellMarked } from '../lib/bingoEngine.ts';
import { BingoCard, CardEvaluation } from '../types/bingo.ts';

interface BingoCardViewProps {
  card: BingoCard;
  evaluation: CardEvaluation;
  calledNumbers: number[];
  centerFreeEnabled: boolean;
  mode: 'standard' | 'compact';
  onTogglePin: (cardId: string) => void;
  onClaimBingo: (card: BingoCard) => void;
  claiming?: boolean;
}

export const BingoCardView: React.FC<BingoCardViewProps> = ({
  card,
  evaluation,
  calledNumbers,
  centerFreeEnabled,
  mode,
  onTogglePin,
  onClaimBingo,
  claiming = false,
}) => {
  const calledSet = new Set(calledNumbers);

  const statusText = evaluation.isWinner
    ? 'Winner'
    : evaluation.remaining === 1
      ? '1 Away'
      : evaluation.remaining <= 3
        ? `${evaluation.remaining} to Go`
        : `${evaluation.remaining} to Go`;

  const statusTextColor = evaluation.isWinner
    ? 'text-[#065F46]'
    : evaluation.remaining === 1
      ? 'text-[#B91C1C]'
      : evaluation.remaining <= 3
        ? 'text-amber-700'
        : 'text-neutral-500';

  if (mode === 'compact') {
    return (
      <div
        className={`flex flex-col justify-between rounded-xl border bg-white p-4 transition-colors ${
          evaluation.isWinner
            ? 'border-emerald-600 bg-emerald-50/20'
            : evaluation.remaining === 1
              ? 'border-[#B91C1C]/40'
              : 'border-neutral-200 hover:border-neutral-300'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold text-neutral-900 tabular-nums">
                {card.id}
              </span>
              <span className="text-neutral-300" aria-hidden="true">·</span>
              <span className={`text-xs font-semibold ${statusTextColor}`}>
                {statusText}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-neutral-500">{card.label}</p>
          </div>
          <button
            type="button"
            onClick={() => onTogglePin(card.id)}
            aria-label={card.pinned ? `Unpin ${card.id}` : `Pin ${card.id}`}
            className={`rounded-md p-1.5 transition-colors cursor-pointer ${
              card.pinned
                ? 'text-amber-500 hover:bg-amber-50'
                : 'text-neutral-300 hover:bg-neutral-100 hover:text-neutral-600'
            }`}
          >
            <Star className={`h-4 w-4 ${card.pinned ? 'fill-current' : ''}`} />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-4">
          <div className="grid grid-cols-5 gap-1 shrink-0" aria-label={`${card.id} progress grid`}>
            {card.grid.map((row, r) =>
              row.map((_, c) => {
                const marked = isCellMarked(card.grid, r, c, calledSet, centerFreeEnabled);
                const needed = evaluation.bestMask[r][c] && !marked;
                return (
                  <span
                    key={`${r}-${c}`}
                    className={`h-3.5 w-3.5 rounded-[2px] ${
                      marked
                        ? 'bg-[#065F46]'
                        : needed
                          ? 'border border-[#B91C1C]/60 bg-red-50'
                          : 'bg-neutral-100'
                    }`}
                  />
                );
              }),
            )}
          </div>

          <div className="min-w-0 flex-1 text-xs">
            <div className="font-mono text-neutral-700 tabular-nums">
              {evaluation.patternMatched}/{evaluation.patternTotal} pattern · {evaluation.totalMatched} hits
            </div>
            {evaluation.neededNumbers.length > 0 ? (
              <div className="mt-1 truncate text-neutral-500 tabular-nums">
                Need:{' '}
                <span className="font-mono font-medium text-neutral-800">
                  {evaluation.neededNumbers.slice(0, 4).map(formatBallLabel).join(', ')}
                  {evaluation.neededNumbers.length > 4
                    ? ` +${evaluation.neededNumbers.length - 4}`
                    : ''}
                </span>
              </div>
            ) : (
              <div className="mt-1 flex items-center gap-1 font-medium text-[#065F46]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Pattern complete</span>
              </div>
            )}
          </div>
        </div>

        {evaluation.isWinner && (
          <button
            type="button"
            disabled={claiming}
            onClick={() => onClaimBingo(card)}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#065F46] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
          >
            <Award className="h-3.5 w-3.5" />
            {claiming ? 'Submitting Claim...' : 'Submit Bingo Claim'}
          </button>
        )}
      </div>
    );
  }

  // Standard Full 5x5 Card View
  return (
    <div
      className={`flex flex-col rounded-xl border bg-white p-4 transition-colors ${
        evaluation.isWinner
          ? 'border-emerald-600'
          : evaluation.remaining === 1
            ? 'border-[#B91C1C]/40'
            : 'border-neutral-200'
      }`}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono text-sm font-bold text-neutral-900 tabular-nums">
              {card.id}
            </span>
            <span className="text-neutral-300" aria-hidden="true">·</span>
            <span className={`font-semibold ${statusTextColor}`}>{statusText}</span>
          </div>
          <p className="mt-0.5 truncate text-xs text-neutral-500">
            {card.label} · {evaluation.totalMatched} matched
          </p>
        </div>

        <button
          type="button"
          onClick={() => onTogglePin(card.id)}
          aria-label={card.pinned ? `Unpin ${card.id}` : `Pin ${card.id}`}
          className={`rounded-md p-1.5 transition-colors cursor-pointer ${
            card.pinned
              ? 'text-amber-500 hover:bg-amber-50'
              : 'text-neutral-300 hover:bg-neutral-100 hover:text-neutral-600'
          }`}
        >
          <Star className={`h-4 w-4 ${card.pinned ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* B I N G O Grid */}
      <div className="overflow-hidden rounded-lg border border-neutral-200">
        <div className="grid grid-cols-5 bg-[#065F46] text-white">
          {BINGO_COLUMNS.map((col) => (
            <div
              key={col}
              className="py-1.5 text-center font-display text-xs font-bold tracking-wider"
            >
              {col}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-5 divide-x divide-y divide-neutral-200 bg-white">
          {card.grid.map((row, r) =>
            row.map((val, c) => {
              const isFree = r === 2 && c === 2 && val === 0;
              const marked = isCellMarked(card.grid, r, c, calledSet, centerFreeEnabled);
              const inBestMask = evaluation.bestMask[r][c];
              const isPatternHit = marked && inBestMask;
              const isNeeded = !marked && inBestMask;

              return (
                <div
                  key={`${r}-${c}`}
                  className={`flex h-10 items-center justify-center font-mono text-sm font-semibold tabular-nums transition-colors ${
                    isPatternHit
                      ? 'bg-[#065F46] text-white'
                      : marked
                        ? 'bg-emerald-100 text-emerald-900'
                        : isNeeded
                          ? 'bg-red-50/70 text-neutral-900 ring-1 ring-inset ring-[#B91C1C]/35'
                          : 'bg-white text-neutral-700'
                  }`}
                >
                  {isFree ? (
                    <span className="text-[10px] font-bold tracking-wide">
                      {centerFreeEnabled ? 'FREE' : '—'}
                    </span>
                  ) : (
                    val
                  )}
                </div>
              );
            }),
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
        {evaluation.isWinner ? (
          <button
            type="button"
            disabled={claiming}
            onClick={() => onClaimBingo(card)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#065F46] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 cursor-pointer"
          >
            <Award className="h-3.5 w-3.5" />
            {claiming ? 'Submitting Claim...' : 'Claim Bingo for Verification'}
          </button>
        ) : (
          <div className="flex w-full items-center justify-between text-neutral-500">
            <span>
              Pattern: <strong className="font-mono text-neutral-800 tabular-nums">{evaluation.patternMatched}/{evaluation.patternTotal}</strong>
            </span>
            {evaluation.neededNumbers.length > 0 && (
              <span className="truncate font-mono text-neutral-700 tabular-nums max-w-[170px]">
                Need {evaluation.neededNumbers.slice(0, 3).map(formatBallLabel).join(', ')}
                {evaluation.neededNumbers.length > 3 ? '…' : ''}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
