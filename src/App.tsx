import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, MailWarning, ShieldAlert } from 'lucide-react';
import { AdminControlView } from './components/AdminControlView.tsx';
import { AuthModal, AuthPanel } from './components/AuthPanel.tsx';
import { CardAgentView } from './components/CardAgentView.tsx';
import { CardCheckerView } from './components/CardCheckerView.tsx';
import { AlertCardEntry, WinnerAlertModal } from './components/Modals.tsx';
import { TopNav } from './components/TopNav.tsx';
import { useBingoSession } from './hooks/useBingoSession.ts';
import { evaluateCard } from './lib/bingoEngine.ts';
import { getPatternById } from './lib/patterns.ts';
import { playWinnerChime } from './lib/sound.ts';
import { BingoCard } from './types/bingo.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<'checker' | 'admin'>('checker');
  const [isDrawing, setIsDrawing] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup' | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const [verificationMsg, setVerificationMsg] = useState<string | null>(null);
  const [dismissedAlertKeys, setDismissedAlertKeys] = useState<Record<string, boolean>>({});
  const [autoDrawPausedNotice, setAutoDrawPausedNotice] = useState(false);
  const prevAlertKeyRef = useRef<string | null>(null);

  const {
    state,
    sessionExists,
    loading,
    error,
    clearError,
    user,
    authLoading,
    loginWithGoogle,
    login,
    signup,
    resendVerificationEmail,
    refreshEmailVerification,
    logout,
    revokeDeviceSession,
    revokeAllOtherDevices,
    grantAdminByUid,
    grantAgentByUid,
    renameSession,
    updateSettings,
    drawBall,
    toggleBall,
    undoBall,
    resetCalls,
    setPattern,
    generateCards,
    addCards,
    toggleCardPin,
    deleteCard,
    deleteAllCards,
    submitClaim,
    updateClaimStatus,
    dismissClaim,
    clearClaims,
  } = useBingoSession(activeTab);

  const alertCandidate = useMemo(() => {
    if (loading || state.cards.length === 0 || state.calledNumbers.length === 0) {
      return null;
    }

    const pattern = getPatternById(state.activePatternId, state.customMask);
    const customHash =
      state.activePatternId === 'custom-grid'
        ? state.customMask.map((r) => r.map((v) => (v ? '1' : '0')).join('')).join('')
        : '';

    const evaluated = state.cards.map((card) => ({
      card,
      evaluation: evaluateCard(
        card,
        state.calledNumbers,
        state.activePatternId,
        state.customMask,
        state.centerFreeEnabled,
      ),
    }));

    const winners: AlertCardEntry[] = evaluated
      .filter((item) => item.evaluation.isWinner)
      .sort((a, b) => a.card.id.localeCompare(b.card.id))
      .map((item) => ({
        card: item.card,
        remaining: 0,
        totalMatched: item.evaluation.totalMatched,
        neededNumbers: [],
      }));

    if (winners.length > 0) {
      return {
        kind: 'winner' as const,
        key: `winner:${state.round}:${state.activePatternId}:${customHash}:${winners
          .map((w) => w.card.id)
          .join(',')}`,
        patternName: pattern.name,
        cards: winners,
      };
    }

    if (state.activePatternId === 'blackout') {
      const nearBlackout: AlertCardEntry[] = evaluated
        .filter(
          (item) =>
            !item.evaluation.isWinner &&
            item.evaluation.remaining > 0 &&
            item.evaluation.remaining <= 3,
        )
        .sort((a, b) => {
          if (a.evaluation.remaining !== b.evaluation.remaining) {
            return a.evaluation.remaining - b.evaluation.remaining;
          }
          return a.card.id.localeCompare(b.card.id);
        })
        .map((item) => ({
          card: item.card,
          remaining: item.evaluation.remaining,
          totalMatched: item.evaluation.totalMatched,
          neededNumbers: item.evaluation.neededNumbers,
        }));

      const boardLast3 =
        state.calledNumbers.length >= 72 && state.calledNumbers.length < 75;

      if (nearBlackout.length > 0 || boardLast3) {
        return {
          kind: 'blackout-last-3' as const,
          key: `blackout3:${state.round}:${nearBlackout
            .map((item) => `${item.card.id}=${item.remaining}`)
            .join(',')}:board${boardLast3 ? state.calledNumbers.length : 0}`,
          patternName: pattern.name,
          cards: nearBlackout,
        };
      }
    }

    return null;
  }, [
    loading,
    state.cards,
    state.calledNumbers,
    state.activePatternId,
    state.customMask,
    state.centerFreeEnabled,
    state.round,
  ]);

  useEffect(() => {
    if (state.calledNumbers.length === 0) {
      setDismissedAlertKeys({});
      setAutoDrawPausedNotice(false);
      prevAlertKeyRef.current = null;
    }
  }, [state.calledNumbers.length, state.round]);

  useEffect(() => {
    if (!alertCandidate) {
      prevAlertKeyRef.current = null;
      return;
    }
    if (alertCandidate.key === prevAlertKeyRef.current) return;
    prevAlertKeyRef.current = alertCandidate.key;

    if (dismissedAlertKeys[alertCandidate.key]) return;

    if (alertCandidate.kind === 'winner') {
      playWinnerChime(state.soundEnabled);
      if (
        user?.role === 'admin' &&
        !state.adminLocked &&
        state.autoDrawIntervalSec > 0
      ) {
        setAutoDrawPausedNotice(true);
        updateSettings({ autoDrawIntervalSec: 0 }).catch(() => {});
      } else {
        setAutoDrawPausedNotice(false);
      }
    } else {
      setAutoDrawPausedNotice(false);
    }
  }, [
    alertCandidate,
    dismissedAlertKeys,
    state.soundEnabled,
    state.adminLocked,
    state.autoDrawIntervalSec,
    user?.role,
    updateSettings,
  ]);

  const handlePrimaryNavAction = async () => {
    if (activeTab === 'admin' && user?.role === 'admin') {
      if (isDrawing || state.calledNumbers.length >= 75) return;
      setIsDrawing(true);
      try {
        await drawBall();
      } catch {
        // Error surfaced via hook state
      } finally {
        setIsDrawing(false);
      }
      return;
    }

    if (activeTab === 'admin' && user?.role === 'agent') {
      setActiveTab('checker');
      return;
    }

    if (!user) {
      setAuthModalMode('login');
      return;
    }

    setActiveTab('admin');
  };

  const handleCopyUid = async () => {
    if (!user?.id) return;
    try {
      await navigator.clipboard.writeText(user.id);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const isQuotaError =
    Boolean(error) &&
    (error!.toLowerCase().includes('quota') ||
      error!.toLowerCase().includes('resource-exhausted'));

  const isRevokedNotice = Boolean(error?.includes('no longer authorized'));
  const showGlobalBanner =
    Boolean(error) && !(activeTab === 'admin' && user?.role === 'admin');

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-neutral-900">
      <TopNav
        activeTab={activeTab}
        user={user}
        onSelectTab={setActiveTab}
        onPrimaryAction={handlePrimaryNavAction}
        isDrawing={isDrawing}
        allCalled={state.calledNumbers.length >= 75}
      />

      {showGlobalBanner && error && (
        <div className="mx-auto max-w-[1380px] px-4 pt-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#B91C1C] sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-semibold">
                {isRevokedNotice ? error : `Firestore notice: ${error}`}
              </div>
              {isQuotaError && (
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
              onClick={clearError}
              className="self-start font-semibold hover:underline sm:self-auto cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {user && !user.emailVerified && (
        <div className="mx-auto max-w-[1380px] px-4 pt-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <div className="font-semibold">
                  Verify your email ({user.email}) to pin cards, submit claims, or access Admin Control.
                </div>
                {verificationMsg && (
                  <div className="mt-0.5 text-[11px] text-amber-900">{verificationMsg}</div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await resendVerificationEmail();
                    setVerificationMsg('Verification email sent. Check your inbox and spam folder.');
                  } catch (err) {
                    setVerificationMsg(
                      err instanceof Error ? err.message : 'Unable to send email.',
                    );
                  }
                }}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                Resend Email
              </button>
              <button
                type="button"
                onClick={async () => {
                  const ok = await refreshEmailVerification();
                  if (!ok) {
                    setVerificationMsg('Email is still unverified. Click the link in your email, then try again.');
                  }
                }}
                className="rounded-lg bg-amber-900 px-3 py-1.5 font-semibold text-white hover:bg-amber-800 cursor-pointer"
              >
                I Verified · Refresh
              </button>
              <button
                type="button"
                onClick={() => logout()}
                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {loading || authLoading ? (
        <main className="mx-auto max-w-[1380px] px-4 py-8 sm:px-6 lg:px-8">
          <div className="h-24 animate-pulse rounded-xl border border-neutral-200 bg-white" />
          <div className="mt-5 h-64 animate-pulse rounded-xl border border-neutral-200 bg-white" />
        </main>
      ) : activeTab === 'checker' ? (
        <CardCheckerView
          state={state}
          user={user}
          onOpenAuth={(mode) => setAuthModalMode(mode)}
          onLogout={logout}
          onTogglePin={toggleCardPin}
          onSubmitClaim={submitClaim}
          onRegisterCard={addCards}
        />
      ) : !user ? (
        <main className="mx-auto flex max-w-[1380px] flex-col items-center justify-center px-4 py-14 sm:px-6 lg:px-8">
          <AuthPanel
            contextHint="Sign in with a Hall Admin account or Card Agent account to register cards or manage the caller board."
            onGoogleLogin={loginWithGoogle}
            onLogin={login}
            onSignup={signup}
          />
        </main>
      ) : user.role === 'agent' ? (
        <CardAgentView
          state={state}
          sessionExists={sessionExists}
          user={user}
          onLogout={logout}
          onGenerateCards={generateCards}
          onAddCards={addCards}
          onTogglePin={toggleCardPin}
          onDeleteCard={deleteCard}
          onDeleteAllCards={deleteAllCards}
        />
      ) : user.role !== 'admin' ? (
        <main className="mx-auto flex max-w-[1380px] flex-col items-center justify-center px-4 py-16 sm:px-6 lg:px-8">
          <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-700">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <h1 className="mt-3 font-display text-lg font-bold text-neutral-900">
              Hall Admin or Card Agent Role Required
            </h1>
            <p className="mt-1.5 text-xs text-neutral-600 leading-relaxed">
              You are currently signed in as <strong>{user.username}</strong> (Player), which is not authorized for Admin Control or Card Agent on this device. Share your Firebase UID with a Hall Admin or log out this session.
            </p>

            <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-left">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-neutral-500">Your Firebase UID</div>
                <div className="truncate font-mono text-xs font-semibold text-neutral-900">
                  {user.id}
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

            <div className="mt-5 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('checker')}
                className="rounded-lg border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 cursor-pointer"
              >
                Back to Card Checker
              </button>
              <button
                type="button"
                onClick={() => logout()}
                className="rounded-lg bg-[#B91C1C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#991B1B] cursor-pointer"
              >
                Log Out Session
              </button>
            </div>
          </div>
        </main>
      ) : (
        <AdminControlView
          state={state}
          user={user}
          onGrantAdmin={grantAdminByUid}
          onGrantAgent={grantAgentByUid}
          onRevokeDevice={revokeDeviceSession}
          onRevokeAllOtherDevices={revokeAllOtherDevices}
          onLogout={logout}
          error={error}
          onClearError={clearError}
          onRenameSession={renameSession}
          onUpdateSettings={updateSettings}
          onDrawBall={drawBall}
          onToggleBall={toggleBall}
          onUndoBall={undoBall}
          onResetCalls={resetCalls}
          onSetPattern={setPattern}
          onGenerateCards={generateCards}
          onAddCards={addCards}
          onTogglePin={toggleCardPin}
          onDeleteCard={deleteCard}
          onDeleteAllCards={deleteAllCards}
          onUpdateClaimStatus={updateClaimStatus}
          onDismissClaim={dismissClaim}
          onClearClaims={clearClaims}
        />
      )}

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onGoogleLogin={loginWithGoogle}
          onLogin={login}
          onSignup={signup}
          onClose={() => setAuthModalMode(null)}
        />
      )}

      {!loading &&
        !authLoading &&
        alertCandidate &&
        !dismissedAlertKeys[alertCandidate.key] &&
        (activeTab === 'checker' ||
          (activeTab === 'admin' && (user?.role === 'admin' || user?.role === 'agent'))) && (
          <WinnerAlertModal
            kind={alertCandidate.kind}
            patternName={alertCandidate.patternName}
            round={state.round}
            latestBall={
              state.calledNumbers.length > 0
                ? state.calledNumbers[state.calledNumbers.length - 1]
                : null
            }
            calledCount={state.calledNumbers.length}
            cards={alertCandidate.cards}
            autoDrawPaused={autoDrawPausedNotice}
            canSubmitClaim={activeTab === 'checker' && Boolean(user?.emailVerified)}
            onSubmitClaim={async (card: BingoCard) => {
              await submitClaim({
                cardId: card.id,
                label: card.label,
                grid: card.grid,
              });
            }}
            onClose={() =>
              setDismissedAlertKeys((prev) => ({
                ...prev,
                [alertCandidate.key]: true,
              }))
            }
          />
        )}
    </div>
  );
}
