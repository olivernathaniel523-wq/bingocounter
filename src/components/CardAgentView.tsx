import React, { useMemo, useState } from 'react';
import {
  Eye,
  FileDown,
  FileUp,
  Lock,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  BINGO_COLUMNS,
  evaluateCard,
  formatBallLabel,
} from '../lib/bingoEngine.ts';
import { getPatternById } from '../lib/patterns.ts';
import { exportCardsToPdf } from '../lib/pdfTools.ts';
import { AuthUser, BingoCard, BingoSessionState } from '../types/bingo.ts';
import {
  AddCustomCardModal,
  CardDesignerModal,
  ImportCardsModal,
} from './Modals.tsx';

interface CardAgentViewProps {
  state: BingoSessionState;
  sessionExists: boolean;
  user: AuthUser;
  onLogout: () => Promise<void>;
  onGenerateCards: (count: number) => Promise<unknown>;
  onAddCards: (
    cards: Array<Pick<BingoCard, 'grid'> & Partial<Pick<BingoCard, 'id' | 'label'>>>,
  ) => Promise<unknown>;
  onTogglePin: (cardId: string) => Promise<unknown>;
  onDeleteCard: (cardId: string) => Promise<unknown>;
  onDeleteAllCards: () => Promise<unknown>;
}

export const CardAgentView: React.FC<CardAgentViewProps> = ({
  state,
  sessionExists,
  user,
  onLogout,
  onGenerateCards,
  onAddCards,
  onTogglePin,
  onDeleteCard,
  onDeleteAllCards,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showDesigner, setShowDesigner] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [inspectingCard, setInspectingCard] = useState<BingoCard | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const calledSet = useMemo(() => new Set(state.calledNumbers), [state.calledNumbers]);
  const activePattern = useMemo(
    () => getPatternById(state.activePatternId, state.customMask),
    [state.activePatternId, state.customMask],
  );

  const rankedCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = state.cards
      .filter((card) => {
        if (!q) return true;
        return card.id.toLowerCase().includes(q) || card.label.toLowerCase().includes(q);
      })
      .map((card) => ({
        card,
        evaluation: evaluateCard(
          card,
          state.calledNumbers,
          state.activePatternId,
          state.customMask,
          state.centerFreeEnabled,
        ),
      }));

    list.sort((a, b) => {
      if (b.card.createdAt !== a.card.createdAt) {
        return b.card.createdAt - a.card.createdAt;
      }
      return a.card.id.localeCompare(b.card.id);
    });
    return list;
  }, [
    state.cards,
    state.calledNumbers,
    state.activePatternId,
    state.customMask,
    state.centerFreeEnabled,
    searchQuery,
  ]);

  const inspectEvaluation = useMemo(() => {
    if (!inspectingCard) return null;
    return evaluateCard(
      inspectingCard,
      state.calledNumbers,
      state.activePatternId,
      state.customMask,
      state.centerFreeEnabled,
    );
  }, [
    inspectingCard,
    state.calledNumbers,
    state.activePatternId,
    state.customMask,
    state.centerFreeEnabled,
  ]);

  const handleExportSessionPdf = async () => {
    if (state.cards.length === 0) return;
    setExportingPdf(true);
    try {
      await exportCardsToPdf(state.cards, {
        sessionName: state.sessionName,
        cardsPerPage: 4,
        accentColor: 'emerald',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const mutationsDisabled = state.adminLocked || !sessionExists;

  return (
    <main className="mx-auto max-w-[1380px] px-4 py-5 sm:px-6 lg:px-8">
      {/* Header */}
      <section className="flex flex-col gap-3 border-b border-neutral-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
            <span className="font-semibold text-[#065F46]">Card Agent</span>
            <span aria-hidden="true">·</span>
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
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Round {state.round}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{state.cards.length} registered</span>
          </div>
          <h1 className="mt-1 font-display text-xl font-extrabold tracking-tight text-neutral-900 sm:text-2xl">
            Bingo Card Registration
          </h1>
          <p className="mt-0.5 text-xs text-neutral-500">
            Dedicated agent workspace for adding, generating, importing, and exporting cards in{' '}
            <strong className="font-semibold text-neutral-700">{state.sessionName}</strong>.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 self-start rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs text-neutral-600 sm:self-auto">
          <span>Active Pattern:</span>
          <strong className="font-semibold text-neutral-900">{activePattern.name}</strong>
          <span className="text-neutral-300" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-neutral-800">
            {state.calledNumbers.length}/75 called
          </span>
        </div>
      </section>

      {!sessionExists && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          Waiting for a Hall Admin to initialize the active session before new cards can be registered.
        </div>
      )}

      {state.adminLocked && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-[#B91C1C]">
          <Lock className="h-4 w-4 shrink-0" />
          <span>Hall Admin locked this session — card registration and edits are paused.</span>
        </div>
      )}

      {/* Registered Cards Workspace */}
      <section className="mt-5 rounded-xl border border-neutral-200 bg-white p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-neutral-900">
              Registered Cards ({state.cards.length})
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              Cards registered here appear immediately on the live Card Checker and Hall Admin board.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowDesigner(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#065F46] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#047857] whitespace-nowrap cursor-pointer"
            >
              <FileDown className="h-3.5 w-3.5" />
              Card Designer & PDF (10k)
            </button>

            <button
              type="button"
              disabled={state.cards.length === 0 || exportingPdf}
              onClick={handleExportSessionPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <FileDown className="h-3.5 w-3.5" />
              {exportingPdf ? 'Exporting...' : `Export PDF (${state.cards.length})`}
            </button>

            <button
              type="button"
              disabled={mutationsDisabled}
              onClick={() => setShowImport(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5" />
              Import PDF
            </button>

            {confirmDeleteAll ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1">
                <span className="text-[11px] font-semibold text-[#B91C1C]">Delete all?</span>
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteAllCards();
                    setConfirmDeleteAll(false);
                  }}
                  className="rounded bg-[#B91C1C] px-2 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(false)}
                  className="text-[11px] font-medium text-neutral-600 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={mutationsDisabled || state.cards.length === 0}
                onClick={() => setConfirmDeleteAll(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete All
              </button>
            )}

            <button
              type="button"
              disabled={mutationsDisabled}
              onClick={() => onGenerateCards(5)}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Generate 5
            </button>

            <button
              type="button"
              disabled={mutationsDisabled}
              onClick={() => setShowAddCustom(true)}
              className="rounded-lg bg-[#171717] px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              Add Custom Card
            </button>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find registered card ID or label..."
              className="w-full rounded-lg border border-neutral-200 bg-neutral-50/70 py-2 pl-9 pr-3 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-neutral-500">
                <th className="py-2.5 pr-3 font-semibold">Card ID</th>
                <th className="py-2.5 px-3 font-semibold">Label</th>
                <th className="py-2.5 px-3 font-semibold text-right">Matched</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 pl-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rankedCards.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-neutral-500">
                    {state.cards.length === 0 ? (
                      <>
                        0 registered cards. Use <strong className="text-neutral-800">Add Custom Card</strong>,{' '}
                        <strong className="text-neutral-800">Import PDF</strong>, or{' '}
                        <strong className="text-neutral-800">Generate 5</strong> to register cards.
                      </>
                    ) : (
                      'No registered cards match your search.'
                    )}
                  </td>
                </tr>
              ) : (
                rankedCards.map(({ card, evaluation }) => (
                  <tr key={card.id} className="hover:bg-neutral-50/70">
                    <td className="py-2.5 pr-3 font-mono font-bold text-neutral-900 tabular-nums whitespace-nowrap">
                      {card.id}
                    </td>
                    <td className="py-2.5 px-3 text-neutral-700 max-w-[220px] truncate">
                      {card.label}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-neutral-700 tabular-nums whitespace-nowrap">
                      {evaluation.patternMatched}/{evaluation.patternTotal} ({evaluation.totalMatched} hits)
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          evaluation.isWinner
                            ? 'text-[#065F46]'
                            : evaluation.remaining === 1
                              ? 'text-[#B91C1C]'
                              : evaluation.remaining <= 3
                                ? 'text-amber-700'
                                : 'text-neutral-500'
                        }`}
                      >
                        {evaluation.isWinner
                          ? 'Winner'
                          : evaluation.remaining === 1
                            ? '1 Away'
                            : `${evaluation.remaining} to Go`}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setInspectingCard(card)}
                          title="Inspect Card"
                          className="rounded p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onTogglePin(card.id)}
                          title={card.pinned ? 'Unpin' : 'Pin'}
                          className={`rounded p-1.5 cursor-pointer ${
                            card.pinned
                              ? 'text-amber-500 hover:bg-amber-50'
                              : 'text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${card.pinned ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          disabled={mutationsDisabled}
                          onClick={() => onDeleteCard(card.id)}
                          title="Delete Card"
                          className="rounded p-1.5 text-neutral-400 hover:bg-red-50 hover:text-[#B91C1C] disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {showAddCustom && (
        <AddCustomCardModal
          existingCards={state.cards}
          onClose={() => setShowAddCustom(false)}
          onAdd={(card) => onAddCards([card])}
        />
      )}

      {showDesigner && (
        <CardDesignerModal
          sessionName={state.sessionName}
          onClose={() => setShowDesigner(false)}
          onRegisterSample={(cards) => onAddCards(cards)}
        />
      )}

      {showImport && (
        <ImportCardsModal
          onClose={() => setShowImport(false)}
          onImport={(cards) => onAddCards(cards)}
        />
      )}

      {inspectingCard && inspectEvaluation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectingCard(null);
          }}
        >
          <div className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between">
              <div>
                <div className="font-mono text-sm font-bold text-neutral-900">
                  {inspectingCard.id}
                </div>
                <div className="text-xs text-neutral-500">
                  {inspectingCard.label} ·{' '}
                  {inspectEvaluation.isWinner
                    ? 'Winner'
                    : `${inspectEvaluation.remaining} Away`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingCard(null)}
                className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-hidden rounded-lg border border-neutral-200">
              <div className="grid grid-cols-5 bg-[#065F46] text-white">
                {BINGO_COLUMNS.map((col) => (
                  <div key={col} className="py-1.5 text-center font-display text-xs font-bold">
                    {col}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-5 divide-x divide-y divide-neutral-200">
                {inspectingCard.grid.map((row, r) =>
                  row.map((val, c) => {
                    const isFree = r === 2 && c === 2 && val === 0;
                    const marked = isFree
                      ? state.centerFreeEnabled
                      : calledSet.has(val);
                    const inMask = inspectEvaluation.bestMask[r][c];
                    return (
                      <div
                        key={`${r}-${c}`}
                        className={`flex h-10 items-center justify-center font-mono text-xs font-bold tabular-nums ${
                          marked && inMask
                            ? 'bg-[#065F46] text-white'
                            : marked
                              ? 'bg-emerald-100 text-emerald-900'
                              : inMask
                                ? 'bg-red-50 text-neutral-900 ring-1 ring-inset ring-[#B91C1C]/40'
                                : 'bg-white text-neutral-700'
                        }`}
                      >
                        {isFree ? (state.centerFreeEnabled ? 'FREE' : '—') : val}
                      </div>
                    );
                  }),
                )}
              </div>
            </div>

            {inspectEvaluation.neededNumbers.length > 0 && (
              <div className="mt-3 text-xs text-neutral-600">
                Needed to win:{' '}
                <span className="font-mono font-semibold text-neutral-900">
                  {inspectEvaluation.neededNumbers.map(formatBallLabel).join(', ')}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
};
