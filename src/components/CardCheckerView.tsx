import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Grid,
  LayoutGrid,
  Pencil,
  Search,
} from 'lucide-react';
import { evaluateCard, formatBallLabel, getBallLetter } from '../lib/bingoEngine.ts';
import { getPatternById } from '../lib/patterns.ts';
import { AuthUser, BingoCard, BingoSessionState, CardEvaluation } from '../types/bingo.ts';
import { BingoCardView } from './BingoCardView.tsx';
import { CalledBoardModal, ManualCardCheckerModal } from './Modals.tsx';
import { PatternMiniGrid } from './PatternMiniGrid.tsx';

type FilterTab = 'all' | 'winners' | '1-away' | '3-to-go' | 'pinned';

interface CardCheckerViewProps {
  state: BingoSessionState;
  user: AuthUser | null;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onLogout: () => Promise<void>;
  onTogglePin: (cardId: string) => Promise<unknown>;
  onSubmitClaim: (payload: { cardId: string; label: string; grid: number[][] }) => Promise<unknown>;
  onRegisterCard?: (cards: Array<{ id: string; label: string; grid: number[][] }>) => Promise<unknown>;
}

export const CardCheckerView: React.FC<CardCheckerViewProps> = ({
  state,
  user,
  onOpenAuth,
  onLogout,
  onTogglePin,
  onSubmitClaim,
  onRegisterCard,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [viewMode, setViewMode] = useState<'standard' | 'compact'>('compact');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCalledBoard, setShowCalledBoard] = useState(false);
  const [showManualChecker, setShowManualChecker] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const activePattern = useMemo(
    () => getPatternById(state.activePatternId, state.customMask),
    [state.activePatternId, state.customMask],
  );

  const evaluatedCards = useMemo(() => {
    const items: Array<{ card: BingoCard; evaluation: CardEvaluation }> = state.cards.map(
      (card) => ({
        card,
        evaluation: evaluateCard(
          card,
          state.calledNumbers,
          state.activePatternId,
          state.customMask,
          state.centerFreeEnabled,
        ),
      }),
    );

    // Sort live by proximity to winning (Winners first, then fewest remaining, then most total hits)
    items.sort((a, b) => {
      if (a.evaluation.remaining !== b.evaluation.remaining) {
        return a.evaluation.remaining - b.evaluation.remaining;
      }
      if (b.evaluation.totalMatched !== a.evaluation.totalMatched) {
        return b.evaluation.totalMatched - a.evaluation.totalMatched;
      }
      return a.card.id.localeCompare(b.card.id);
    });

    return items;
  }, [
    state.cards,
    state.calledNumbers,
    state.activePatternId,
    state.customMask,
    state.centerFreeEnabled,
  ]);

  const counts = useMemo(() => {
    let winners = 0;
    let oneAway = 0;
    let threeToGo = 0;
    let pinned = 0;
    for (const item of evaluatedCards) {
      if (item.evaluation.isWinner) winners++;
      else if (item.evaluation.remaining === 1) oneAway++;
      if (!item.evaluation.isWinner && item.evaluation.remaining <= 3) threeToGo++;
      if (item.card.pinned) pinned++;
    }
    return {
      all: evaluatedCards.length,
      winners,
      oneAway,
      threeToGo,
      pinned,
    };
  }, [evaluatedCards]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedCards.filter(({ card, evaluation }) => {
      if (filter === 'winners' && !evaluation.isWinner) return false;
      if (filter === '1-away' && evaluation.remaining !== 1) return false;
      if (filter === '3-to-go' && (evaluation.isWinner || evaluation.remaining > 3)) return false;
      if (filter === 'pinned' && !card.pinned) return false;

      if (q) {
        const matchesMeta =
          card.id.toLowerCase().includes(q) || card.label.toLowerCase().includes(q);
        if (!matchesMeta) return false;
      }
      return true;
    });
  }, [evaluatedCards, filter, searchQuery]);

  const latestBall =
    state.calledNumbers.length > 0
      ? state.calledNumbers[state.calledNumbers.length - 1]
      : null;

  const recentBalls = useMemo(
    () => state.calledNumbers.slice(-5, -1).reverse(),
    [state.calledNumbers],
  );

  const handleClaimCard = async (card: BingoCard) => {
    setClaimingId(card.id);
    try {
      await onSubmitClaim({
        cardId: card.id,
        label: card.label,
        grid: card.grid,
      });
      setToastMsg(`Claim submitted for ${card.id}. Admin Control has been notified.`);
      setTimeout(() => setToastMsg(null), 4000);
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <main className="mx-auto max-w-[1380px] px-4 py-6 sm:px-6 lg:px-8">
      {toastMsg && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-[#065F46]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-emerald-800 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Live Status Banner */}
      <section className="rounded-xl border border-neutral-200 bg-white px-5 py-4 sm:px-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          {/* Left: Latest Ball & Session Meta */}
          <div className="flex items-center gap-4">
            <div
              className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-full border-2 font-mono tabular-nums ${
                latestBall !== null
                  ? 'border-[#B91C1C] bg-red-50 text-[#B91C1C]'
                  : 'border-dashed border-neutral-300 bg-neutral-50 text-neutral-400'
              }`}
            >
              {latestBall !== null ? (
                <>
                  <span className="text-[10px] font-bold leading-none">
                    {getBallLetter(latestBall)}
                  </span>
                  <span className="text-lg font-extrabold leading-tight">{latestBall}</span>
                </>
              ) : (
                <span className="text-base font-semibold">-</span>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
                <span className="tabular-nums">Round {state.round}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[220px]">{state.sessionName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-neutral-700">
                  {state.calledNumbers.length} / 75 called
                </span>
                <span aria-hidden="true">·</span>
                {user ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span>
                      Signed in as <strong className="font-semibold text-neutral-800">{user.username}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onLogout()}
                      className="font-semibold text-neutral-600 hover:text-[#B91C1C] hover:underline cursor-pointer"
                    >
                      Sign out
                    </button>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="font-semibold text-[#065F46] hover:underline cursor-pointer"
                    >
                      Sign in
                    </button>
                    <span>/</span>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('signup')}
                      className="font-semibold text-neutral-700 hover:underline cursor-pointer"
                    >
                      Sign up
                    </button>
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-3">
                <h1 className="font-display text-base font-bold text-neutral-900 sm:text-lg">
                  {latestBall !== null
                    ? `Latest Call: ${formatBallLabel(latestBall)}`
                    : 'Waiting for Admin Call'}
                </h1>

                {recentBalls.length > 0 && (
                  <div className="hidden sm:flex items-center gap-1.5 text-xs text-neutral-500">
                    <span>Prev:</span>
                    {recentBalls.map((n) => (
                      <span
                        key={n}
                        className="rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-neutral-700 tabular-nums"
                      >
                        {formatBallLabel(n)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Active Pattern Mini Box + Board & Manual Check Actions */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-3.5 rounded-xl border border-neutral-200 bg-[#FAFAF9] px-3.5 py-2.5">
              <PatternMiniGrid
                mask={activePattern.previewMask}
                centerFreeEnabled={state.centerFreeEnabled}
                size="sm"
                variant="crimson"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-neutral-900 whitespace-nowrap">
                  {activePattern.name}
                </div>
                <div className="text-[11px] text-neutral-500 whitespace-nowrap">
                  {state.centerFreeEnabled ? 'FREE active' : 'FREE off'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCalledBoard(true)}
              className="rounded-lg border border-neutral-200 bg-white px-4 py-2.5 text-xs font-semibold text-neutral-800 transition-colors hover:bg-neutral-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Called Board (1–75)
            </button>

            <button
              type="button"
              onClick={() => setShowManualChecker(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#171717] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              Check Manual Card
            </button>
          </div>
        </div>
      </section>

      {/* Filter Tabs, View Switch, Search */}
      <section className="mt-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-neutral-200 bg-white p-1">
            {(
              [
                ['all', `All (${counts.all})`],
                ['winners', `Winners (${counts.winners})`],
                ['1-away', `1 Away (${counts.oneAway})`],
                ['3-to-go', `3 to Go (${counts.threeToGo})`],
                ['pinned', `Pinned (${counts.pinned})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                  filter === key
                    ? 'bg-neutral-100 text-neutral-900'
                    : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 rounded-xl border border-neutral-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode('standard')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'standard'
                  ? 'bg-neutral-100 text-neutral-900'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Standard
            </button>
            <button
              type="button"
              onClick={() => setViewMode('compact')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'compact'
                  ? 'bg-neutral-100 text-neutral-900'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
              Compact
            </button>
          </div>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Find card #, serial (CARD-101)..."
            className="w-full rounded-xl border border-neutral-200 bg-white py-2 pl-9 pr-3 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none"
          />
        </div>
      </section>

      {/* Cards Viewport / Empty State */}
      <section className="mt-5">
        {state.cards.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white px-6 py-20 text-center">
            <h2 className="font-display text-sm font-bold text-neutral-900">
              No bingo cards registered yet
            </h2>
            <p className="mt-1.5 max-w-md text-xs text-neutral-500">
              Registered cards will appear here once an admin adds or imports cards, or use Manual Card Check above.
            </p>
            <button
              type="button"
              onClick={() => setShowManualChecker(true)}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              Check a Paper Card Now
            </button>
          </div>
        ) : filteredCards.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white px-6 py-16 text-center">
            <h2 className="font-display text-sm font-bold text-neutral-900">
              No cards match the current filter
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              Try switching back to All ({counts.all}) or clearing your search query.
            </p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setSearchQuery('');
              }}
              className="mt-4 rounded-lg border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 cursor-pointer"
            >
              Show All Cards
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredCards.map(({ card, evaluation }) => (
              <BingoCardView
                key={card.id}
                card={card}
                evaluation={evaluation}
                calledNumbers={state.calledNumbers}
                centerFreeEnabled={state.centerFreeEnabled}
                mode={viewMode}
                onTogglePin={(id) => onTogglePin(id)}
                onClaimBingo={handleClaimCard}
                claiming={claimingId === card.id}
              />
            ))}
          </div>
        )}
      </section>

      {showCalledBoard && (
        <CalledBoardModal
          calledNumbers={state.calledNumbers}
          onClose={() => setShowCalledBoard(false)}
        />
      )}

      {showManualChecker && (
        <ManualCardCheckerModal
          calledNumbers={state.calledNumbers}
          activePatternId={state.activePatternId}
          customMask={state.customMask}
          centerFreeEnabled={state.centerFreeEnabled}
          existingCards={state.cards}
          onClose={() => setShowManualChecker(false)}
          onSubmitClaim={onSubmitClaim}
          onRegisterCard={
            user?.role === 'admin' && onRegisterCard
              ? (card) => onRegisterCard([card])
              : undefined
          }
        />
      )}
    </main>
  );
};
