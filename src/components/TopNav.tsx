import React from 'react';
import { AuthUser } from '../types/bingo.ts';

interface TopNavProps {
  activeTab: 'checker' | 'admin';
  user: AuthUser | null;
  onSelectTab: (tab: 'checker' | 'admin') => void;
  onPrimaryAction: () => void;
  isDrawing?: boolean;
  allCalled?: boolean;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  user,
  onSelectTab,
  onPrimaryAction,
  isDrawing = false,
  allCalled = false,
}) => {
  const isAdminOnAdminTab = activeTab === 'admin' && user?.role === 'admin';
  const isAgentOnAgentTab = activeTab === 'admin' && user?.role === 'agent';
  const managementTabLabel = user?.role === 'agent' ? 'Card Agent' : 'Admin Control';
  const actionLabel = isAdminOnAdminTab
    ? allCalled
      ? 'Board Complete'
      : 'Draw Ball'
    : isAgentOnAgentTab
      ? 'Card Checker'
      : !user
        ? 'Sign In'
        : user.role === 'agent'
          ? 'Card Agent'
          : 'Admin Control';

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white">
      <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Title */}
        <button
          type="button"
          onClick={() => onSelectTab('checker')}
          className="font-display text-lg font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded"
        >
          Grand Hall Bingo
        </button>

        {/* Zone 2: Primary Navigation Links */}
        <nav className="flex items-center gap-6 sm:gap-8 h-full">
          <button
            type="button"
            onClick={() => onSelectTab('checker')}
            className={`relative flex h-full items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${
              activeTab === 'checker'
                ? 'text-neutral-900 font-semibold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            Card Checker
            {activeTab === 'checker' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#B91C1C]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('admin')}
            className={`relative flex h-full items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${
              activeTab === 'admin'
                ? 'text-neutral-900 font-semibold'
                : 'text-neutral-500 hover:text-neutral-900'
            }`}
          >
            {managementTabLabel}
            {activeTab === 'admin' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#B91C1C]" />
            )}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            disabled={isAdminOnAdminTab && (isDrawing || allCalled)}
            className="rounded-lg bg-[#B91C1C] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C] focus-visible:ring-offset-2"
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </header>
  );
};
