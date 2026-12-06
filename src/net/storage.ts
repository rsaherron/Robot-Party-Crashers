import type { TransportMode, ViewMode } from './protocol';

const CLIENT_ID_KEY = 'rpc_client_id';
const SESSION_KEY = 'rpc_session';

function getStorageSuffix(): string {
  try {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    const device = params.get('device')?.trim() ?? '';
    return device.replace(/[^a-zA-Z0-9_-]/g, '');
  } catch {
    return '';
  }
}

function getClientIdKey(): string {
  const suffix = getStorageSuffix();
  return suffix ? `${CLIENT_ID_KEY}:${suffix}` : CLIENT_ID_KEY;
}

function getSessionKey(): string {
  const suffix = getStorageSuffix();
  return suffix ? `${SESSION_KEY}:${suffix}` : SESSION_KEY;
}

export interface PersistedSession {
  roomCode: string;
  robotId: string | null;
  ownedSeatIds: string[];
  mode: ViewMode;
  transport: TransportMode;
  updatedAt: number;
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

function generateClientId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through to deterministic-shape fallback when randomUUID is unavailable.
  }
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 10);
  const extraPart = Math.random().toString(36).slice(2, 10);
  return `rpc-${timePart}-${randPart}-${extraPart}`;
}

/**
 * Returns the persistent client UUID for this browser, creating and storing one if absent.
 */
export function getOrCreateClientId(): string {
  const storage = getSafeStorage();
  if (storage) {
    try {
      const existing = storage.getItem(getClientIdKey());
      if (existing && existing.trim().length > 0) {
        return existing;
      }
    } catch {
      // Ignore storage read errors in restricted browsing contexts.
    }
  }

  const created = generateClientId();
  if (storage) {
    try {
      storage.setItem(getClientIdKey(), created);
    } catch {
      // Ignore storage write errors in private browsing or quota-exceeded contexts.
    }
  }
  return created;
}

/**
 * Persists the active room/seat session so mobile clients can auto-reclaim after refresh or sleep.
 */
export function saveSession(session: PersistedSession): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(getSessionKey(), JSON.stringify(session));
  } catch {
    // Ignore storage write failures.
  }
}

/**
 * Loads the persisted room/seat session from localStorage, returning null if missing or invalid.
 */
export function loadSession(): PersistedSession | null {
  const storage = getSafeStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(getSessionKey());
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    const record = parsed as Record<string, unknown>;
    if (typeof record.roomCode !== 'string' || record.roomCode.trim().length === 0) {
      return null;
    }

    const mode: ViewMode =
      record.mode === 'stage' || record.mode === 'controller' || record.mode === 'full'
        ? record.mode
        : 'controller';

    const transport: TransportMode = record.transport === 'nostr' ? 'nostr' : 'mqtt';

    const robotId = typeof record.robotId === 'string' && record.robotId.length > 0
      ? record.robotId
      : null;

    const ownedSeatIds = Array.isArray(record.ownedSeatIds)
      ? record.ownedSeatIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : robotId
        ? [robotId]
        : [];

    const updatedAt = typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
      ? record.updatedAt
      : Date.now();

    return {
      roomCode: record.roomCode,
      robotId,
      ownedSeatIds,
      mode,
      transport,
      updatedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Removes any persisted session from localStorage.
 */
export function clearSession(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(getSessionKey());
  } catch {
    // Ignore storage removal errors.
  }
}
