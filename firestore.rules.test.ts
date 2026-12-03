/**
 * Security Rules Verification Specification for Grand Hall Bingo
 * Validates the 12 "Dirty Dozen" payloads against firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  {
    name: 'Identity Spoofing on Claim Create',
    path: '/sessions/main/claims/CLM-SPOOF',
    operation: 'create',
    payload: { submittedBy: 'victim-uid', status: 'pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Self-Assigned Admin Role on User Profile Create',
    path: '/users/attacker-uid',
    operation: 'create',
    payload: { uid: 'attacker-uid', displayName: 'Attacker', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Unverified Email Spoofing Admin Bypass',
    path: '/sessions/main',
    operation: 'update',
    auth: { uid: 'spoof', token: { email: 'olivernathaniel523@gmail.com', email_verified: false } },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Shadow Field Injection on Session Update',
    path: '/sessions/main',
    operation: 'update',
    payload: { ghostField: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Path Variable ID Poisoning',
    path: `/sessions/main/cards/${'A'.repeat(200)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Orphaned Claim Under Nonexistent Session',
    path: '/sessions/does-not-exist/claims/CLM-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Non-Admin Claim Status Escalation',
    path: '/sessions/main/claims/CLM-1',
    operation: 'update',
    payload: { status: 'verified' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Unauthorized PII Private Info Read',
    path: '/users/victim-uid/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Client Timestamp Forgery on Card Create',
    path: '/sessions/main/cards/CARD-101',
    operation: 'create',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Immutable Field Mutation on Card Update',
    path: '/sessions/main/cards/CARD-101',
    operation: 'update',
    payload: { createdBy: 'attacker-uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Array Size Exhaustion on Session Update',
    path: '/sessions/main',
    operation: 'update',
    payload: { calledNumbers: Array.from({ length: 80 }, (_, i) => i + 1) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Unauthenticated Users Collection List Scraping',
    path: '/users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
] as const;
