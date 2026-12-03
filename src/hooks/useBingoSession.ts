import { useCallback, useEffect, useRef, useState } from 'react';
import { playBallChime } from '../lib/sound.ts';
import {
  AuthUser,
  AutoDrawInterval,
  BingoCard,
  BingoSessionState,
  ClaimStatus,
  ServerEvent,
  UserRole,
} from '../types/bingo.ts';

const EMPTY_STATE: BingoSessionState = {
  sessionName: 'Evening Main Session',
  round: 1,
  calledNumbers: [],
  activePatternId: 'standard-line',
  customMask: Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (__, c) => r === 2 || c === 2),
  ),
  centerFreeEnabled: true,
  autoDrawIntervalSec: 0,
  soundEnabled: true,
  adminLocked: false,
  hasAdminPin: false,
  cards: [],
  claims: [],
  connectedDevices: [],
};

export function useBingoSession(activeRole: 'checker' | 'admin') {
  const [state, setState] = useState<BingoSessionState>(EMPTY_STATE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adminPinInput, setAdminPinInput] = useState('');

  // Server-verified Bearer session token kept strictly in React memory
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [passcodeEnabled, setPasscodeEnabled] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [usersList, setUsersList] = useState<AuthUser[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const prevCalledCountRef = useRef<number | null>(null);

  const fetchInitialData = useCallback(async () => {
    try {
      const [stateRes, authRes] = await Promise.all([
        fetch('/api/state'),
        fetch('/api/auth/me'),
      ]);
      if (stateRes.ok) {
        const data = (await stateRes.json()) as BingoSessionState;
        prevCalledCountRef.current = data.calledNumbers.length;
        setState(data);
      }
      if (authRes.ok) {
        const authData = (await authRes.json()) as {
          user: AuthUser | null;
          hasAdmin: boolean;
          passcodeEnabled: boolean;
        };
        setUser(authData.user);
        setHasAdmin(authData.hasAdmin);
        setPasscodeEnabled(authData.passcodeEnabled);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection error');
    } finally {
      setLoading(false);
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'role:set', role: activeRole }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as ServerEvent;
          if (msg.type === 'state:sync') {
            setState((prev) => {
              const newLen = msg.state.calledNumbers.length;
              const prevLen = prevCalledCountRef.current ?? prev.calledNumbers.length;
              if (newLen > prevLen && msg.state.soundEnabled) {
                const newest = msg.state.calledNumbers[newLen - 1];
                playBallChime(newest, true);
              }
              prevCalledCountRef.current = newLen;
              return msg.state;
            });
            setLoading(false);
          } else if (msg.type === 'devices:update') {
            setState((prev) => ({
              ...prev,
              connectedDevices: msg.connectedDevices,
            }));
          }
        } catch {
          // Ignore malformed ws messages
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 1500);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'role:set', role: activeRole }));
    }
  }, [activeRole]);

  const apiRequest = useCallback(
    async (url: string, method: string, body?: unknown) => {
      setError(null);
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          ...(adminPinInput ? { 'x-admin-pin': adminPinInput } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = typeof data?.error === 'string' ? data.error : 'Request failed';
        setError(msg);
        throw new Error(msg);
      }
      if (data && 'sessionName' in data) {
        setState(data as BingoSessionState);
      } else if (data?.state) {
        setState(data.state as BingoSessionState);
      }
      return data;
    },
    [authToken, adminPinInput],
  );

  // Auth Actions
  const login = useCallback(async (identifier: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof data?.error === 'string' ? data.error : 'Sign in failed.');
    }
    setAuthToken(data.token as string);
    setUser(data.user as AuthUser);
    setHasAdmin(Boolean(data.hasAdmin));
    setError(null);
    return data.user as AuthUser;
  }, []);

  const signup = useCallback(
    async (payload: {
      username: string;
      email: string;
      password: string;
      adminPasscode?: string;
    }) => {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Sign up failed.');
      }
      setAuthToken(data.token as string);
      setUser(data.user as AuthUser);
      setHasAdmin(Boolean(data.hasAdmin));
      setError(null);
      return data.user as AuthUser;
    },
    [],
  );

  const logout = useCallback(async () => {
    if (authToken) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    setUser(null);
    setUsersList([]);
  }, [authToken]);

  const fetchUsers = useCallback(async () => {
    if (!authToken) return [];
    const data = (await apiRequest('/api/auth/users', 'GET')) as { users: AuthUser[] };
    setUsersList(data.users);
    return data.users;
  }, [authToken, apiRequest]);

  const updateUserRole = useCallback(
    async (userId: string, role: UserRole) => {
      const data = (await apiRequest(
        `/api/auth/users/${encodeURIComponent(userId)}/role`,
        'PATCH',
        { role },
      )) as { users: AuthUser[] };
      setUsersList(data.users);
      if (user && user.id === userId) {
        setUser({ ...user, role });
      }
      return data.users;
    },
    [apiRequest, user],
  );

  // Session & Caller Actions
  const renameSession = useCallback(
    (sessionName: string) => apiRequest('/api/session/rename', 'POST', { sessionName }),
    [apiRequest],
  );

  const updateSettings = useCallback(
    (patch: {
      soundEnabled?: boolean;
      centerFreeEnabled?: boolean;
      autoDrawIntervalSec?: AutoDrawInterval;
      adminLocked?: boolean;
      adminPin?: string;
      pin?: string;
      newRound?: boolean;
      round?: number;
    }) => apiRequest('/api/session/settings', 'POST', patch),
    [apiRequest],
  );

  const drawBall = useCallback(
    () => apiRequest('/api/caller/draw', 'POST'),
    [apiRequest],
  );

  const toggleBall = useCallback(
    (number: number) => apiRequest('/api/caller/toggle', 'POST', { number }),
    [apiRequest],
  );

  const undoBall = useCallback(
    () => apiRequest('/api/caller/undo', 'POST'),
    [apiRequest],
  );

  const resetCalls = useCallback(
    () => apiRequest('/api/caller/reset', 'POST'),
    [apiRequest],
  );

  const setPattern = useCallback(
    (patternId: string, customMask?: boolean[][]) =>
      apiRequest('/api/pattern', 'POST', { patternId, customMask }),
    [apiRequest],
  );

  const generateCards = useCallback(
    (count = 5) => apiRequest('/api/cards/generate', 'POST', { count }),
    [apiRequest],
  );

  const addCards = useCallback(
    (cards: Array<Pick<BingoCard, 'grid'> & Partial<Pick<BingoCard, 'id' | 'label'>>>) =>
      apiRequest('/api/cards', 'POST', { cards }),
    [apiRequest],
  );

  const toggleCardPin = useCallback(
    (cardId: string) => apiRequest(`/api/cards/${encodeURIComponent(cardId)}/pin`, 'PATCH'),
    [apiRequest],
  );

  const deleteCard = useCallback(
    (cardId: string) => apiRequest(`/api/cards/${encodeURIComponent(cardId)}`, 'DELETE'),
    [apiRequest],
  );

  const deleteAllCards = useCallback(
    () => apiRequest('/api/cards', 'DELETE'),
    [apiRequest],
  );

  const submitClaim = useCallback(
    (payload: { cardId: string; label: string; grid: number[][] }) =>
      apiRequest('/api/claims', 'POST', payload),
    [apiRequest],
  );

  const updateClaimStatus = useCallback(
    (claimId: string, status: ClaimStatus) =>
      apiRequest(`/api/claims/${encodeURIComponent(claimId)}`, 'PATCH', { status }),
    [apiRequest],
  );

  const dismissClaim = useCallback(
    (claimId: string) => apiRequest(`/api/claims/${encodeURIComponent(claimId)}`, 'DELETE'),
    [apiRequest],
  );

  const clearClaims = useCallback(
    () => apiRequest('/api/claims/clear', 'POST'),
    [apiRequest],
  );

  return {
    state,
    loading,
    error,
    clearError: () => setError(null),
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
    adminPinInput,
    setAdminPinInput,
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
  };
}
