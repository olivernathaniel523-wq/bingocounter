import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  evaluateCard,
  generateCardBatch,
  nextCardId,
  validateBingoGrid,
} from '../lib/bingoEngine.ts';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  BOOTSTRAPPED_AGENT_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import { createDefaultCustomMask, getPatternById } from '../lib/patterns.ts';
import { playBallChime } from '../lib/sound.ts';
import type {
  AuthUser,
  AutoDrawInterval,
  BingoCard,
  BingoSessionState,
  ClaimStatus,
  ConnectedDevice,
  UserRole,
  VerificationClaim,
} from '../types/bingo.ts';

function gridToFlat(grid: number[][]): number[] {
  return grid.flat().slice(0, 25);
}

function flatToGrid(flat: number[]): number[][] {
  const safe = Array.isArray(flat) && flat.length === 25 ? flat : Array(25).fill(0);
  return Array.from({ length: 5 }, (_, r) => safe.slice(r * 5, r * 5 + 5));
}

function maskToFlat(mask: boolean[][]): boolean[] {
  return mask.flat().slice(0, 25);
}

function flatToMask(flat: boolean[]): boolean[][] {
  if (!Array.isArray(flat) || flat.length !== 25) {
    return createDefaultCustomMask();
  }
  return Array.from({ length: 5 }, (_, r) => flat.slice(r * 5, r * 5 + 5));
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function sanitizeId(raw: string, maxLen = 32): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, maxLen);
  return cleaned || `ID-${Date.now()}`;
}

function extractReadableError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed?.error) return parsed.error;
  } catch {
    // Not structured JSON
  }
  return err.message;
}

const DEFAULT_CUSTOM_MASK = createDefaultCustomMask();

const EMPTY_STATE: BingoSessionState = {
  sessionName: 'Evening Main Session',
  round: 1,
  calledNumbers: [],
  activePatternId: 'standard-line',
  customMask: DEFAULT_CUSTOM_MASK,
  centerFreeEnabled: true,
  autoDrawIntervalSec: 0,
  soundEnabled: true,
  adminLocked: false,
  cards: [],
  claims: [],
  connectedDevices: [],
};

export function useBingoSession(activeRole: 'checker' | 'admin') {
  const [state, setState] = useState<BingoSessionState>(EMPTY_STATE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [sessionExists, setSessionExists] = useState(false);

  const prevCalledCountRef = useRef<number | null>(null);
  const soundEnabledRef = useRef<boolean>(true);
  const deviceIdRef = useRef<string>(`dev-${Math.random().toString(36).slice(2, 10)}`);

  // Keep sound ref up to date for snapshot chimes
  useEffect(() => {
    soundEnabledRef.current = state.soundEnabled;
  }, [state.soundEnabled]);

  // 1. Firebase Auth Listener + User Profile Sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser: FirebaseUser | null) => {
      if (!fbUser) {
        setUser(null);
        setAuthLoading(false);
        return;
      }

      try {
        const emailLower = (fbUser.email || '').toLowerCase();
        const isBootstrappedAdmin =
          fbUser.emailVerified && emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
        const isBootstrappedAgent =
          fbUser.emailVerified && emailLower === BOOTSTRAPPED_AGENT_EMAIL.toLowerCase();

        let isAdminGrant = false;
        let isAgentGrant = false;
        if (fbUser.emailVerified) {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
            isAdminGrant = adminSnap.exists();
          } catch {
            isAdminGrant = false;
          }
          if (!isBootstrappedAdmin && !isAdminGrant) {
            try {
              const agentSnap = await getDoc(doc(db, 'agents', fbUser.uid));
              isAgentGrant = agentSnap.exists();
            } catch {
              isAgentGrant = false;
            }
          }
        }

        const resolvedRole: UserRole =
          isBootstrappedAdmin || isAdminGrant
            ? 'admin'
            : isBootstrappedAgent || isAgentGrant
              ? 'agent'
              : 'player';
        const displayName = (
          fbUser.displayName ||
          fbUser.email?.split('@')[0] ||
          'Player'
        ).slice(0, 64);

        // Sync Firestore profile docs when email is verified
        if (fbUser.emailVerified) {
          const userDocRef = doc(db, 'users', fbUser.uid);
          try {
            const userSnap = await getDoc(userDocRef);
            if (!userSnap.exists()) {
              await setDoc(userDocRef, {
                uid: fbUser.uid,
                displayName,
                role: 'player',
                createdAt: serverTimestamp(),
              });
            }
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
          }

          if (fbUser.email) {
            const privRef = doc(db, 'users', fbUser.uid, 'private', 'info');
            try {
              await setDoc(
                privRef,
                {
                  uid: fbUser.uid,
                  email: fbUser.email.slice(0, 254),
                  updatedAt: serverTimestamp(),
                },
                { merge: true },
              );
            } catch (err) {
              handleFirestoreError(
                err,
                OperationType.WRITE,
                `users/${fbUser.uid}/private/info`,
              );
            }
          }
        }

        setUser({
          id: fbUser.uid,
          username: displayName,
          email: fbUser.email || '',
          role: resolvedRole,
          emailVerified: fbUser.emailVerified,
          createdAt: Date.now(),
        });
      } catch (err) {
        setError(extractReadableError(err));
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsub();
  }, []);

  // 2. Ensure sessions/main exists when an admin connects
  const ensureSessionDoc = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) return;
    const ref = doc(db, 'sessions', 'main');
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) return;
      const emailLower = (fbUser.email || '').toLowerCase();
      const canCreate =
        emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() ||
        (await getDoc(doc(db, 'admins', fbUser.uid))).exists();
      if (!canCreate) {
        throw new Error('Waiting for a Hall Admin to start the main session before registering cards.');
      }
      await setDoc(ref, {
        sessionName: 'Evening Main Session',
        round: 1,
        calledNumbers: [],
        activePatternId: 'standard-line',
        customMaskFlat: maskToFlat(DEFAULT_CUSTOM_MASK),
        centerFreeEnabled: true,
        autoDrawIntervalSec: 0,
        soundEnabled: true,
        adminLocked: false,
        updatedBy: fbUser.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('Waiting for a Hall Admin')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, 'sessions/main');
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin' && !sessionExists) {
      ensureSessionDoc().catch((err) => setError(extractReadableError(err)));
    }
  }, [user?.role, sessionExists, ensureSessionDoc]);

  // 3. Firestore Real-Time Listener: sessions/main
  useEffect(() => {
    const sessionRef = doc(db, 'sessions', 'main');
    const unsub = onSnapshot(
      sessionRef,
      (snap) => {
        if (!snap.exists()) {
          setSessionExists(false);
          setLoading(false);
          return;
        }
        setSessionExists(true);
        const d = snap.data();
        const calledNumbers = Array.isArray(d.calledNumbers)
          ? (d.calledNumbers as number[])
          : [];
        const prevLen = prevCalledCountRef.current ?? calledNumbers.length;
        if (
          prevCalledCountRef.current !== null &&
          calledNumbers.length > prevLen &&
          Boolean(d.soundEnabled ?? true)
        ) {
          playBallChime(calledNumbers[calledNumbers.length - 1], true);
        }
        prevCalledCountRef.current = calledNumbers.length;

        setState((prev) => ({
          ...prev,
          sessionName: typeof d.sessionName === 'string' ? d.sessionName : 'Evening Main Session',
          round: typeof d.round === 'number' ? d.round : 1,
          calledNumbers,
          activePatternId:
            typeof d.activePatternId === 'string' ? d.activePatternId : 'standard-line',
          customMask: flatToMask(d.customMaskFlat as boolean[]),
          centerFreeEnabled:
            typeof d.centerFreeEnabled === 'boolean' ? d.centerFreeEnabled : true,
          autoDrawIntervalSec: ([0, 5, 10, 15].includes(d.autoDrawIntervalSec)
            ? d.autoDrawIntervalSec
            : 0) as AutoDrawInterval,
          soundEnabled: typeof d.soundEnabled === 'boolean' ? d.soundEnabled : true,
          adminLocked: typeof d.adminLocked === 'boolean' ? d.adminLocked : false,
        }));
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setError(err.message);
        handleFirestoreError(err, OperationType.GET, 'sessions/main');
      },
    );
    return () => unsub();
  }, []);

  // 4. Firestore Real-Time Listener: sessions/main/cards
  useEffect(() => {
    const cardsQuery = query(
      collection(db, 'sessions', 'main', 'cards'),
      where('visibility', '==', 'public'),
    );
    const unsub = onSnapshot(
      cardsQuery,
      (snap) => {
        const cards: BingoCard[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: typeof d.id === 'string' ? d.id : docSnap.id,
            label: typeof d.label === 'string' ? d.label : docSnap.id,
            grid: flatToGrid(d.gridFlat as number[]),
            pinned: Boolean(d.pinned),
            createdAt: timestampToMs(d.createdAt),
          };
        });
        setState((prev) => ({ ...prev, cards }));
      },
      (err) => {
        setError(err.message);
        handleFirestoreError(err, OperationType.LIST, 'sessions/main/cards');
      },
    );
    return () => unsub();
  }, []);

  // 5. Firestore Real-Time Listener: sessions/main/claims (authenticated verified users only)
  useEffect(() => {
    const fbUser = auth.currentUser;
    if (!user || !fbUser || !fbUser.emailVerified) {
      setState((prev) => ({ ...prev, claims: [] }));
      return;
    }

    const isBootstrapped =
      (fbUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const claimsCol = collection(db, 'sessions', 'main', 'claims');
    const claimsQuery = isBootstrapped
      ? query(claimsCol)
      : query(claimsCol, where('submittedBy', '==', fbUser.uid));

    const unsub = onSnapshot(
      claimsQuery,
      (snap) => {
        const claims: VerificationClaim[] = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: typeof d.id === 'string' ? d.id : docSnap.id,
              cardId: typeof d.cardId === 'string' ? d.cardId : 'MANUAL',
              label: typeof d.label === 'string' ? d.label : 'Manual Check',
              grid: flatToGrid(d.gridFlat as number[]),
              round: typeof d.round === 'number' ? d.round : 1,
              patternId: typeof d.patternId === 'string' ? d.patternId : 'standard-line',
              patternName: typeof d.patternName === 'string' ? d.patternName : 'Standard Line',
              isWinner: Boolean(d.isWinner),
              remaining: typeof d.remaining === 'number' ? d.remaining : 0,
              totalMatched: typeof d.totalMatched === 'number' ? d.totalMatched : 0,
              status: (d.status as ClaimStatus) || 'pending',
              submittedAt: timestampToMs(d.submittedAt),
              deviceLabel: typeof d.deviceLabel === 'string' ? d.deviceLabel : 'Player',
            };
          })
          .sort((a, b) => b.submittedAt - a.submittedAt);
        setState((prev) => ({ ...prev, claims }));
      },
      (err) => {
        setError(err.message);
        handleFirestoreError(err, OperationType.LIST, 'sessions/main/claims');
      },
    );
    return () => unsub();
  }, [user]);

  // 6. Firestore Real-Time Listener & Presence Heartbeat: devices
  useEffect(() => {
    const devicesQuery = query(collection(db, 'devices'), where('active', '==', true));
    const unsub = onSnapshot(
      devicesQuery,
      (snap) => {
        const connectedDevices: ConnectedDevice[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const role: ConnectedDevice['role'] =
            d.role === 'admin' ? 'admin' : d.role === 'agent' ? 'agent' : 'checker';
          return {
            id: docSnap.id,
            role,
            connectedAt: timestampToMs(d.lastSeenAt),
            label: typeof d.label === 'string' ? d.label : docSnap.id,
            userId: typeof d.userId === 'string' ? d.userId : undefined,
            isCurrentDevice: docSnap.id === deviceIdRef.current,
          };
        });
        setState((prev) => ({ ...prev, connectedDevices }));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'devices');
      },
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const fbUser = auth.currentUser;
    if (!user || !fbUser || !fbUser.emailVerified) return;

    let isMounted = true;
    let unsubSelf: (() => void) | null = null;
    const devId = deviceIdRef.current;
    const devRef = doc(db, 'devices', devId);
    const label = `${user.username} (${/Mobile|Android|iPhone/i.test(navigator.userAgent) ? 'Mobile' : 'Desktop'})`.slice(
      0,
      64,
    );
    const presenceRole: ConnectedDevice['role'] =
      activeRole === 'admin' && user.role === 'admin'
        ? 'admin'
        : activeRole === 'admin' && user.role === 'agent'
          ? 'agent'
          : 'checker';

    const registerAndWatchDevice = async () => {
      try {
        await setDoc(devRef, {
          deviceId: devId,
          label,
          role: presenceRole,
          userId: fbUser.uid,
          active: true,
          lastSeenAt: serverTimestamp(),
        });
        if (!isMounted) return;

        unsubSelf = onSnapshot(devRef, (snap) => {
          if (!isMounted) return;
          const data = snap.data();
          if (!snap.exists() || data?.active === false) {
            isMounted = false;
            setError(
              'Your session on this device was logged out because this device is no longer authorized.',
            );
            signOut(auth).catch(() => {});
          }
        });
      } catch {
        // Ignore presence registration errors
      }
    };

    registerAndWatchDevice();

    const handlePageHide = () => {
      deleteDoc(devRef).catch(() => {});
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      isMounted = false;
      window.removeEventListener('pagehide', handlePageHide);
      if (unsubSelf) unsubSelf();
    };
  }, [user, activeRole]);

  // Helper to update sessions/main safely
  const updateSessionFields = useCallback(
    async (fields: Record<string, unknown>) => {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Please sign in to update session settings.');
      await ensureSessionDoc();
      const ref = doc(db, 'sessions', 'main');
      try {
        await updateDoc(ref, {
          ...fields,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        setError(extractReadableError(err));
        handleFirestoreError(err, OperationType.UPDATE, 'sessions/main');
      }
    },
    [ensureSessionDoc],
  );

  // Auth Actions
  const loginWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        throw new Error(
          `unauthorized-domain:${host}:Google Sign-In requires "${host}" to be listed under Authorized domains in Firebase Console.`,
        );
      }
      if (msg.includes('popup-blocked')) {
        throw new Error(
          'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.',
        );
      }
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        throw new Error('Google sign-in was cancelled before completing.');
      }
      throw err;
    }
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      return cred.user;
    } catch (err) {
      if (err instanceof Error && err.message.includes('operation-not-allowed')) {
        throw new Error(
          'Email/Password sign-in is not enabled in Firebase Console. Click "Continue with Google" above or enable Email/Password under Authentication -> Sign-in method.',
        );
      }
      if (
        err instanceof Error &&
        (err.message.includes('invalid-credential') || err.message.includes('wrong-password'))
      ) {
        throw new Error('Invalid email address or password.');
      }
      throw err;
    }
  }, []);

  const signup = useCallback(
    async (payload: { username: string; email: string; password: string }) => {
      try {
        const cred = await createUserWithEmailAndPassword(
          auth,
          payload.email,
          payload.password,
        );
        await updateProfile(cred.user, { displayName: payload.username });
        await sendEmailVerification(cred.user);
        return cred.user;
      } catch (err) {
        if (err instanceof Error && err.message.includes('operation-not-allowed')) {
          throw new Error(
            'Email/Password sign-up is not enabled in Firebase Console. Click "Continue with Google" above or enable Email/Password under Authentication -> Sign-in method.',
          );
        }
        if (err instanceof Error && err.message.includes('email-already-in-use')) {
          throw new Error('An account with that email already exists. Please sign in instead.');
        }
        throw err;
      }
    },
    [],
  );

  const resendVerificationEmail = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) throw new Error('Please sign in first.');
    await sendEmailVerification(fbUser);
  }, []);

  const refreshEmailVerification = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) return false;
    await fbUser.reload();
    const updated = auth.currentUser;
    if (updated?.emailVerified) {
      const emailLower = (updated.email || '').toLowerCase();
      const isBootstrappedAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      const isBootstrappedAgent = emailLower === BOOTSTRAPPED_AGENT_EMAIL.toLowerCase();
      let isAdminGrant = false;
      let isAgentGrant = false;
      try {
        const adminSnap = await getDoc(doc(db, 'admins', updated.uid));
        isAdminGrant = adminSnap.exists();
      } catch {
        isAdminGrant = false;
      }
      if (!isBootstrappedAdmin && !isAdminGrant) {
        try {
          const agentSnap = await getDoc(doc(db, 'agents', updated.uid));
          isAgentGrant = agentSnap.exists();
        } catch {
          isAgentGrant = false;
        }
      }
      const nextRole: UserRole =
        isBootstrappedAdmin || isAdminGrant
          ? 'admin'
          : isBootstrappedAgent || isAgentGrant
            ? 'agent'
            : 'player';
      setUser((prev) =>
        prev
          ? {
              ...prev,
              emailVerified: true,
              role: nextRole,
            }
          : prev,
      );
      return true;
    }
    return false;
  }, []);

  const logout = useCallback(async () => {
    const devId = deviceIdRef.current;
    await deleteDoc(doc(db, 'devices', devId)).catch(() => {});
    await signOut(auth);
  }, []);

  const revokeDeviceSession = useCallback(
    async (targetDeviceId: string) => {
      if (targetDeviceId === deviceIdRef.current) {
        await logout();
        return;
      }
      const ref = doc(db, 'devices', sanitizeId(targetDeviceId, 64));
      try {
        await deleteDoc(ref);
      } catch (err) {
        setError(extractReadableError(err));
        handleFirestoreError(err, OperationType.DELETE, `devices/${targetDeviceId}`);
      }
    },
    [logout],
  );

  const revokeAllOtherDevices = useCallback(async () => {
    const others = state.connectedDevices.filter((d) => d.id !== deviceIdRef.current);
    if (others.length === 0) return;
    const CHUNK = 400;
    for (let i = 0; i < others.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const dev of others.slice(i, i + CHUNK)) {
        batch.delete(doc(db, 'devices', dev.id));
      }
      try {
        await batch.commit();
      } catch (err) {
        setError(extractReadableError(err));
        handleFirestoreError(err, OperationType.DELETE, 'devices');
      }
    }
  }, [state.connectedDevices]);

  const grantAdminByUid = useCallback(async (targetUid: string, targetEmail: string) => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Sign in required.');
    const cleanUid = sanitizeId(targetUid.trim(), 128);
    const ref = doc(db, 'admins', cleanUid);
    try {
      await setDoc(ref, {
        uid: cleanUid,
        email: targetEmail.trim().slice(0, 254),
        grantedBy: uid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setError(extractReadableError(err));
      handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
    }
  }, []);

  const grantAgentByUid = useCallback(async (targetUid: string, targetEmail: string) => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Sign in required.');
    const cleanUid = sanitizeId(targetUid.trim(), 128);
    const ref = doc(db, 'agents', cleanUid);
    try {
      await setDoc(ref, {
        uid: cleanUid,
        email: targetEmail.trim().slice(0, 254),
        grantedBy: uid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setError(extractReadableError(err));
      handleFirestoreError(err, OperationType.CREATE, `agents/${cleanUid}`);
    }
  }, []);

  // Session & Caller Mutations
  const renameSession = useCallback(
    async (sessionName: string) => {
      const clean = sessionName.trim().slice(0, 64);
      if (!clean) throw new Error('Session name cannot be empty.');
      await updateSessionFields({ sessionName: clean });
    },
    [updateSessionFields],
  );

  const updateSettings = useCallback(
    async (patch: {
      soundEnabled?: boolean;
      centerFreeEnabled?: boolean;
      autoDrawIntervalSec?: AutoDrawInterval;
      adminLocked?: boolean;
      newRound?: boolean;
      round?: number;
    }) => {
      const updates: Record<string, unknown> = {};
      if (typeof patch.soundEnabled === 'boolean') updates.soundEnabled = patch.soundEnabled;
      if (typeof patch.centerFreeEnabled === 'boolean') {
        updates.centerFreeEnabled = patch.centerFreeEnabled;
      }
      if (
        patch.autoDrawIntervalSec !== undefined &&
        [0, 5, 10, 15].includes(patch.autoDrawIntervalSec)
      ) {
        updates.autoDrawIntervalSec = patch.autoDrawIntervalSec;
      }
      if (typeof patch.adminLocked === 'boolean') updates.adminLocked = patch.adminLocked;
      if (typeof patch.round === 'number' && Number.isInteger(patch.round) && patch.round >= 1) {
        updates.round = patch.round;
      }
      if (patch.newRound) {
        updates.round = state.round + 1;
        updates.calledNumbers = [];
        updates.autoDrawIntervalSec = 0;
      }
      await updateSessionFields(updates);
    },
    [state.round, updateSessionFields],
  );

  const drawBall = useCallback(async () => {
    if (state.calledNumbers.length >= 75) {
      throw new Error('All 75 numbers have already been called.');
    }
    const calledSet = new Set(state.calledNumbers);
    const available: number[] = [];
    for (let n = 1; n <= 75; n++) {
      if (!calledSet.has(n)) available.push(n);
    }
    if (available.length === 0) return;
    const pick = available[Math.floor(Math.random() * available.length)];
    const nextCalls = [...state.calledNumbers, pick];
    await updateSessionFields({
      calledNumbers: nextCalls,
      ...(nextCalls.length >= 75 ? { autoDrawIntervalSec: 0 } : {}),
    });
  }, [state.calledNumbers, updateSessionFields]);

  // Client-side Auto-Draw timer for active Admin
  useEffect(() => {
    if (
      user?.role !== 'admin' ||
      state.adminLocked ||
      state.autoDrawIntervalSec <= 0 ||
      state.calledNumbers.length >= 75
    ) {
      return;
    }
    const timer = setInterval(() => {
      drawBall().catch(() => {});
    }, state.autoDrawIntervalSec * 1000);
    return () => clearInterval(timer);
  }, [
    user?.role,
    state.adminLocked,
    state.autoDrawIntervalSec,
    state.calledNumbers.length,
    drawBall,
  ]);

  const toggleBall = useCallback(
    async (num: number) => {
      if (!Number.isInteger(num) || num < 1 || num > 75) return;
      const nextCalls = state.calledNumbers.includes(num)
        ? state.calledNumbers.filter((n) => n !== num)
        : [...state.calledNumbers, num];
      await updateSessionFields({ calledNumbers: nextCalls });
    },
    [state.calledNumbers, updateSessionFields],
  );

  const undoBall = useCallback(async () => {
    if (state.calledNumbers.length === 0) return;
    await updateSessionFields({
      calledNumbers: state.calledNumbers.slice(0, -1),
    });
  }, [state.calledNumbers, updateSessionFields]);

  const resetCalls = useCallback(async () => {
    await updateSessionFields({
      calledNumbers: [],
      autoDrawIntervalSec: 0,
    });
  }, [updateSessionFields]);

  const setPattern = useCallback(
    async (patternId: string, customMask?: boolean[][]) => {
      const updates: Record<string, unknown> = {
        activePatternId: sanitizeId(patternId, 40),
      };
      if (customMask) {
        updates.customMaskFlat = maskToFlat(customMask);
      }
      await updateSessionFields(updates);
    },
    [updateSessionFields],
  );

  const addCards = useCallback(
    async (
      incoming: Array<Pick<BingoCard, 'grid'> & Partial<Pick<BingoCard, 'id' | 'label' | 'pinned'>>>,
    ) => {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Admin sign-in required.');
      await ensureSessionDoc();

      const existingIds = new Set(state.cards.map((c) => c.id.toUpperCase()));
      const staged: BingoCard[] = [];

      for (const item of incoming) {
        const err = validateBingoGrid(item.grid);
        if (err) throw new Error(err);

        let id = item.id ? sanitizeId(item.id.toUpperCase(), 32) : '';
        if (!id || existingIds.has(id)) {
          id = nextCardId([...state.cards, ...staged]);
        }
        existingIds.add(id);
        staged.push({
          id,
          label: (item.label?.trim() || `Player ${id}`).slice(0, 64),
          grid: item.grid,
          pinned: Boolean(item.pinned),
          createdAt: Date.now(),
        });
      }

      const CHUNK = 400;
      for (let i = 0; i < staged.length; i += CHUNK) {
        const batch = writeBatch(db);
        for (const c of staged.slice(i, i + CHUNK)) {
          const ref = doc(db, 'sessions', 'main', 'cards', c.id);
          batch.set(ref, {
            id: c.id,
            label: c.label,
            gridFlat: gridToFlat(c.grid),
            pinned: c.pinned,
            visibility: 'public',
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (err) {
          setError(extractReadableError(err));
          handleFirestoreError(err, OperationType.WRITE, 'sessions/main/cards');
        }
      }
    },
    [state.cards, ensureSessionDoc],
  );

  const generateCards = useCallback(
    async (count = 5) => {
      const nextNum = parseInt(nextCardId(state.cards).replace('CARD-', ''), 10) || 101;
      const batch = generateCardBatch(Math.min(Math.max(count, 1), 200), nextNum, 'CARD');
      await addCards(batch);
    },
    [state.cards, addCards],
  );

  const toggleCardPin = useCallback(
    async (cardId: string) => {
      const fbUser = auth.currentUser;
      if (!fbUser || !fbUser.emailVerified) {
        setError('Please sign in with Google to pin cards.');
        return;
      }
      const target = state.cards.find((c) => c.id === cardId);
      if (!target) return;
      const ref = doc(db, 'sessions', 'main', 'cards', cardId);
      try {
        await updateDoc(ref, { pinned: !target.pinned });
      } catch (err) {
        setError(extractReadableError(err));
        handleFirestoreError(err, OperationType.UPDATE, `sessions/main/cards/${cardId}`);
      }
    },
    [state.cards],
  );

  const deleteCard = useCallback(async (cardId: string) => {
    const ref = doc(db, 'sessions', 'main', 'cards', cardId);
    try {
      await deleteDoc(ref);
    } catch (err) {
      setError(extractReadableError(err));
      handleFirestoreError(err, OperationType.DELETE, `sessions/main/cards/${cardId}`);
    }
  }, []);

  const deleteAllCards = useCallback(async () => {
    const CHUNK = 400;
    for (let i = 0; i < state.cards.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const c of state.cards.slice(i, i + CHUNK)) {
        batch.delete(doc(db, 'sessions', 'main', 'cards', c.id));
      }
      try {
        await batch.commit();
      } catch (err) {
        setError(extractReadableError(err));
        handleFirestoreError(err, OperationType.DELETE, 'sessions/main/cards');
      }
    }
  }, [state.cards]);

  const submitClaim = useCallback(
    async (payload: { cardId: string; label: string; grid: number[][] }) => {
      const fbUser = auth.currentUser;
      if (!fbUser || !fbUser.emailVerified) {
        throw new Error('Please sign in with Google to submit a Bingo claim.');
      }
      const validationError = validateBingoGrid(payload.grid);
      if (validationError) throw new Error(validationError);

      const evaluation = evaluateCard(
        { id: payload.cardId, grid: payload.grid },
        state.calledNumbers,
        state.activePatternId,
        state.customMask,
        state.centerFreeEnabled,
      );
      const pattern = getPatternById(state.activePatternId, state.customMask);
      const claimId = `CLM-${Date.now().toString(36).toUpperCase()}`;

      const ref = doc(db, 'sessions', 'main', 'claims', claimId);
      try {
        await setDoc(ref, {
          id: claimId,
          sessionId: 'main',
          cardId: sanitizeId(payload.cardId.toUpperCase(), 32),
          label: (payload.label.trim() || 'Manual Check').slice(0, 64),
          gridFlat: gridToFlat(payload.grid),
          round: state.round,
          patternId: sanitizeId(pattern.id, 40),
          patternName: pattern.name.slice(0, 40),
          isWinner: evaluation.isWinner,
          remaining: evaluation.remaining,
          totalMatched: evaluation.totalMatched,
          status: 'pending',
          deviceLabel: (user?.username || 'Player').slice(0, 64),
          submittedBy: fbUser.uid,
          submittedAt: serverTimestamp(),
        });
      } catch (err) {
        setError(extractReadableError(err));
        handleFirestoreError(err, OperationType.CREATE, `sessions/main/claims/${claimId}`);
      }
    },
    [
      state.calledNumbers,
      state.activePatternId,
      state.customMask,
      state.centerFreeEnabled,
      state.round,
      user?.username,
    ],
  );

  const updateClaimStatus = useCallback(async (claimId: string, status: ClaimStatus) => {
    const ref = doc(db, 'sessions', 'main', 'claims', claimId);
    try {
      await updateDoc(ref, { status });
    } catch (err) {
      setError(extractReadableError(err));
      handleFirestoreError(err, OperationType.UPDATE, `sessions/main/claims/${claimId}`);
    }
  }, []);

  const dismissClaim = useCallback(async (claimId: string) => {
    const ref = doc(db, 'sessions', 'main', 'claims', claimId);
    try {
      await deleteDoc(ref);
    } catch (err) {
      setError(extractReadableError(err));
      handleFirestoreError(err, OperationType.DELETE, `sessions/main/claims/${claimId}`);
    }
  }, []);

  const clearClaims = useCallback(async () => {
    const CHUNK = 400;
    for (let i = 0; i < state.claims.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const clm of state.claims.slice(i, i + CHUNK)) {
        batch.delete(doc(db, 'sessions', 'main', 'claims', clm.id));
      }
      try {
        await batch.commit();
      } catch (err) {
        setError(extractReadableError(err));
        handleFirestoreError(err, OperationType.DELETE, 'sessions/main/claims');
      }
    }
  }, [state.claims]);

  return {
    state,
    sessionExists,
    loading,
    error,
    clearError: () => setError(null),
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
  };
}
