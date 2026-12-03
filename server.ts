import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  evaluateCard,
  generateCardBatch,
  nextCardId,
  validateBingoGrid,
} from './src/lib/bingoEngine.ts';
import { createDefaultCustomMask, getPatternById } from './src/lib/patterns.ts';
import {
  AuthUser,
  AutoDrawInterval,
  BingoCard,
  BingoSessionState,
  ConnectedDevice,
  ServerEvent,
  UserRole,
  VerificationClaim,
} from './src/types/bingo.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, '.data');
const STATE_FILE = path.join(DATA_DIR, 'bingo-state.json');
const USERS_FILE = path.join(DATA_DIR, 'bingo-users.json');

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

interface StoredUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
}

interface InternalBingoState extends Omit<BingoSessionState, 'hasAdminPin' | 'connectedDevices'> {
  adminPinSalt: string;
  adminPinHash: string;
}

function createDefaultState(): InternalBingoState {
  return {
    sessionName: 'Evening Main Session',
    round: 1,
    calledNumbers: [],
    activePatternId: 'standard-line',
    customMask: createDefaultCustomMask(),
    centerFreeEnabled: true,
    autoDrawIntervalSec: 0,
    soundEnabled: true,
    adminLocked: false,
    adminPinSalt: '',
    adminPinHash: '',
    cards: [],
    claims: [],
  };
}

function loadPersistedState(): InternalBingoState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<InternalBingoState>;
      const def = createDefaultState();
      return {
        ...def,
        ...parsed,
      };
    }
  } catch (err) {
    console.error('Failed to load persisted bingo state:', err);
  }
  return createDefaultState();
}

function loadPersistedUsers(): StoredUser[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(USERS_FILE)) {
      const raw = fs.readFileSync(USERS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed as StoredUser[];
      }
    }
  } catch (err) {
    console.error('Failed to load persisted users:', err);
  }
  return [];
}

let state: InternalBingoState = loadPersistedState();
let users: StoredUser[] = loadPersistedUsers();
let autoDrawTimer: NodeJS.Timeout | null = null;

// Active server-side session store (revoked on logout or expiry)
const activeSessions = new Map<string, { userId: string; expiresAt: number }>();

function persistState() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist bingo state:', err);
  }
}

function persistUsers() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist users:', err);
  }
}

function hashSecret(value: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(value, salt, 64).toString('hex');
  return { salt, hash };
}

function verifySecret(value: string, salt: string, expectedHash: string): boolean {
  if (!salt || !expectedHash) return false;
  const computed = crypto.scryptSync(value, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (computed.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(computed, expectedBuf);
}

function safeTimingEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeUser(u: StoredUser): AuthUser {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    createdAt: u.createdAt,
  };
}

function createSessionToken(userId: string): string {
  const jti = crypto.randomBytes(24).toString('hex');
  activeSessions.set(jti, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(jti).digest('hex');
  return `${jti}.${sig}`;
}

function verifySessionToken(token: string | undefined): AuthUser | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [jti, sig] = parts;
  if (!jti || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(jti).digest('hex');
  if (!safeTimingEqualStrings(sig, expectedSig)) return null;

  const session = activeSessions.get(jti);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(jti);
    return null;
  }
  const user = users.find((u) => u.id === session.userId);
  return user ? sanitizeUser(user) : null;
}

function extractBearerToken(req: express.Request): string | undefined {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return undefined;
}

function getAuthenticatedUser(req: express.Request): AuthUser | null {
  return verifySessionToken(extractBearerToken(req));
}

function requireAdmin(req: express.Request, res: express.Response): AuthUser | null {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Please sign in to access Admin Control.' });
    return null;
  }
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Admin role required for this action.' });
    return null;
  }
  return user;
}

const clients = new Map<
  WebSocket,
  {
    id: string;
    role: 'checker' | 'admin';
    connectedAt: number;
    label: string;
  }
>();

function getConnectedDevicesList(): ConnectedDevice[] {
  return Array.from(clients.values()).map((c) => ({
    id: c.id,
    role: c.role,
    connectedAt: c.connectedAt,
    label: c.label,
  }));
}

function publicState(): BingoSessionState {
  const { adminPinSalt: _s, adminPinHash: _h, ...rest } = state;
  return {
    ...rest,
    hasAdminPin: Boolean(state.adminPinHash),
    connectedDevices: getConnectedDevicesList(),
  };
}

function broadcast(event: ServerEvent) {
  const payload = JSON.stringify(event);
  for (const ws of clients.keys()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function broadcastFullState() {
  persistState();
  broadcast({ type: 'state:sync', state: publicState() });
}

function drawRandomBall(): number | null {
  if (state.calledNumbers.length >= 75) {
    return null;
  }
  const calledSet = new Set(state.calledNumbers);
  const available: number[] = [];
  for (let n = 1; n <= 75; n++) {
    if (!calledSet.has(n)) available.push(n);
  }
  if (available.length === 0) return null;
  const pick = available[Math.floor(Math.random() * available.length)];
  state.calledNumbers = [...state.calledNumbers, pick];
  if (state.calledNumbers.length >= 75 && state.autoDrawIntervalSec > 0) {
    state.autoDrawIntervalSec = 0;
    restartAutoDrawTimer();
  }
  broadcastFullState();
  return pick;
}

function restartAutoDrawTimer() {
  if (autoDrawTimer) {
    clearInterval(autoDrawTimer);
    autoDrawTimer = null;
  }
  if (state.autoDrawIntervalSec > 0 && state.calledNumbers.length < 75) {
    autoDrawTimer = setInterval(() => {
      const drawn = drawRandomBall();
      if (drawn === null) {
        state.autoDrawIntervalSec = 0;
        restartAutoDrawTimer();
        broadcastFullState();
      }
    }, state.autoDrawIntervalSec * 1000);
  }
}

function verifyAdminUnlock(req: express.Request): boolean {
  if (!state.adminLocked) return true;
  if (!state.adminPinHash) return false;
  const pinHeader = req.headers['x-admin-pin'];
  if (typeof pinHeader === 'string' && pinHeader) {
    return verifySecret(pinHeader, state.adminPinSalt, state.adminPinHash);
  }
  return false;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  let deviceCounter = 1;

  wss.on('connection', (ws, req) => {
    const id = `dev-${Date.now()}-${deviceCounter++}`;
    const ua = req.headers['user-agent'] || '';
    const isMobile = /Mobile|Android|iPhone/i.test(ua);
    const label = `${isMobile ? 'Mobile' : 'Desktop'} #${deviceCounter - 1}`;

    clients.set(ws, {
      id,
      role: 'checker',
      connectedAt: Date.now(),
      label,
    });

    ws.send(JSON.stringify({ type: 'state:sync', state: publicState() } satisfies ServerEvent));
    broadcast({ type: 'devices:update', connectedDevices: getConnectedDevicesList() });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; role?: 'checker' | 'admin' };
        if (msg.type === 'role:set' && (msg.role === 'checker' || msg.role === 'admin')) {
          const entry = clients.get(ws);
          if (entry) {
            entry.role = msg.role;
            broadcast({ type: 'devices:update', connectedDevices: getConnectedDevicesList() });
          }
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcast({ type: 'devices:update', connectedDevices: getConnectedDevicesList() });
    });
  });

  // =========================================================================
  // Auth Routes
  // =========================================================================
  app.get('/api/auth/me', (req, res) => {
    const user = getAuthenticatedUser(req);
    const hasAdmin = users.some((u) => u.role === 'admin');
    const passcodeEnabled = Boolean(process.env.ADMIN_PASSCODE?.trim());
    res.json({ user, hasAdmin, passcodeEnabled });
  });

  app.post('/api/auth/signup', (req, res) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const inputUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const rawUsername = inputUsername || (rawEmail.includes('@') ? rawEmail.split('@')[0] : '');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const adminPasscode = typeof req.body?.adminPasscode === 'string' ? req.body.adminPasscode.trim() : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!/^[a-zA-Z0-9._@+\-\s]{2,64}$/.test(rawUsername)) {
      res.status(400).json({
        error: 'Display name / username must be 2–64 characters.',
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const exists = users.some(
      (u) =>
        u.email.toLowerCase() === rawEmail ||
        u.username.toLowerCase() === rawUsername.toLowerCase(),
    );
    if (exists) {
      res.status(409).json({ error: 'An account with that email or username already exists.' });
      return;
    }

    const hasAdmin = users.some((u) => u.role === 'admin');
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    let role: UserRole = 'player';
    if (!hasAdmin) {
      // First registered user claims initial Hall Admin role
      role = 'admin';
    } else if (envPasscode && adminPasscode && safeTimingEqualStrings(adminPasscode, envPasscode)) {
      role = 'admin';
    } else if (adminPasscode && envPasscode) {
      res.status(403).json({ error: 'Invalid Hall Admin passcode.' });
      return;
    }

    const { salt, hash } = hashSecret(password);
    const created: StoredUser = {
      id: `usr-${crypto.randomUUID()}`,
      username: rawUsername,
      email: rawEmail,
      role,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: Date.now(),
    };

    users = [...users, created];
    persistUsers();

    const token = createSessionToken(created.id);
    res.status(201).json({
      token,
      user: sanitizeUser(created),
      hasAdmin: users.some((u) => u.role === 'admin'),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Please enter both your email/username and password.' });
      return;
    }

    const found = users.find(
      (u) => u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier,
    );
    if (!found || !verifySecret(password, found.passwordSalt, found.passwordHash)) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const token = createSessionToken(found.id);
    res.json({
      token,
      user: sanitizeUser(found),
      hasAdmin: users.some((u) => u.role === 'admin'),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const [jti] = token.split('.');
      if (jti) activeSessions.delete(jti);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/users', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    res.json({ users: users.map(sanitizeUser) });
  });

  app.patch('/api/auth/users/:id/role', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const role = req.body?.role;
    if (role !== 'admin' && role !== 'player') {
      res.status(400).json({ error: 'Role must be admin or player.' });
      return;
    }
    const target = users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.role === 'admin' && role === 'player') {
      const adminCount = users.filter((u) => u.role === 'admin').length;
      if (adminCount <= 1) {
        res.status(400).json({ error: 'Cannot demote the last remaining Hall Admin.' });
        return;
      }
    }
    users = users.map((u) => (u.id === req.params.id ? { ...u, role } : u));
    persistUsers();
    res.json({ users: users.map(sanitizeUser) });
  });

  // =========================================================================
  // Session & Caller Routes
  // =========================================================================
  app.get('/api/state', (_req, res) => {
    res.json(publicState());
  });

  app.post('/api/session/rename', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    const name = typeof req.body?.sessionName === 'string' ? req.body.sessionName.trim() : '';
    if (!name) {
      res.status(400).json({ error: 'Session name cannot be empty.' });
      return;
    }
    state.sessionName = name.slice(0, 64);
    broadcastFullState();
    res.json(publicState());
  });

  app.post('/api/session/settings', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = req.body ?? {};
    if (body.adminLocked === false && state.adminLocked) {
      const providedPin = typeof body.pin === 'string' ? body.pin : '';
      if (state.adminPinHash && !verifySecret(providedPin, state.adminPinSalt, state.adminPinHash)) {
        res.status(403).json({ error: 'Incorrect Admin PIN.' });
        return;
      }
      state.adminLocked = false;
      broadcastFullState();
      res.json(publicState());
      return;
    }

    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }

    if (typeof body.soundEnabled === 'boolean') {
      state.soundEnabled = body.soundEnabled;
    }
    if (typeof body.centerFreeEnabled === 'boolean') {
      state.centerFreeEnabled = body.centerFreeEnabled;
    }
    if ([0, 5, 10, 15].includes(body.autoDrawIntervalSec)) {
      state.autoDrawIntervalSec = body.autoDrawIntervalSec as AutoDrawInterval;
      restartAutoDrawTimer();
    }
    if (typeof body.adminPin === 'string') {
      const cleanPin = body.adminPin.trim().slice(0, 12);
      if (cleanPin) {
        const { salt, hash } = hashSecret(cleanPin);
        state.adminPinSalt = salt;
        state.adminPinHash = hash;
      } else {
        state.adminPinSalt = '';
        state.adminPinHash = '';
      }
    }
    if (typeof body.adminLocked === 'boolean') {
      state.adminLocked = body.adminLocked;
    }
    if (typeof body.round === 'number' && Number.isInteger(body.round) && body.round >= 1) {
      state.round = body.round;
    }
    if (body.newRound === true) {
      state.round += 1;
      state.calledNumbers = [];
      state.autoDrawIntervalSec = 0;
      restartAutoDrawTimer();
    }

    broadcastFullState();
    res.json(publicState());
  });

  app.post('/api/caller/draw', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    const ball = drawRandomBall();
    if (ball === null) {
      res.status(400).json({ error: 'All 75 numbers have already been called.' });
      return;
    }
    res.json({ ball, state: publicState() });
  });

  app.post('/api/caller/toggle', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    const num = Number(req.body?.number);
    if (!Number.isInteger(num) || num < 1 || num > 75) {
      res.status(400).json({ error: 'Number must be an integer between 1 and 75.' });
      return;
    }
    if (state.calledNumbers.includes(num)) {
      state.calledNumbers = state.calledNumbers.filter((n) => n !== num);
    } else {
      state.calledNumbers = [...state.calledNumbers, num];
    }
    broadcastFullState();
    res.json(publicState());
  });

  app.post('/api/caller/undo', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    if (state.calledNumbers.length === 0) {
      res.status(400).json({ error: 'No called numbers to undo.' });
      return;
    }
    state.calledNumbers = state.calledNumbers.slice(0, -1);
    broadcastFullState();
    res.json(publicState());
  });

  app.post('/api/caller/reset', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    state.calledNumbers = [];
    state.autoDrawIntervalSec = 0;
    restartAutoDrawTimer();
    broadcastFullState();
    res.json(publicState());
  });

  app.post('/api/pattern', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    const patternId = typeof req.body?.patternId === 'string' ? req.body.patternId : state.activePatternId;
    const customMask = Array.isArray(req.body?.customMask) ? req.body.customMask : state.customMask;
    state.activePatternId = patternId;
    state.customMask = customMask;
    broadcastFullState();
    res.json(publicState());
  });

  app.post('/api/cards/generate', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    const count = Math.min(Math.max(Number(req.body?.count) || 5, 1), 200);
    const nextNum = parseInt(nextCardId(state.cards).replace('CARD-', ''), 10) || 101;
    const batch = generateCardBatch(count, nextNum, 'CARD');
    state.cards = [...state.cards, ...batch];
    broadcastFullState();
    res.json({ added: batch.length, state: publicState() });
  });

  app.post('/api/cards', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    const incoming = Array.isArray(req.body?.cards)
      ? req.body.cards
      : req.body?.card
        ? [req.body.card]
        : [];

    if (incoming.length === 0) {
      res.status(400).json({ error: 'No cards provided.' });
      return;
    }

    const existingIds = new Set(state.cards.map((c) => c.id.toUpperCase()));
    const created: BingoCard[] = [];

    for (const item of incoming) {
      const grid = item.grid;
      const err = validateBingoGrid(grid);
      if (err) {
        res.status(400).json({ error: err });
        return;
      }
      let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().toUpperCase() : '';
      if (!id || existingIds.has(id)) {
        id = nextCardId([...state.cards, ...created]);
      }
      existingIds.add(id);
      created.push({
        id,
        label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : `Player ${id}`,
        grid,
        pinned: Boolean(item.pinned),
        createdAt: Date.now() + created.length,
      });
    }

    state.cards = [...state.cards, ...created];
    broadcastFullState();
    res.json({ added: created.length, state: publicState() });
  });

  app.patch('/api/cards/:id/pin', (req, res) => {
    const targetId = req.params.id;
    const idx = state.cards.findIndex((c) => c.id === targetId);
    if (idx === -1) {
      res.status(404).json({ error: 'Card not found.' });
      return;
    }
    state.cards = state.cards.map((c) =>
      c.id === targetId ? { ...c, pinned: !c.pinned } : c,
    );
    broadcastFullState();
    res.json(publicState());
  });

  app.delete('/api/cards/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    const targetId = req.params.id;
    state.cards = state.cards.filter((c) => c.id !== targetId);
    broadcastFullState();
    res.json(publicState());
  });

  app.delete('/api/cards', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    state.cards = [];
    broadcastFullState();
    res.json(publicState());
  });

  app.post('/api/claims', (req, res) => {
    const body = req.body ?? {};
    const authUser = getAuthenticatedUser(req);
    const cardId = typeof body.cardId === 'string' && body.cardId.trim() ? body.cardId.trim().toUpperCase() : 'MANUAL';
    const label = typeof body.label === 'string' && body.label.trim() ? body.label.trim() : 'Manual Check';
    const grid = body.grid;

    const validationError = validateBingoGrid(grid);
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }

    const evaluation = evaluateCard(
      { id: cardId, grid },
      state.calledNumbers,
      state.activePatternId,
      state.customMask,
      state.centerFreeEnabled,
    );
    const pattern = getPatternById(state.activePatternId, state.customMask);

    const claim: VerificationClaim = {
      id: `CLM-${Date.now().toString(36).toUpperCase()}`,
      cardId,
      label,
      grid,
      round: state.round,
      patternId: pattern.id,
      patternName: pattern.name,
      isWinner: evaluation.isWinner,
      remaining: evaluation.remaining,
      totalMatched: evaluation.totalMatched,
      status: 'pending',
      submittedAt: Date.now(),
      deviceLabel: authUser ? authUser.username : 'Player Device',
    };

    state.claims = [claim, ...state.claims].slice(0, 100);
    broadcastFullState();
    res.json({ claim, state: publicState() });
  });

  app.patch('/api/claims/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    const status = req.body?.status;
    if (status !== 'verified' && status !== 'rejected' && status !== 'pending') {
      res.status(400).json({ error: 'Invalid claim status.' });
      return;
    }
    state.claims = state.claims.map((clm) =>
      clm.id === req.params.id ? { ...clm, status } : clm,
    );
    broadcastFullState();
    res.json(publicState());
  });

  app.delete('/api/claims/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    state.claims = state.claims.filter((clm) => clm.id !== req.params.id);
    broadcastFullState();
    res.json(publicState());
  });

  app.post('/api/claims/clear', (req, res) => {
    if (!requireAdmin(req, res)) return;
    if (!verifyAdminUnlock(req)) {
      res.status(403).json({ error: 'Admin controls are locked.' });
      return;
    }
    state.claims = [];
    broadcastFullState();
    res.json(publicState());
  });

  // Vite dev middleware or static production build
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Grand Hall Bingo server running on http://0.0.0.0:${PORT}`);
    restartAutoDrawTimer();
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
