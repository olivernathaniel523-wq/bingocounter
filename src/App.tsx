import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AdminControlView } from './components/AdminControlView.tsx';
import { AuthModal, AuthPanel } from './components/AuthPanel.tsx';
import { CardCheckerView } from './components/CardCheckerView.tsx';
import { TopNav } from './components/TopNav.tsx';
import { useBingoSession } from './hooks/useBingoSession.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<'checker' | 'admin'>('checker');
  const [isDrawing, setIsDrawing] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup' | null>(null);

  const {
    state,
    loading,
    error,
    clearError,
    user,
    hasAdmin,
    passcodeEnabled,
    authLoading,
    usersList,
    login,
    signup,
    logout,
    fetchUsers,
    updateUserRole,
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

    if (!user) {
      setAuthModalMode(hasAdmin ? 'login' : 'signup');
      return;
    }

    setActiveTab('admin');
  };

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
            hasAdmin={hasAdmin}
            passcodeEnabled={passcodeEnabled}
            contextHint={
              hasAdmin
                ? 'Sign in with a Hall Admin account to manage the caller board, winning patterns, and cards.'
                : 'Create the first account to claim Hall Admin control for this Bingo session.'
            }
            onLogin={login}
            onSignup={signup}
          />
        </main>
      ) : user.role !== 'admin' ? (
        <main className="mx-auto flex max-w-[1380px] flex-col items-center justify-center px-4 py-16 sm:px-6 lg:px-8">
          <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-700">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <h1 className="mt-3 font-display text-lg font-bold text-neutral-900">
              Hall Admin Role Required
            </h1>
            <p className="mt-1.5 text-xs text-neutral-600 leading-relaxed">
              You are currently signed in as <strong>{user.username}</strong> (Player). Ask an existing Hall Admin to promote your account in Session Settings, or sign in with an Admin account.
            </p>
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
                className="rounded-lg bg-[#171717] px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 cursor-pointer"
              >
                Sign Out & Switch
              </button>
            </div>
          </div>
        </main>
      ) : (
        <AdminControlView
          state={state}
          user={user}
          usersList={usersList}
          onFetchUsers={fetchUsers}
          onUpdateUserRole={updateUserRole}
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
          hasAdmin={hasAdmin}
          passcodeEnabled={passcodeEnabled}
          onLogin={login}
          onSignup={signup}
          onClose={() => setAuthModalMode(null)}
        />
      )}
    </div>
  );
}
