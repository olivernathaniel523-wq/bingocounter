export type PatternCategory = 'classic' | 'letters' | 'numbers';

export interface PatternDefinition {
  id: string;
  name: string;
  category: PatternCategory;
  description: string;
  /** Preview 5x5 boolean grid shown in pattern selector & active card */
  previewMask: boolean[][];
  /** One or more winning 5x5 boolean masks (e.g. Standard Line has 12 masks) */
  masks: boolean[][][];
}

export interface BingoCard {
  id: string;
  label: string;
  /** 5x5 grid [row][col]; 0 denotes FREE space at [2][2] */
  grid: number[][];
  pinned: boolean;
  createdAt: number;
}

export type CardProximityStatus = 'winner' | '1-away' | '3-to-go' | 'active';

export interface CardEvaluation {
  cardId: string;
  isWinner: boolean;
  remaining: number;
  totalMatched: number;
  patternMatched: number;
  patternTotal: number;
  bestMask: boolean[][];
  neededNumbers: number[];
  status: CardProximityStatus;
}

export type ClaimStatus = 'pending' | 'verified' | 'rejected';

export interface VerificationClaim {
  id: string;
  cardId: string;
  label: string;
  grid: number[][];
  round: number;
  patternId: string;
  patternName: string;
  isWinner: boolean;
  remaining: number;
  totalMatched: number;
  status: ClaimStatus;
  submittedAt: number;
  deviceLabel: string;
}

export interface ConnectedDevice {
  id: string;
  role: 'checker' | 'agent' | 'admin';
  connectedAt: number;
  label: string;
  userId?: string;
  isCurrentDevice?: boolean;
}

export type AutoDrawInterval = 0 | 5 | 10 | 15;

export type UserRole = 'admin' | 'agent' | 'player';

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
  createdAt: number;
}

export interface BingoSessionState {
  sessionName: string;
  round: number;
  calledNumbers: number[];
  activePatternId: string;
  customMask: boolean[][];
  centerFreeEnabled: boolean;
  autoDrawIntervalSec: AutoDrawInterval;
  soundEnabled: boolean;
  adminLocked: boolean;
  cards: BingoCard[];
  claims: VerificationClaim[];
  connectedDevices: ConnectedDevice[];
}

export type ServerEvent =
  | { type: 'state:sync'; state: BingoSessionState }
  | { type: 'devices:update'; connectedDevices: ConnectedDevice[] }
  | { type: 'ball:called'; number: number; calledNumbers: number[] }
  | { type: 'claim:created'; claim: VerificationClaim }
  | { type: 'error'; message: string };
