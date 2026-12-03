import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileUp,
  Laptop,
  LogOut,
  Printer,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  BINGO_COLUMNS,
  COLUMN_RANGES,
  evaluateCard,
  formatBallLabel,
  generateCardBatch,
  generateValidBingoGrid,
  nextCardId,
  validateBingoGrid,
} from '../lib/bingoEngine.ts';
import { getPatternById } from '../lib/patterns.ts';
import { exportCardsToPdf, parseGridFromText, parseImportedCardFile } from '../lib/pdfTools.ts';
import {
  AutoDrawInterval,
  BingoCard,
  ConnectedDevice,
} from '../types/bingo.ts';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-2xl',
  children,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`flex max-h-[90vh] w-full ${maxWidth} flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-neutral-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-neutral-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 1. Check Manual Card Modal (Player Checker + Claim Submission)
 * ============================================================================ */
interface ManualCardCheckerModalProps {
  calledNumbers: number[];
  activePatternId: string;
  customMask: boolean[][];
  centerFreeEnabled: boolean;
  existingCards: BingoCard[];
  onClose: () => void;
  onSubmitClaim: (payload: { cardId: string; label: string; grid: number[][] }) => Promise<unknown>;
  onRegisterCard?: (card: { id: string; label: string; grid: number[][] }) => Promise<unknown>;
}

export const ManualCardCheckerModal: React.FC<ManualCardCheckerModalProps> = ({
  calledNumbers,
  activePatternId,
  customMask,
  centerFreeEnabled,
  existingCards,
  onClose,
  onSubmitClaim,
  onRegisterCard,
}) => {
  const [cardId, setCardId] = useState('MANUAL-101');
  const [label, setLabel] = useState('Paper Card Check');
  const [gridStrings, setGridStrings] = useState<string[][]>(() =>
    Array.from({ length: 5 }, (_, r) =>
      Array.from({ length: 5 }, (__, c) => (r === 2 && c === 2 ? '0' : '')),
    ),
  );
  const [pasteText, setPasteText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const calledSet = useMemo(() => new Set(calledNumbers), [calledNumbers]);
  const pattern = useMemo(
    () => getPatternById(activePatternId, customMask),
    [activePatternId, customMask],
  );

  const parsedGrid = useMemo(() => {
    return gridStrings.map((row, r) =>
      row.map((val, c) => {
        if (r === 2 && c === 2) return 0;
        const n = parseInt(val, 10);
        return Number.isNaN(n) ? -1 : n;
      }),
    );
  }, [gridStrings]);

  const validationError = useMemo(() => validateBingoGrid(parsedGrid), [parsedGrid]);

  const evaluation = useMemo(() => {
    if (validationError) return null;
    return evaluateCard(
      { id: cardId || 'MANUAL', grid: parsedGrid },
      calledNumbers,
      activePatternId,
      customMask,
      centerFreeEnabled,
    );
  }, [validationError, cardId, parsedGrid, calledNumbers, activePatternId, customMask, centerFreeEnabled]);

  const handleCellChange = (r: number, c: number, value: string) => {
    const clean = value.replace(/[^0-9]/g, '').slice(0, 2);
    setGridStrings((prev) =>
      prev.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? clean : cell)) : row)),
    );
    setClaimSuccess(null);
    setFormError(null);
  };

  const handleRandomFill = () => {
    const generated = generateValidBingoGrid();
    setGridStrings(
      generated.map((row, r) =>
        row.map((n, c) => (r === 2 && c === 2 ? '0' : String(n))),
      ),
    );
    setClaimSuccess(null);
    setFormError(null);
  };

  const handleLookupExisting = (id: string) => {
    const found = existingCards.find((c) => c.id.toUpperCase() === id.trim().toUpperCase());
    if (!found) return;
    setCardId(found.id);
    setLabel(found.label);
    setGridStrings(
      found.grid.map((row, r) =>
        row.map((n, c) => (r === 2 && c === 2 ? '0' : String(n))),
      ),
    );
    setClaimSuccess(null);
    setFormError(null);
  };

  const handleApplyPaste = () => {
    const parsed = parseGridFromText(pasteText);
    if (!parsed) {
      setFormError('Paste 24 or 25 valid B-I-N-G-O numbers separated by spaces or commas.');
      return;
    }
    setGridStrings(
      parsed.map((row, r) =>
        row.map((n, c) => (r === 2 && c === 2 ? '0' : String(n))),
      ),
    );
    setFormError(null);
    setClaimSuccess(null);
  };

  const handleClaim = async () => {
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await onSubmitClaim({
        cardId: cardId.trim() || 'MANUAL',
        label: label.trim() || 'Manual Card Check',
        grid: parsedGrid,
      });
      setClaimSuccess('Verification claim sent to Admin Control.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to submit claim.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveToHall = async () => {
    if (!onRegisterCard || validationError) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await onRegisterCard({
        id: cardId.trim() || nextCardId(existingCards),
        label: label.trim() || 'Manual Card',
        grid: parsedGrid,
      });
      setClaimSuccess('Card registered to active session.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not register card.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      title="Check Manual Card"
      subtitle={`Evaluating against ${pattern.name} · ${calledNumbers.length} / 75 balls called`}
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      <div className="grid gap-6 md:grid-cols-12">
        <div className="md:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRandomFill}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Fill Valid Sample
              </button>
              {existingCards.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) handleLookupExisting(e.target.value);
                  }}
                  className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-700"
                >
                  <option value="">Load registered card...</option>
                  {existingCards.slice(0, 50).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} · {c.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-neutral-200">
            <div className="grid grid-cols-5 bg-[#065F46] text-white">
              {BINGO_COLUMNS.map((col, idx) => (
                <div key={col} className="py-2 text-center">
                  <div className="font-display text-sm font-bold">{col}</div>
                  <div className="font-mono text-[10px] text-emerald-100/80">
                    {COLUMN_RANGES[idx][0]}–{COLUMN_RANGES[idx][1]}
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-5 divide-x divide-y divide-neutral-200 bg-white">
              {gridStrings.map((row, r) =>
                row.map((val, c) => {
                  const isFree = r === 2 && c === 2;
                  const numVal = parseInt(val, 10);
                  const [min, max] = COLUMN_RANGES[c];
                  const isValidNum = !Number.isNaN(numVal) && numVal >= min && numVal <= max;
                  const isMarked =
                    isFree
                      ? centerFreeEnabled
                      : isValidNum && calledSet.has(numVal);

                  return (
                    <div
                      key={`${r}-${c}`}
                      className={`flex h-12 items-center justify-center ${
                        isMarked
                          ? 'bg-emerald-50'
                          : val && !isValidNum && !isFree
                            ? 'bg-red-50'
                            : 'bg-white'
                      }`}
                    >
                      {isFree ? (
                        <span className="font-mono text-xs font-bold text-[#065F46]">
                          {centerFreeEnabled ? 'FREE' : '—'}
                        </span>
                      ) : (
                        <input
                          type="text"
                          inputMode="numeric"
                          value={val}
                          onChange={(e) => handleCellChange(r, c, e.target.value)}
                          placeholder={`${min}..${max}`}
                          className={`h-full w-full bg-transparent text-center font-mono text-sm font-bold tabular-nums focus:bg-neutral-50 focus:outline-none ${
                            isMarked
                              ? 'text-[#065F46]'
                              : val && !isValidNum
                                ? 'text-[#B91C1C]'
                                : 'text-neutral-900'
                          }`}
                        />
                      )}
                    </div>
                  );
                }),
              )}
            </div>
          </div>

          <div className="mt-3">
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Quick Paste (24 or 25 numbers row-by-row)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="e.g. 4, 18, 33, 51, 68, 9, 24..."
                className="flex-1 rounded-lg border border-neutral-200 px-3 py-1.5 font-mono text-xs text-neutral-800 focus:border-neutral-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleApplyPaste}
                className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-100 cursor-pointer whitespace-nowrap"
              >
                Apply Grid
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 md:col-span-5">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Card Serial
                </label>
                <input
                  type="text"
                  value={cardId}
                  onChange={(e) => setCardId(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 font-mono text-xs font-semibold text-neutral-900 focus:border-neutral-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">
                  Player / Label
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
              <div className="text-xs font-medium text-neutral-500">Live Evaluation</div>
              {validationError ? (
                <p className="mt-1.5 text-xs text-neutral-600">
                  Enter all 24 B-I-N-G-O numbers (or click <strong className="text-neutral-900">Fill Valid Sample</strong>) to check status.
                </p>
              ) : evaluation ? (
                <div className="mt-2 space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span
                      className={`font-display text-lg font-bold ${
                        evaluation.isWinner
                          ? 'text-[#065F46]'
                          : evaluation.remaining === 1
                            ? 'text-[#B91C1C]'
                            : 'text-neutral-900'
                      }`}
                    >
                      {evaluation.isWinner
                        ? 'Verified Winner!'
                        : `${evaluation.remaining} Away from ${pattern.name}`}
                    </span>
                    <span className="font-mono text-xs text-neutral-600 tabular-nums">
                      {evaluation.totalMatched} hits
                    </span>
                  </div>
                  <div className="text-xs text-neutral-600">
                    Closest pattern progress:{' '}
                    <span className="font-mono font-semibold text-neutral-900 tabular-nums">
                      {evaluation.patternMatched} / {evaluation.patternTotal}
                    </span>
                  </div>
                  {evaluation.neededNumbers.length > 0 && (
                    <div className="text-xs text-neutral-600">
                      Needed balls:{' '}
                      <span className="font-mono font-semibold text-neutral-900 tabular-nums">
                        {evaluation.neededNumbers.map(formatBallLabel).join(', ')}
                      </span>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#B91C1C]">
                {formError}
              </div>
            )}

            {claimSuccess && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-[#065F46]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{claimSuccess}</span>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2">
            <button
              type="button"
              disabled={Boolean(validationError) || submitting}
              onClick={handleClaim}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#171717] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <Award className="h-4 w-4" />
              {submitting ? 'Submitting...' : 'Submit Bingo Claim'}
            </button>
            {onRegisterCard && (
              <button
                type="button"
                disabled={Boolean(validationError) || submitting}
                onClick={handleSaveToHall}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 transition-colors hover:bg-neutral-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                Register Card to Session
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* ============================================================================
 * 2. Called Board (1-75) Modal for Players
 * ============================================================================ */
export const CalledBoardModal: React.FC<{
  calledNumbers: number[];
  onClose: () => void;
}> = ({ calledNumbers, onClose }) => {
  const calledSet = new Set(calledNumbers);
  const latestBall = calledNumbers.length > 0 ? calledNumbers[calledNumbers.length - 1] : null;
  const recentOrder = [...calledNumbers].reverse();

  return (
    <ModalShell
      title="Called Board (1–75)"
      subtitle={`${calledNumbers.length} of 75 numbers called in this round`}
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        <div className="space-y-2">
          {BINGO_COLUMNS.map((letter, rowIdx) => {
            const [start, end] = COLUMN_RANGES[rowIdx];
            const nums = Array.from({ length: end - start + 1 }, (_, i) => start + i);
            return (
              <div key={letter} className="flex items-center gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#065F46] font-display text-xs font-bold text-white">
                  {letter}
                </div>
                <div className="grid flex-1 grid-cols-15 gap-1">
                  {nums.map((n) => {
                    const isCalled = calledSet.has(n);
                    const isLatest = n === latestBall;
                    return (
                      <div
                        key={n}
                        className={`flex h-8 items-center justify-center rounded border font-mono text-xs font-semibold tabular-nums ${
                          isLatest
                            ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                            : isCalled
                              ? 'border-[#065F46] bg-[#065F46] text-white'
                              : 'border-neutral-200 bg-neutral-50 text-neutral-400'
                        }`}
                      >
                        {n}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-neutral-200 pt-4">
          <div className="text-xs font-semibold text-neutral-700 mb-2">
            Draw Sequence (Latest First)
          </div>
          {recentOrder.length === 0 ? (
            <p className="text-xs text-neutral-500">No balls have been called yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {recentOrder.map((n, idx) => (
                <span
                  key={n}
                  className={`rounded-md border px-2 py-1 font-mono text-xs font-semibold tabular-nums ${
                    idx === 0
                      ? 'border-[#B91C1C] bg-red-50 text-[#B91C1C]'
                      : 'border-neutral-200 bg-white text-neutral-700'
                  }`}
                >
                  {formatBallLabel(n)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
};

/* ============================================================================
 * 3. Add Custom Card Modal (Admin)
 * ============================================================================ */
export const AddCustomCardModal: React.FC<{
  existingCards: BingoCard[];
  onClose: () => void;
  onAdd: (card: { id: string; label: string; grid: number[][] }) => Promise<unknown>;
}> = ({ existingCards, onClose, onAdd }) => {
  const [cardId, setCardId] = useState(() => nextCardId(existingCards));
  const [label, setLabel] = useState('Custom Card');
  const [grid, setGrid] = useState<number[][]>(() => generateValidBingoGrid());
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleCellChange = (r: number, c: number, raw: string) => {
    const clean = parseInt(raw.replace(/[^0-9]/g, '').slice(0, 2), 10);
    setGrid((prev) =>
      prev.map((row, ri) =>
        ri === r ? row.map((v, ci) => (ci === c ? (Number.isNaN(clean) ? 0 : clean) : v)) : row,
      ),
    );
    setErr(null);
  };

  const handleSave = async () => {
    const validation = validateBingoGrid(grid);
    if (validation) {
      setErr(validation);
      return;
    }
    setSaving(true);
    try {
      await onAdd({ id: cardId.trim() || nextCardId(existingCards), label: label.trim() || 'Custom Card', grid });
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save card.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Add Custom Bingo Card"
      subtitle="Enter a valid 5x5 B-I-N-G-O grid or randomize numbers."
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Card ID</label>
            <input
              type="text"
              value={cardId}
              onChange={(e) => setCardId(e.target.value)}
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 font-mono text-xs font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">Label / Seat</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-neutral-200">
          <div className="grid grid-cols-5 bg-[#065F46] text-white">
            {BINGO_COLUMNS.map((col, idx) => (
              <div key={col} className="py-1.5 text-center">
                <div className="font-display text-xs font-bold">{col}</div>
                <div className="font-mono text-[10px] text-emerald-100/80">
                  {COLUMN_RANGES[idx][0]}–{COLUMN_RANGES[idx][1]}
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-5 divide-x divide-y divide-neutral-200">
            {grid.map((row, r) =>
              row.map((val, c) => {
                const isFree = r === 2 && c === 2;
                return (
                  <div key={`${r}-${c}`} className="flex h-11 items-center justify-center bg-white">
                    {isFree ? (
                      <span className="font-mono text-xs font-bold text-[#065F46]">FREE</span>
                    ) : (
                      <input
                        type="text"
                        inputMode="numeric"
                        value={val || ''}
                        onChange={(e) => handleCellChange(r, c, e.target.value)}
                        className="h-full w-full text-center font-mono text-sm font-semibold text-neutral-900 tabular-nums focus:bg-neutral-50 focus:outline-none"
                      />
                    )}
                  </div>
                );
              }),
            )}
          </div>
        </div>

        {err && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#B91C1C]">
            {err}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              setGrid(generateValidBingoGrid());
              setErr(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Randomize Grid
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="rounded-lg bg-[#171717] px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Adding...' : 'Add Card'}
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* ============================================================================
 * 4. Card Designer & PDF (10k) Modal
 * ============================================================================ */
export const CardDesignerModal: React.FC<{
  sessionName: string;
  onClose: () => void;
  onRegisterSample: (cards: BingoCard[]) => Promise<unknown>;
}> = ({ sessionName, onClose, onRegisterSample }) => {
  const [count, setCount] = useState(20);
  const [startSerial, setStartSerial] = useState(1001);
  const [cardsPerPage, setCardsPerPage] = useState<1 | 2 | 4>(4);
  const [accentColor, setAccentColor] = useState<'emerald' | 'crimson' | 'charcoal'>('emerald');
  const [hallTitle, setHallTitle] = useState(sessionName);
  const [progress, setProgress] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const previewCard = useMemo(
    () => generateCardBatch(1, startSerial, 'CARD')[0],
    [startSerial],
  );

  const handleDownloadPdf = async () => {
    const safeCount = Math.min(Math.max(count, 1), 10000);
    setProgress(1);
    setStatusMsg(`Generating ${safeCount.toLocaleString()} unique cards...`);
    try {
      const batch = generateCardBatch(safeCount, startSerial, 'CARD');
      await exportCardsToPdf(batch, {
        sessionName: hallTitle || sessionName,
        cardsPerPage,
        accentColor,
        onProgress: (p) => setProgress(p),
      });
      setStatusMsg(`Downloaded printable PDF with ${safeCount.toLocaleString()} unique cards.`);
    } finally {
      setProgress(null);
    }
  };

  const handleRegisterToSession = async () => {
    const regCount = Math.min(count, 100);
    const batch = generateCardBatch(regCount, startSerial, 'CARD');
    await onRegisterSample(batch);
    setStatusMsg(`Registered ${regCount} generated cards into the live session.`);
  };

  const accentBg =
    accentColor === 'crimson'
      ? 'bg-[#B91C1C]'
      : accentColor === 'charcoal'
        ? 'bg-[#171717]'
        : 'bg-[#065F46]';

  return (
    <ModalShell
      title="Card Designer & PDF Generator (Up to 10,000)"
      subtitle="Generate unique serial-numbered Bingo sheets ready for duplex printing and re-import."
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      <div className="grid gap-6 md:grid-cols-12">
        <div className="space-y-4 md:col-span-7">
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Sheet Header Title
            </label>
            <input
              type="text"
              value={hallTitle}
              onChange={(e) => setHallTitle(e.target.value)}
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-xs text-neutral-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Number of Cards (1 – 10,000)
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={count}
                onChange={(e) => setCount(Math.min(10000, Math.max(1, Number(e.target.value) || 1)))}
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 font-mono text-xs font-semibold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Starting Serial #
              </label>
              <input
                type="number"
                min={1}
                value={startSerial}
                onChange={(e) => setStartSerial(Math.max(1, Number(e.target.value) || 101))}
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 font-mono text-xs font-semibold tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[10, 50, 200, 1000, 5000, 10000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCount(preset)}
                className={`rounded-md border px-2.5 py-1 font-mono text-xs font-medium tabular-nums cursor-pointer ${
                  count === preset
                    ? 'border-[#065F46] bg-emerald-50 text-[#065F46]'
                    : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
                }`}
              >
                {preset.toLocaleString()}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Layout Density
              </label>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-neutral-100 p-1">
                {([1, 2, 4] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCardsPerPage(n)}
                    className={`rounded-md py-1.5 text-xs font-medium cursor-pointer ${
                      cardsPerPage === n
                        ? 'bg-white text-neutral-900 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {n}/pg
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">
                Print Accent
              </label>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-neutral-100 p-1">
                {(['emerald', 'crimson', 'charcoal'] as const).map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    onClick={() => setAccentColor(theme)}
                    className={`rounded-md py-1.5 text-xs font-medium capitalize cursor-pointer ${
                      accentColor === theme
                        ? 'bg-white text-neutral-900 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    {theme}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {progress !== null && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-neutral-600 font-mono tabular-nums">
                <span>Building PDF...</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                <div
                  className="h-full bg-[#065F46] transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-[#065F46]">
              {statusMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={progress !== null}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 rounded-lg bg-[#065F46] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-50 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              Download Printable PDF ({count.toLocaleString()})
            </button>
            <button
              type="button"
              disabled={progress !== null}
              onClick={handleRegisterToSession}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Register {Math.min(count, 100)} to Hall
            </button>
          </div>
        </div>

        {/* Live Card Sheet Preview */}
        <div className="md:col-span-5">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-mono font-bold text-neutral-900">{previewCard.id}</span>
              <span className="truncate text-neutral-500 max-w-[120px]">{hallTitle}</span>
            </div>
            <div className="overflow-hidden rounded-lg border border-neutral-200 bg-white">
              <div className={`grid grid-cols-5 ${accentBg} text-white`}>
                {BINGO_COLUMNS.map((col) => (
                  <div key={col} className="py-1 text-center font-display text-xs font-bold">
                    {col}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-5 divide-x divide-y divide-neutral-200">
                {previewCard.grid.map((row, r) =>
                  row.map((n, c) => (
                    <div
                      key={`${r}-${c}`}
                      className="flex h-9 items-center justify-center font-mono text-xs font-bold text-neutral-900 tabular-nums"
                    >
                      {r === 2 && c === 2 ? (
                        <span className="text-[9px] text-neutral-500">FREE</span>
                      ) : (
                        n
                      )}
                    </div>
                  )),
                )}
              </div>
            </div>
            <p className="mt-2.5 text-[11px] text-neutral-500">
              Previewing 1 of {count.toLocaleString()} cards ({Math.ceil(count / cardsPerPage).toLocaleString()} letter pages).
            </p>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* ============================================================================
 * 5. Import PDF / Cards Modal
 * ============================================================================ */
export const ImportCardsModal: React.FC<{
  onClose: () => void;
  onImport: (cards: BingoCard[]) => Promise<unknown>;
}> = ({ onClose, onImport }) => {
  const [parsedCards, setParsedCards] = useState<BingoCard[]>([]);
  const [rawText, setRawText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const cards = await parseImportedCardFile(file);
      if (cards.length === 0) {
        setError(
          'No valid 5x5 Bingo cards were detected in this file. Exported Grand Hall Bingo PDFs, CSV rows of 24/25 numbers, and JSON exports are supported.',
        );
      } else {
        setParsedCards(cards);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse file.');
    }
  };

  const handleParseText = () => {
    setError(null);
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const cards: BingoCard[] = [];
    lines.forEach((line, idx) => {
      const grid = parseGridFromText(line);
      if (grid) {
        cards.push({
          id: `CARD-${101 + idx}`,
          label: `Imported #${idx + 1}`,
          grid,
          pinned: false,
          createdAt: Date.now() + idx,
        });
      }
    });
    if (cards.length === 0) {
      setError('Could not parse any valid 5x5 Bingo rows (24 or 25 numbers per line).');
    } else {
      setParsedCards(cards);
    }
  };

  const handleConfirmImport = async () => {
    if (parsedCards.length === 0) return;
    setImporting(true);
    try {
      await onImport(parsedCards);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <ModalShell
      title="Import Cards (PDF, CSV, JSON)"
      subtitle="Upload an exported Grand Hall Bingo PDF, CSV spreadsheet, or paste card rows."
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-7 text-center transition-colors hover:border-[#065F46] hover:bg-emerald-50/30">
          <FileUp className="h-7 w-7 text-neutral-500" />
          <span className="mt-2 text-xs font-semibold text-neutral-800">
            Click to choose a PDF, CSV, JSON, or TXT file
          </span>
          <span className="mt-1 text-[11px] text-neutral-500">
            Supports exported Grand Hall Bingo PDFs & standard 24/25-number rows
          </span>
          <input
            type="file"
            accept=".pdf,.csv,.json,.txt"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        <div>
          <label className="block text-xs font-medium text-neutral-600 mb-1">
            Or Paste Card Rows (one 24/25-number card per line)
          </label>
          <div className="flex gap-2">
            <textarea
              rows={3}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="3, 19, 34, 48, 62, 11, 22, 39, 55, 71..."
              className="flex-1 rounded-lg border border-neutral-200 px-3 py-2 font-mono text-xs text-neutral-800 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleParseText}
              className="self-start rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
            >
              Parse Text
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        {parsedCards.length > 0 && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-[#065F46]">
            Ready to import <strong>{parsedCards.length}</strong> valid Bingo card
            {parsedCards.length === 1 ? '' : 's'} into the active session.
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={parsedCards.length === 0 || importing}
            onClick={handleConfirmImport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#065F46] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-45 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            {importing ? 'Importing...' : `Import ${parsedCards.length || ''} Cards`}
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* ============================================================================
 * 6. Connected Devices Modal
 * ============================================================================ */
export const DevicesModal: React.FC<{
  devices: ConnectedDevice[];
  onRevokeDevice: (deviceId: string) => Promise<unknown>;
  onRevokeAllOtherDevices: () => Promise<unknown>;
  onClose: () => void;
}> = ({ devices, onRevokeDevice, onRevokeAllOtherDevices, onClose }) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);
  const hasOtherDevices = devices.some((d) => !d.isCurrentDevice);

  const handleRevokeOne = async (deviceId: string) => {
    setBusyId(deviceId);
    try {
      await onRevokeDevice(deviceId);
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeAllOthers = async () => {
    setRevokingAll(true);
    try {
      await onRevokeAllOtherDevices();
    } finally {
      setRevokingAll(false);
    }
  };

  return (
    <ModalShell
      title={`Connected Devices (${devices.length})`}
      subtitle="Manage active devices and log out unauthorized sessions immediately."
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      {devices.length === 0 ? (
        <p className="text-xs text-neutral-500">No active connections detected.</p>
      ) : (
        <div className="space-y-4">
          <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200">
            {devices.map((dev) => (
              <div key={dev.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  {dev.label.includes('(Mobile)') ? (
                    <Smartphone className="h-4 w-4 shrink-0 text-neutral-500" />
                  ) : (
                    <Laptop className="h-4 w-4 shrink-0 text-neutral-500" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-neutral-900">
                        {dev.label}
                      </span>
                      {dev.isCurrentDevice && (
                        <span className="text-[11px] font-semibold text-[#065F46] whitespace-nowrap">
                          · This device
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-neutral-500">
                      {dev.role === 'admin'
                        ? 'Admin Control'
                        : dev.role === 'agent'
                          ? 'Card Agent'
                          : 'Card Checker'}{' '}
                      · {new Date(dev.connectedAt).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === dev.id || revokingAll}
                  onClick={() => handleRevokeOne(dev.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#B91C1C] transition-colors hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="h-3 w-3" />
                  {busyId === dev.id
                    ? 'Signing out...'
                    : dev.isCurrentDevice
                      ? 'Sign Out'
                      : 'Log Out Device'}
                </button>
              </div>
            ))}
          </div>

          {hasOtherDevices && (
            <div className="flex items-center justify-between gap-3 border-t border-neutral-200 pt-3">
              <span className="text-xs text-neutral-500">
                Sign out every other device except this browser.
              </span>
              <button
                type="button"
                disabled={revokingAll}
                onClick={handleRevokeAllOthers}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B91C1C] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                {revokingAll ? 'Logging Out...' : 'Log Out All Other Devices'}
              </button>
            </div>
          )}
        </div>
      )}
    </ModalShell>
  );
};

/* ============================================================================
 * 7. Session Settings Modal
 * ============================================================================ */
export const SettingsModal: React.FC<{
  round: number;
  centerFreeEnabled: boolean;
  autoDrawIntervalSec: AutoDrawInterval;
  currentUserId?: string;
  onClose: () => void;
  onUpdateSettings: (patch: {
    round?: number;
    newRound?: boolean;
    centerFreeEnabled?: boolean;
    autoDrawIntervalSec?: AutoDrawInterval;
  }) => Promise<unknown>;
  onGrantAdmin: (uid: string, email: string) => Promise<unknown>;
  onGrantAgent: (uid: string, email: string) => Promise<unknown>;
  onClearClaims: () => Promise<unknown>;
}> = ({
  round,
  centerFreeEnabled,
  autoDrawIntervalSec,
  currentUserId,
  onClose,
  onUpdateSettings,
  onGrantAdmin,
  onGrantAgent,
  onClearClaims,
}) => {
  const [targetUid, setTargetUid] = useState('');
  const [targetEmail, setTargetEmail] = useState('');
  const [grantRole, setGrantRole] = useState<'agent' | 'admin'>('agent');
  const [granting, setGranting] = useState(false);
  const [grantMsg, setGrantMsg] = useState<string | null>(null);
  const [grantError, setGrantError] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  const handleCopyUid = async () => {
    if (!currentUserId) return;
    try {
      await navigator.clipboard.writeText(currentUserId);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleGrantRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrantMsg(null);
    setGrantError(null);
    if (!targetUid.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail.trim())) {
      setGrantError('Enter both a valid Firebase UID and email address.');
      return;
    }
    setGranting(true);
    try {
      if (grantRole === 'admin') {
        await onGrantAdmin(targetUid.trim(), targetEmail.trim());
        setGrantMsg(`Hall Admin access granted to ${targetEmail.trim()}.`);
      } else {
        await onGrantAgent(targetUid.trim(), targetEmail.trim());
        setGrantMsg(`Card Agent access granted to ${targetEmail.trim()}.`);
      }
      setTargetUid('');
      setTargetEmail('');
    } catch (err) {
      setGrantError(err instanceof Error ? err.message : 'Unable to grant access.');
    } finally {
      setGranting(false);
    }
  };

  return (
    <ModalShell
      title="Session Settings"
      subtitle="Manage rounds, rules, auto-draw timing, and Hall Admin permissions."
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between rounded-xl border border-neutral-200 p-4">
          <div>
            <div className="text-sm font-semibold text-neutral-900">Round Management</div>
            <div className="text-xs text-neutral-500">
              Currently on <span className="font-mono font-semibold text-neutral-800">Round {round}</span>. Starting the next round clears called balls.
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await onUpdateSettings({ newRound: true });
              onClose();
            }}
            className="rounded-lg bg-[#065F46] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#047857] whitespace-nowrap cursor-pointer"
          >
            Start Round {round + 1}
          </button>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-neutral-200 p-4">
          <div>
            <div className="text-sm font-semibold text-neutral-900">Center FREE Space</div>
            <div className="text-xs text-neutral-500">
              Count the center square as automatically marked on every card.
            </div>
          </div>
          <button
            type="button"
            onClick={() => onUpdateSettings({ centerFreeEnabled: !centerFreeEnabled })}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              centerFreeEnabled
                ? 'bg-[#065F46] text-white'
                : 'border border-neutral-200 bg-white text-neutral-700'
            }`}
          >
            {centerFreeEnabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        <div className="rounded-xl border border-neutral-200 p-4">
          <div className="text-sm font-semibold text-neutral-900">Auto-Draw Interval</div>
          <div className="mt-2 grid grid-cols-4 gap-1.5 rounded-lg bg-neutral-100 p-1">
            {([0, 5, 10, 15] as const).map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onUpdateSettings({ autoDrawIntervalSec: sec })}
                className={`rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                  autoDrawIntervalSec === sec
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {sec === 0 ? 'Off' : `${sec}s`}
              </button>
            ))}
          </div>
        </div>

        {/* Grant Hall Admin or Card Agent Access */}
        <div className="rounded-xl border border-neutral-200 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-neutral-900">
                <ShieldCheck className="h-4 w-4 text-[#065F46]" />
                Grant Staff Access
              </div>
              <div className="mt-0.5 text-xs text-neutral-500">
                Promote a verified user to Card Agent (register cards only) or full Hall Admin.
              </div>
            </div>
          </div>

          {currentUserId && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-neutral-500">Your Firebase UID</div>
                <div className="truncate font-mono text-xs font-semibold text-neutral-800">
                  {currentUserId}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyUid}
                className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100 shrink-0 cursor-pointer"
              >
                {copiedUid ? (
                  <>
                    <Check className="h-3 w-3 text-[#065F46]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1 rounded-lg bg-neutral-100 p-1">
            <button
              type="button"
              onClick={() => setGrantRole('agent')}
              className={`rounded-md py-1 text-xs font-semibold cursor-pointer ${
                grantRole === 'agent'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Card Agent
            </button>
            <button
              type="button"
              onClick={() => setGrantRole('admin')}
              className={`rounded-md py-1 text-xs font-semibold cursor-pointer ${
                grantRole === 'admin'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Hall Admin
            </button>
          </div>

          <form onSubmit={handleGrantRole} className="space-y-2.5">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                placeholder="Firebase User UID"
                className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 font-mono text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
              />
              <input
                type="email"
                value={targetEmail}
                onChange={(e) => setTargetEmail(e.target.value)}
                placeholder="staff@example.com"
                className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs text-neutral-900 focus:border-neutral-400 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs">
                {grantError && <span className="text-[#B91C1C]">{grantError}</span>}
                {grantMsg && <span className="text-[#065F46] font-medium">{grantMsg}</span>}
              </div>
              <button
                type="submit"
                disabled={granting}
                className="rounded-lg border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {granting
                  ? 'Granting...'
                  : grantRole === 'admin'
                    ? 'Grant Admin'
                    : 'Grant Card Agent'}
              </button>
            </div>
          </form>
        </div>

        <div className="flex items-center justify-between border-t border-neutral-200 pt-4">
          <button
            type="button"
            onClick={async () => {
              await onClearClaims();
            }}
            className="rounded-lg border border-red-200 px-3.5 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
          >
            Clear All Claims
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#171717] px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* ============================================================================
 * 8. Winner & Blackout Last-3-Balls Alert Modal
 * ============================================================================ */
export interface AlertCardEntry {
  card: BingoCard;
  remaining: number;
  totalMatched: number;
  neededNumbers: number[];
}

export const WinnerAlertModal: React.FC<{
  kind: 'winner' | 'blackout-last-3';
  patternName: string;
  round: number;
  latestBall: number | null;
  calledCount: number;
  cards: AlertCardEntry[];
  autoDrawPaused?: boolean;
  canSubmitClaim?: boolean;
  onSubmitClaim?: (card: BingoCard) => Promise<void>;
  onClose: () => void;
}> = ({
  kind,
  patternName,
  round,
  latestBall,
  calledCount,
  cards,
  autoDrawPaused = false,
  canSubmitClaim = false,
  onSubmitClaim,
  onClose,
}) => {
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimedIds, setClaimedIds] = useState<Record<string, boolean>>({});

  const isWinner = kind === 'winner';
  const minRemaining = cards.reduce(
    (min, item) => (item.remaining < min ? item.remaining : min),
    Infinity,
  );
  const boardBallsLeft = Math.max(0, 75 - calledCount);

  const title = isWinner
    ? "There's a Winner!"
    : minRemaining === 1
      ? 'Blackout Alert — 1 Ball Left!'
      : minRemaining === 2
        ? 'Blackout Alert — Last 2 Balls!'
        : 'Blackout Alert — Last 3 Balls!';

  const subtitle = isWinner
    ? `${cards.length} registered card${cards.length === 1 ? '' : 's'} completed ${patternName} in Round ${round}.`
    : cards.length > 0
      ? `${cards.length} card${cards.length === 1 ? '' : 's'} within the last 3 balls to complete Blackout (Round ${round}).`
      : `Only ${boardBallsLeft} ball${boardBallsLeft === 1 ? '' : 's'} left on the caller board for Blackout (Round ${round}).`;

  const handleClaim = async (card: BingoCard) => {
    if (!onSubmitClaim) return;
    setClaimingId(card.id);
    try {
      await onSubmitClaim(card);
      setClaimedIds((prev) => ({ ...prev, [card.id]: true }));
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="alertdialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl">
        <div
          className={`flex items-start justify-between gap-4 border-b px-6 py-5 ${
            isWinner
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-amber-200 bg-amber-50/80'
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                isWinner
                  ? 'bg-[#065F46] text-white'
                  : 'bg-[#B91C1C] text-white'
              }`}
            >
              {isWinner ? (
                <Award className="h-6 w-6" />
              ) : (
                <AlertTriangle className="h-6 w-6" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider ${
                    isWinner ? 'text-[#065F46]' : 'text-[#B91C1C]'
                  }`}
                >
                  {isWinner ? `Winning Pattern: ${patternName}` : 'Blackout Countdown'}
                </span>
                {latestBall !== null && (
                  <span className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-neutral-800 tabular-nums">
                    Latest: {formatBallLabel(latestBall)}
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 font-display text-xl font-extrabold tracking-tight text-neutral-900">
                {title}
              </h2>
              <p className="mt-1 text-xs text-neutral-600">{subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close alert"
            className="rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-white/80 hover:text-neutral-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-3">
          {autoDrawPaused && isWinner && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-[#065F46]">
              Auto-draw was automatically paused because a winner was found.
            </div>
          )}

          {!isWinner && boardBallsLeft <= 3 && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-[#B91C1C]">
              Board warning: {boardBallsLeft} uncalled ball{boardBallsLeft === 1 ? '' : 's'} left out of 75.
            </div>
          )}

          {cards.length > 0 && (
            <div className="space-y-2.5">
              {cards.map(({ card, remaining, totalMatched, neededNumbers }) => (
                <div
                  key={card.id}
                  className={`rounded-xl border p-3.5 ${
                    isWinner
                      ? 'border-emerald-200 bg-emerald-50/35'
                      : remaining === 1
                        ? 'border-red-200 bg-red-50/35'
                        : 'border-amber-200 bg-amber-50/35'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-neutral-900">
                          {card.id}
                        </span>
                        <span className="text-xs text-neutral-500">{card.label}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-neutral-600 tabular-nums">
                        {totalMatched} hits ·{' '}
                        <span
                          className={`font-bold ${
                            isWinner
                              ? 'text-[#065F46]'
                              : remaining === 1
                                ? 'text-[#B91C1C]'
                                : 'text-amber-700'
                          }`}
                        >
                          {isWinner
                            ? 'Winner!'
                            : `${remaining} ball${remaining === 1 ? '' : 's'} left`}
                        </span>
                      </div>
                    </div>

                    {isWinner && canSubmitClaim && onSubmitClaim && (
                      <button
                        type="button"
                        disabled={claimingId === card.id || Boolean(claimedIds[card.id])}
                        onClick={() => handleClaim(card)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                          claimedIds[card.id]
                            ? 'border border-emerald-200 bg-white text-[#065F46]'
                            : 'bg-[#065F46] text-white hover:bg-[#047857]'
                        }`}
                      >
                        {claimedIds[card.id]
                          ? 'Claim Sent'
                          : claimingId === card.id
                            ? 'Sending...'
                            : 'Submit Claim'}
                      </button>
                    )}
                  </div>

                  {!isWinner && neededNumbers.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-neutral-200/70 pt-2">
                      <span className="text-[11px] font-medium text-neutral-500">
                        Needs:
                      </span>
                      {neededNumbers.map((num) => (
                        <span
                          key={num}
                          className="rounded border border-neutral-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-neutral-800 tabular-nums"
                        >
                          {formatBallLabel(num)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className={`rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer ${
                isWinner
                  ? 'bg-[#065F46] hover:bg-[#047857]'
                  : 'bg-[#171717] hover:bg-neutral-800'
              }`}
            >
              {isWinner ? 'OK, Got It' : 'Continue Calling'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

