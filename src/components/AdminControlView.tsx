import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  FileDown,
  FileUp,
  Lock,
  Monitor,
  Play,
  Plus,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Star,
  Trash2,
  Undo2,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BINGO_COLUMNS,
  COLUMN_RANGES,
  evaluateCard,
  formatBallLabel,
  getBallLetter,
} from '../lib/bingoEngine.ts';
import { ALL_PATTERNS, getPatternById } from '../lib/patterns.ts';
import { exportCardsToPdf } from '../lib/pdfTools.ts';
import {
  AuthUser,
  AutoDrawInterval,
  BingoCard,
  BingoSessionState,
  ClaimStatus,
  PatternCategory,
  VerificationClaim,
} from '../types/bingo.ts';
import {
  AddCustomCardModal,
  CardDesignerModal,
  DevicesModal,
  ImportCardsModal,
  SettingsModal,
} from './Modals.tsx';
import { PatternMiniGrid } from './PatternMiniGrid.tsx';

interface AdminControlViewProps {
  state: BingoSessionState;
  user: AuthUser;
  onGrantAdmin: (uid: string, email: string) => Promise<unknown>;
  onGrantAgent: (uid: string, email: string) => Promise<unknown>;
  onRevokeDevice: (deviceId: string) => Promise<unknown>;
  onRevokeAllOtherDevices: () => Promise<unknown>;
  onLogout: () => Promise<void>;
  error: string | null;
  onClearError: () => void;
  onRenameSession: (name: string) => Promise<unknown>;
  onUpdateSettings: (patch: {
    soundEnabled?: boolean;
    centerFreeEnabled?: boolean;
    autoDrawIntervalSec?: AutoDrawInterval;
    adminLocked?: boolean;
    newRound?: boolean;
    round?: number;
  }) => Promise<unknown>;
  onDrawBall: () => Promise<unknown>;
  onToggleBall: (num: number) => Promise<unknown>;
  onUndoBall: () => Promise<unknown>;
  onResetCalls: () => Promise<unknown>;
  onSetPattern: (patternId: string, customMask?: boolean[][]) => Promise<unknown>;
  onGenerateCards: (count: number) => Promise<unknown>;
  onAddCards: (
    cards: Array<Pick<BingoCard, 'grid'> & Partial<Pick<BingoCard, 'id' | 'label'>>>,
  ) => Promise<unknown>;
  onTogglePin: (cardId: string) => Promise<unknown>;
  onDeleteCard: (cardId: string) => Promise<unknown>;
  onDeleteAllCards: () => Promise<unknown>;
  onUpdateClaimStatus: (claimId: string, status: ClaimStatus) => Promise<unknown>;
  onDismissClaim: (claimId: string) => Promise<unknown>;
  onClearClaims: () => Promise<unknown>;
}

export const AdminControlView: React.FC<AdminControlViewProps> = ({
  state,
  user,
  onGrantAdmin,
  onGrantAgent,
  onRevokeDevice,
  onRevokeAllOtherDevices,
  onLogout,
  error,
  onClearError,
  onRenameSession,
  onUpdateSettings,
  onDrawBall,
  onToggleBall,
  onUndoBall,
  onResetCalls,
  onSetPattern,
  onGenerateCards,
  onAddCards,
  onTogglePin,
  onDeleteCard,
  onDeleteAllCards,
  onUpdateClaimStatus,
  onDismissClaim,
  onClearClaims,
}) => {
  const [sessionInput, setSessionInput] = useState(state.sessionName);
  const [patternTab, setPatternTab] = useState<PatternCategory>('classic');
  const [showDevices, setShowDevices] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDesigner, setShowDesigner] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [inspectingCard, setInspectingCard] = useState<BingoCard | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [showTabletControls, setShowTabletControls] = useState(false);

  // Sync session name input if changed remotely
  React.useEffect(() => {
    setSessionInput(state.sessionName);
  }, [state.sessionName]);

  const calledSet = useMemo(() => new Set(state.calledNumbers), [state.calledNumbers]);
  const latestBall =
    state.calledNumbers.length > 0
      ? state.calledNumbers[state.calledNumbers.length - 1]
      : null;

  const activePattern = useMemo(
    () => getPatternById(state.activePatternId, state.customMask),
    [state.activePatternId, state.customMask],
  );

  const patternLists = useMemo(() => {
    return {
      classic: ALL_PATTERNS.filter((p) => p.category === 'classic'),
      letters: ALL_PATTERNS.filter((p) => p.category === 'letters'),
      numbers: ALL_PATTERNS.filter((p) => p.category === 'numbers'),
    };
  }, []);

  const rankedCards = useMemo(() => {
    const list = state.cards.map((card) => ({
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
      if (a.evaluation.remaining !== b.evaluation.remaining) {
        return a.evaluation.remaining - b.evaluation.remaining;
      }
      if (b.evaluation.totalMatched !== a.evaluation.totalMatched) {
        return b.evaluation.totalMatched - a.evaluation.totalMatched;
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
  ]);

  const winnerCount = useMemo(
    () => rankedCards.filter((item) => item.evaluation.isWinner).length,
    [rankedCards],
  );

  const handleToggleCustomCell = (r: number, c: number) => {
    if (state.adminLocked) return;
    const nextMask = state.customMask.map((row, ri) =>
      row.map((val, ci) => (ri === r && ci === c ? !val : val)),
    );
    onSetPattern('custom-grid', nextMask);
  };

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

  const handleToggleAdminLock = () => {
    onUpdateSettings({ adminLocked: !state.adminLocked });
  };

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

  return (
    <main className="mx-auto max-w-[1380px] px-4 py-4 sm:px-6 sm:py-5 lg:px-8 xl:py-6">
      {error && (
        <div className="mb-4 flex flex-col gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#B91C1C] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="font-semibold">Firestore notice: {error}</div>
            {(error.toLowerCase().includes('quota') ||
              error.toLowerCase().includes('resource-exhausted')) && (
              <div className="mt-0.5 text-[11px] text-red-900/80">
                The Firebase Spark free tier daily quota has been reached. Quotas reset daily at midnight Pacific Time, or you can upgrade your project plan in the{' '}
                <a
                  href="https://console.firebase.google.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline"
                >
                  Firebase Console
                </a>
                .
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClearError}
            className="self-start font-semibold hover:underline sm:self-auto cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Desktop Session Title & Admin Toolbar (shown inline at top on xl+, toggled on tablet/mobile) */}
      <section className="hidden xl:flex xl:flex-row xl:items-center xl:justify-between gap-4 border-b border-neutral-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
            <span>Admin Control</span>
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
            <span className="font-mono tabular-nums">
              {state.calledNumbers.length} / 75 called
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {winnerCount} registered winner{winnerCount === 1 ? '' : 's'}
            </span>
          </div>
          <h1 className="mt-1 font-display text-xl font-extrabold tracking-tight text-neutral-900 sm:text-2xl">
            Caller & Pattern Control
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={sessionInput}
              disabled={state.adminLocked}
              onChange={(e) => setSessionInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && sessionInput.trim()) {
                  onRenameSession(sessionInput);
                }
              }}
              aria-label="Session Name"
              className="w-44 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 focus:border-neutral-400 focus:outline-none disabled:opacity-60"
            />
            <button
              type="button"
              disabled={state.adminLocked || !sessionInput.trim()}
              onClick={() => onRenameSession(sessionInput)}
              className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              Rename
            </button>
          </div>

          <button
            type="button"
            disabled={state.adminLocked}
            onClick={() => onUpdateSettings({ soundEnabled: !state.soundEnabled })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {state.soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-[#065F46]" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-neutral-400" />
            )}
            {state.soundEnabled ? 'Sound On' : 'Sound Off'}
          </button>

          <button
            type="button"
            onClick={() => setShowDevices(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 whitespace-nowrap tabular-nums cursor-pointer"
          >
            <Monitor className="h-3.5 w-3.5 text-[#065F46]" />
            Devices ({state.connectedDevices.length})
          </button>

          <button
            type="button"
            disabled={state.adminLocked}
            onClick={() => setShowSettings(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            Settings
          </button>

          <button
            type="button"
            onClick={handleToggleAdminLock}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
              state.adminLocked
                ? 'border-[#B91C1C] bg-red-50 text-[#B91C1C]'
                : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {state.adminLocked ? (
              <>
                <Unlock className="h-3.5 w-3.5" />
                Unlock Admin
              </>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5" />
                Lock Admin
              </>
            )}
          </button>
        </div>
      </section>

      {/* Caller Action Strip */}
      <section className="rounded-xl border border-neutral-200 bg-white px-4 py-3 sm:px-5 sm:py-3.5 xl:mt-5">
        {/* Desktop layout (xl+): Ball info left + Draw/Auto/Undo right */}
        <div className="hidden xl:flex xl:flex-row xl:items-center xl:justify-between gap-3.5">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-full border-2 font-mono tabular-nums ${
                latestBall !== null
                  ? 'border-[#065F46] bg-emerald-50 text-[#065F46]'
                  : 'border-dashed border-neutral-300 bg-neutral-50 text-neutral-400'
              }`}
            >
              {latestBall !== null ? (
                <>
                  <span className="text-[9px] font-bold leading-none">
                    {getBallLetter(latestBall)}
                  </span>
                  <span className="text-sm font-extrabold leading-tight">{latestBall}</span>
                </>
              ) : (
                <span className="text-sm">-</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs text-neutral-500">
                {latestBall !== null
                  ? `Last called · ${state.calledNumbers.length} of 75 drawn`
                  : 'Ready to begin round'}
              </div>
              <div className="font-display text-sm font-bold text-neutral-900">
                {latestBall !== null
                  ? `${formatBallLabel(latestBall)} — ${
                      state.calledNumbers
                        .slice(-5, -1)
                        .reverse()
                        .map(formatBallLabel)
                        .join(', ') || 'First ball of round'
                    }`
                  : 'No balls called yet'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={state.adminLocked || state.calledNumbers.length >= 75}
              onClick={() => onDrawBall()}
              className="rounded-lg bg-[#065F46] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              Draw Random Ball
            </button>

            <div className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1">
              <span className="inline-flex items-center gap-1 px-2 text-[11px] font-medium text-neutral-500 whitespace-nowrap">
                <Play className="h-3 w-3" />
                Auto:
              </span>
              {([0, 5, 10, 15] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={state.adminLocked}
                  onClick={() => onUpdateSettings({ autoDrawIntervalSec: sec })}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                    state.autoDrawIntervalSec === sec
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-900'
                  }`}
                >
                  {sec === 0 ? 'Off' : `${sec}s`}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={state.adminLocked || state.calledNumbers.length === 0}
              onClick={() => onUndoBall()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo Last
            </button>
          </div>
        </div>

        {/* Tablet & Mobile layout (< xl): Compact single-row Draw / Auto / Undo bar + Tools toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 xl:hidden">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              disabled={state.adminLocked || state.calledNumbers.length >= 75}
              onClick={() => onDrawBall()}
              className="rounded-lg bg-[#065F46] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              Draw Random Ball
            </button>

            <div className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1">
              <span className="inline-flex items-center gap-1 px-2 text-[11px] font-medium text-neutral-500 whitespace-nowrap">
                <Play className="h-3 w-3" />
                Auto:
              </span>
              {([0, 5, 10, 15] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={state.adminLocked}
                  onClick={() => onUpdateSettings({ autoDrawIntervalSec: sec })}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                    state.autoDrawIntervalSec === sec
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-900'
                  }`}
                >
                  {sec === 0 ? 'Off' : `${sec}s`}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={state.adminLocked || state.calledNumbers.length === 0}
              onClick={() => onUndoBall()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo Last
            </button>
          </div>

          <div className="flex items-center gap-2">
            {latestBall !== null && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 font-mono text-xs font-bold text-[#065F46] tabular-nums whitespace-nowrap">
                {formatBallLabel(latestBall)}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowTabletControls((prev) => !prev)}
              aria-expanded={showTabletControls}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                showTabletControls
                  ? 'border-neutral-900 bg-neutral-900 text-white'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Session</span>
              {showTabletControls ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Expandable Session & Admin Toolbar for Tablet/Mobile (< xl) */}
        {showTabletControls && (
          <div className="mt-3 border-t border-neutral-200 pt-3.5 xl:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-neutral-800">{state.sessionName}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Round {state.round}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {winnerCount} winner{winnerCount === 1 ? '' : 's'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{user.username}</span>
              </div>
              <button
                type="button"
                onClick={() => onLogout()}
                className="font-semibold text-neutral-600 hover:text-[#B91C1C] hover:underline cursor-pointer"
              >
                Sign out
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={sessionInput}
                  disabled={state.adminLocked}
                  onChange={(e) => setSessionInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && sessionInput.trim()) {
                      onRenameSession(sessionInput);
                    }
                  }}
                  aria-label="Session Name"
                  className="w-44 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-900 focus:border-neutral-400 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={state.adminLocked || !sessionInput.trim()}
                  onClick={() => onRenameSession(sessionInput)}
                  className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  Rename
                </button>
              </div>

              <button
                type="button"
                disabled={state.adminLocked}
                onClick={() => onUpdateSettings({ soundEnabled: !state.soundEnabled })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {state.soundEnabled ? (
                  <Volume2 className="h-3.5 w-3.5 text-[#065F46]" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-neutral-400" />
                )}
                {state.soundEnabled ? 'Sound On' : 'Sound Off'}
              </button>

              <button
                type="button"
                onClick={() => setShowDevices(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 whitespace-nowrap tabular-nums cursor-pointer"
              >
                <Monitor className="h-3.5 w-3.5 text-[#065F46]" />
                Devices ({state.connectedDevices.length})
              </button>

              <button
                type="button"
                disabled={state.adminLocked}
                onClick={() => setShowSettings(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
                Settings
              </button>

              <button
                type="button"
                onClick={handleToggleAdminLock}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  state.adminLocked
                    ? 'border-[#B91C1C] bg-red-50 text-[#B91C1C]'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                {state.adminLocked ? (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    Unlock Admin
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    Lock Admin
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Main Workspace: Master Caller Board (Left) + Winning Pattern (Right) */}
      <section className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
        {/* Master Caller Board */}
        <div className="rounded-xl border border-neutral-200 bg-white p-5 xl:col-span-7">
          <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between xl:gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-neutral-900 xl:text-sm">
                Master Caller Board (1–75)
              </h2>
              <p className="mt-0.5 text-xs text-neutral-500">
                <span className="font-mono tabular-nums">{state.calledNumbers.length}</span> of 75 numbers called · Click any number to mark or unmark across all cards
              </p>
            </div>
            <button
              type="button"
              disabled={state.adminLocked || state.calledNumbers.length === 0}
              onClick={() => onResetCalls()}
              className="inline-flex w-full items-center justify-start gap-2 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer xl:w-auto xl:justify-center xl:px-3 xl:py-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Calls
            </button>
          </div>

          <div className="space-y-2 sm:space-y-2.5 xl:space-y-2">
            {BINGO_COLUMNS.map((letter, rowIdx) => {
              const [start, end] = COLUMN_RANGES[rowIdx];
              const nums = Array.from({ length: end - start + 1 }, (_, i) => start + i);

              return (
                <div key={letter} className="flex items-center gap-1.5 sm:gap-2">
                  <div className="flex h-9 w-9 sm:h-10 sm:w-10 xl:h-9 xl:w-9 shrink-0 items-center justify-center rounded-lg bg-[#065F46] font-display text-xs sm:text-sm xl:text-xs font-bold text-white">
                    {letter}
                  </div>
                  <div className="grid flex-1 grid-cols-5 gap-1.5 sm:grid-cols-15 sm:gap-1.5 xl:gap-1">
                    {nums.map((num) => {
                      const isCalled = calledSet.has(num);
                      const isLatest = num === latestBall;
                      return (
                        <button
                          key={num}
                          type="button"
                          disabled={state.adminLocked}
                          onClick={() => onToggleBall(num)}
                          className={`flex h-9 sm:h-10 xl:h-9 items-center justify-center rounded-lg xl:rounded-md border font-mono text-xs sm:text-[13px] xl:text-xs font-semibold tabular-nums transition-colors cursor-pointer disabled:cursor-not-allowed ${
                            isLatest
                              ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                              : isCalled
                                ? 'border-[#065F46] bg-[#065F46] text-white hover:bg-[#047857]'
                                : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50'
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Winning Pattern Selector */}
        <div className="rounded-xl border border-neutral-200 bg-white p-5 xl:col-span-5">
          <div>
            <h2 className="font-display text-base font-bold text-neutral-900 xl:text-sm">Winning Pattern</h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              Select the active rule used to evaluate Winners, 1 Away, and 3 to Go cards.
            </p>
          </div>

          {/* Active Pattern Highlight Box */}
          <div className="mt-4 flex items-center gap-4 rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-3.5">
            <PatternMiniGrid
              mask={activePattern.previewMask}
              centerFreeEnabled={state.centerFreeEnabled}
              size="md"
              variant="crimson"
              interactive={state.activePatternId === 'custom-grid' && !state.adminLocked}
              onToggleCell={handleToggleCustomCell}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-neutral-900">
                Active: {activePattern.name}
              </div>
              <p className="mt-0.5 text-xs text-neutral-600 leading-relaxed">
                {activePattern.description}
              </p>
            </div>
          </div>

          {/* Category Tabs */}
          <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-neutral-200 bg-neutral-50 p-1">
            {(
              [
                ['classic', `Classic (${patternLists.classic.length})`],
                ['letters', `Letters A–Z (${patternLists.letters.length})`],
                ['numbers', `Numbers 1–0 (${patternLists.numbers.length})`],
              ] as const
            ).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setPatternTab(cat)}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  patternTab === cat
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Pattern Grid */}
          <div className="mt-3 grid max-h-[260px] grid-cols-2 gap-2 overflow-y-auto pr-0.5 md:grid-cols-3 xl:grid-cols-2">
            {patternLists[patternTab].map((pat) => {
              const isSelected = state.activePatternId === pat.id;
              return (
                <button
                  key={pat.id}
                  type="button"
                  disabled={state.adminLocked}
                  onClick={() => onSetPattern(pat.id)}
                  className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                    isSelected
                      ? 'border-[#065F46] bg-emerald-50/40 text-neutral-900'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50'
                  }`}
                >
                  <PatternMiniGrid
                    mask={pat.id === 'custom-grid' ? state.customMask : pat.previewMask}
                    size="xs"
                    variant="emerald"
                    showHeader={false}
                  />
                  <span className="truncate text-xs font-semibold">{pat.name}</span>
                </button>
              );
            })}
          </div>

          {/* Center FREE Space Toggle */}
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-neutral-200 pt-4">
            <div>
              <div className="text-xs font-bold text-neutral-900">Center FREE Space</div>
              <div className="text-[11px] text-neutral-500">
                Automatically count the center square as marked on every card.
              </div>
            </div>
            <button
              type="button"
              disabled={state.adminLocked}
              onClick={() => onUpdateSettings({ centerFreeEnabled: !state.centerFreeEnabled })}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                state.centerFreeEnabled
                  ? 'bg-[#065F46] text-white hover:bg-[#047857]'
                  : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {state.centerFreeEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Workspace: Verification Claims (Left) + Registered Cards (Right) */}
      <section className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
        {/* Verification Claims */}
        <div className="rounded-xl border border-neutral-200 bg-white p-5 xl:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-neutral-900">
                Verification Claims ({state.claims.length})
              </h2>
              <p className="mt-0.5 text-xs text-neutral-500">
                Submitted card checks from the Checker page appear here.
              </p>
            </div>
            {state.claims.length > 0 && (
              <button
                type="button"
                disabled={state.adminLocked}
                onClick={() => onClearClaims()}
                className="text-xs font-semibold text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {state.claims.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-neutral-200 bg-neutral-50/70 px-4 py-7 text-center text-xs text-neutral-500">
              No Bingo claims submitted in Round {state.round} yet.
            </div>
          ) : (
            <div className="mt-4 space-y-2.5 max-h-[340px] overflow-y-auto">
              {state.claims.map((claim: VerificationClaim) => (
                <div
                  key={claim.id}
                  className="rounded-xl border border-neutral-200 bg-neutral-50/50 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-neutral-900">
                          {claim.cardId}
                        </span>
                        <span className="text-neutral-300" aria-hidden="true">·</span>
                        <span
                          className={`text-xs font-semibold ${
                            claim.isWinner ? 'text-[#065F46]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {claim.isWinner ? 'Valid Winner' : `${claim.remaining} Away`}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-neutral-500">
                        {claim.label} · {claim.patternName} · {claim.totalMatched} hits
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-neutral-400 tabular-nums">
                      {new Date(claim.submittedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-semibold capitalize ${
                        claim.status === 'verified'
                          ? 'text-[#065F46]'
                          : claim.status === 'rejected'
                            ? 'text-[#B91C1C]'
                            : 'text-amber-700'
                      }`}
                    >
                      Status: {claim.status}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={state.adminLocked}
                        onClick={() => onUpdateClaimStatus(claim.id, 'verified')}
                        title="Verify Winner"
                        className="rounded-md border border-emerald-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#065F46] hover:bg-emerald-50 cursor-pointer"
                      >
                        <Check className="h-3 w-3 inline mr-0.5" />
                        Verify
                      </button>
                      <button
                        type="button"
                        disabled={state.adminLocked}
                        onClick={() => onUpdateClaimStatus(claim.id, 'rejected')}
                        title="Reject Claim"
                        className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-[11px] font-semibold text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={state.adminLocked}
                        onClick={() => onDismissClaim(claim.id)}
                        title="Dismiss"
                        className="rounded-md p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Registered Cards Table */}
        <div className="rounded-xl border border-neutral-200 bg-white p-5 xl:col-span-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-neutral-900">
                Registered Cards ({state.cards.length})
              </h2>
              <p className="mt-0.5 text-xs text-neutral-500">
                Ranked live by proximity to the active winning pattern.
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
                disabled={state.adminLocked}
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
                  disabled={state.adminLocked || state.cards.length === 0}
                  onClick={() => setConfirmDeleteAll(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete All
                </button>
              )}

              <button
                type="button"
                disabled={state.adminLocked}
                onClick={() => onGenerateCards(5)}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Generate 5
              </button>

              <button
                type="button"
                disabled={state.adminLocked}
                onClick={() => setShowAddCustom(true)}
                className="rounded-lg bg-[#171717] px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                Add Custom Card
              </button>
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
                    <td colSpan={5} className="py-8 text-center text-xs text-neutral-500">
                      0 registered cards. Use <strong className="text-neutral-800">Add Custom Card</strong>,{' '}
                      <strong className="text-neutral-800">Import PDF</strong>, or{' '}
                      <strong className="text-neutral-800">Generate 5</strong> to register cards.
                    </td>
                  </tr>
                ) : (
                  rankedCards.map(({ card, evaluation }) => (
                    <tr key={card.id} className="hover:bg-neutral-50/70">
                      <td className="py-2.5 pr-3 font-mono font-bold text-neutral-900 tabular-nums whitespace-nowrap">
                        {card.id}
                      </td>
                      <td className="py-2.5 px-3 text-neutral-700 max-w-[180px] truncate">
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
                            disabled={state.adminLocked}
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
        </div>
      </section>

      {/* Modals */}
      {showDevices && (
        <DevicesModal
          devices={state.connectedDevices}
          onRevokeDevice={onRevokeDevice}
          onRevokeAllOtherDevices={onRevokeAllOtherDevices}
          onClose={() => setShowDevices(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          round={state.round}
          centerFreeEnabled={state.centerFreeEnabled}
          autoDrawIntervalSec={state.autoDrawIntervalSec}
          currentUserId={user.id}
          onClose={() => setShowSettings(false)}
          onUpdateSettings={onUpdateSettings}
          onGrantAdmin={onGrantAdmin}
          onGrantAgent={onGrantAgent}
          onClearClaims={onClearClaims}
        />
      )}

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
