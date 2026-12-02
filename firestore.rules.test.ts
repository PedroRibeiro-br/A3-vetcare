/**
 * Phase 0: Payload-First Security TDD specification for VetCare Firestore Rules.
 * Verifies all "Dirty Dozen" adversarial payloads must fail with PERMISSION_DENIED.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actorUid: string | null;
  emailVerified: boolean;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-user profile read (PII leak)',
    actorUid: 'user-b',
    emailVerified: true,
    operation: 'get',
    path: '/users/user-a',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-user file listing',
    actorUid: 'user-b',
    emailVerified: true,
    operation: 'list',
    path: '/users/user-a/files',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user file deletion',
    actorUid: 'user-b',
    emailVerified: true,
    operation: 'delete',
    path: '/users/user-a/files/file-1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity spoofing on file metadata creation',
    actorUid: 'user-b',
    emailVerified: true,
    operation: 'create',
    path: '/users/user-b/files/file-2',
    payload: {
      ownerId: 'user-a',
      name: 'exame.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      category: 'Exame',
      storagePath: 'users/user-b/files/file-2_exame.pdf',
      storageProvider: 'firebase-storage',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow privilege injection on user creation',
    actorUid: 'user-a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user-a',
    payload: {
      uid: 'user-a',
      email: 'a@vetcare.com',
      nome: 'User A',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow field update on file metadata',
    actorUid: 'user-a',
    emailVerified: true,
    operation: 'update',
    path: '/users/user-a/files/file-1',
    payload: {
      name: 'novo.pdf',
      verifiedFlag: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Immutable uploadedAt mutation on file update',
    actorUid: 'user-a',
    emailVerified: true,
    operation: 'update',
    path: '/users/user-a/files/file-1',
    payload: {
      uploadedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client timestamp spoofing on create',
    actorUid: 'user-a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user-a/files/file-3',
    payload: {
      ownerId: 'user-a',
      name: 'laudo.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 512,
      category: 'Exame',
      storagePath: 'users/user-a/files/file-3_laudo.pdf',
      storageProvider: 'firebase-storage',
      uploadedAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Path variable ID poisoning (>128 chars or invalid chars)',
    actorUid: 'user-a',
    emailVerified: true,
    operation: 'create',
    path: `/users/user-a/files/${'x'.repeat(150)}`,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'String size limit overflow on file name',
    actorUid: 'user-a',
    emailVerified: true,
    operation: 'create',
    path: '/users/user-a/files/file-4',
    payload: {
      ownerId: 'user-a',
      name: 'a'.repeat(250),
      mimeType: 'application/pdf',
      sizeBytes: 512,
      category: 'Exame',
      storagePath: 'users/user-a/files/file-4_a.pdf',
      storageProvider: 'firebase-storage',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unverified email write attempt',
    actorUid: 'user-a',
    emailVerified: false,
    operation: 'create',
    path: '/users/user-a',
    payload: {
      uid: 'user-a',
      email: 'a@vetcare.com',
      nome: 'User A',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Terminal state locking violation on completed appointment',
    actorUid: 'user-a',
    emailVerified: true,
    operation: 'update',
    path: '/users/user-a/appointments/con-done',
    payload: {
      status: 'Agendada',
    },
    expected: 'PERMISSION_DENIED',
  },
];
