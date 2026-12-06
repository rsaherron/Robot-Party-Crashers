import { useEffect, useRef, useState } from 'react';
import type { TransportMode, ViewMode } from './net/protocol';
import { clearSession, loadSession, type PersistedSession } from './net/storage';
import { useGameStore, type AppMode } from './store/useGameStore';
import { ControllerView } from './views/ControllerView';
import { FullView } from './views/FullView';
import { StageView } from './views/StageView';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 4;

function generateRoomCode(): string {
  let code = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(ROOM_CODE_LENGTH);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    return code;
  }

  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

function isValidViewMode(value: string | null): value is ViewMode {
  return value === 'stage' || value === 'controller' || value === 'full';
}

function parseTransport(value: string | null): TransportMode {
  return value === 'nostr' ? 'nostr' : 'mqtt';
}

function buildRoomUrl(
  roomCode: string,
  mode: ViewMode,
  transport: TransportMode,
): string {
  const params = new URLSearchParams();
  params.set('room', roomCode);
  params.set('mode', mode);
  if (transport === 'nostr') {
    params.set('transport', 'nostr');
  }
  return `${window.location.pathname}?${params.toString()}`;
}

export function App() {
  const mode = useGameStore((s) => s.mode);
  const errorMessage = useGameStore((s) => s.errorMessage);
  const startHost = useGameStore((s) => s.startHost);
  const joinAsClient = useGameStore((s) => s.joinAsClient);
  const dismissError = useGameStore((s) => s.dismissError);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [selectedTransport, setSelectedTransport] = useState<TransportMode>('mqtt');
  const [savedSession, setSavedSession] = useState<PersistedSession | null>(() =>
    loadSession(),
  );
  const [joinValidationError, setJoinValidationError] = useState<string | null>(null);

  const didParseUrlRef = useRef(false);
  const prevModeRef = useRef<AppMode>(mode);

  // Parse initial URL query params on mount
  useEffect(() => {
    if (didParseUrlRef.current) return;
    didParseUrlRef.current = true;

    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawRoom = params.get('room')?.trim().toUpperCase() ?? '';
    const rawMode = params.get('mode');
    const parsedTransport = parseTransport(params.get('transport'));

    setSelectedTransport(parsedTransport);

    if (/^[A-Z0-9]{4,}$/.test(rawRoom) && isValidViewMode(rawMode)) {
      if (rawMode === 'stage') {
        void startHost(rawRoom, parsedTransport);
      } else {
        void joinAsClient(rawRoom, rawMode, parsedTransport);
      }
    }
  }, [startHost, joinAsClient]);

  // Clean URL query params whenever returning to 'home' from an active view
  useEffect(() => {
    const prevMode = prevModeRef.current;
    prevModeRef.current = mode;

    if (prevMode !== 'home' && mode === 'home') {
      if (typeof window !== 'undefined' && window.location.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }
      setSavedSession(loadSession());
    }
  }, [mode]);

  const launchMode = (
    roomCode: string,
    targetMode: ViewMode,
    transport: TransportMode,
  ) => {
    const normalized = roomCode.trim().toUpperCase();
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', buildRoomUrl(normalized, targetMode, transport));
    }
    if (targetMode === 'stage') {
      void startHost(normalized, transport);
    } else {
      void joinAsClient(normalized, targetMode, transport);
    }
  };

  const handleHostStage = () => {
    const code = generateRoomCode();
    launchMode(code, 'stage', selectedTransport);
  };

  const handleJoinRoom = (targetMode: 'controller' | 'full') => {
    const normalized = joinCodeInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(normalized)) {
      setJoinValidationError('Enter a 4 to 8 character alphanumeric room code.');
      return;
    }
    setJoinValidationError(null);
    launchMode(normalized, targetMode, selectedTransport);
  };

  const handleResumeSession = () => {
    if (!savedSession) return;
    launchMode(savedSession.roomCode, savedSession.mode, savedSession.transport);
  };

  const handleDismissSession = () => {
    clearSession();
    setSavedSession(null);
  };

  if (mode === 'stage') {
    return <StageView />;
  }

  if (mode === 'controller') {
    return <ControllerView />;
  }

  if (mode === 'full') {
    return <FullView />;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl space-y-6">
        {/* Header */}
        <header className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-cyan-300">
            Zero-Backend P2P WebRTC
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
            Robot Party Crashers
          </h1>
          <p className="text-sm sm:text-base text-slate-400">
            Simultaneous Turn-Based Robot Battler — Milestone 1 PoC
          </p>
        </header>

        {/* Store Error Banner */}
        {errorMessage && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={dismissError}
              className="rounded-md border border-rose-400/30 bg-rose-500/20 hover:bg-rose-500/30 px-2.5 py-1 text-xs font-bold text-rose-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Resume Previous Session Card */}
        {savedSession && (
          <section
            data-testid="resume-session-card"
            className="rounded-2xl border border-emerald-500/40 bg-emerald-950/25 p-5 shadow-[0_0_28px_rgba(16,185,129,0.12)]"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-300">
                    Resume Previous Session
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <span>
                    Room{' '}
                    <strong className="font-mono text-white">
                      {savedSession.roomCode}
                    </strong>
                  </span>
                  <span className="text-slate-600">·</span>
                  <span>
                    Mode{' '}
                    <strong className="uppercase text-cyan-300">
                      {savedSession.mode}
                    </strong>
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono uppercase text-slate-400">
                    {savedSession.transport}
                  </span>
                  {savedSession.ownedSeatIds.length > 0 && (
                    <>
                      <span className="text-slate-600">·</span>
                      <span className="text-emerald-300 font-semibold">
                        Seats: {savedSession.ownedSeatIds.join(', ')}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResumeSession}
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black px-4 py-2.5 text-xs uppercase tracking-wider transition cursor-pointer touch-manipulation"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={handleDismissSession}
                  className="rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 font-semibold px-3 py-2.5 text-xs transition cursor-pointer touch-manipulation"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Host on Big Screen Card */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:p-6 shadow-xl space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white">
              Start a Party Room
            </h2>
            <p className="text-xs text-slate-400">
              Open the arena and QR code on a TV or shared screen. Players join
              from their phones.
            </p>
          </div>

          <button
            type="button"
            onClick={handleHostStage}
            data-testid="host-stage-btn"
            className="w-full rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black py-3.5 px-5 text-sm sm:text-base tracking-wide shadow-[0_0_24px_rgba(34,211,238,0.28)] transition cursor-pointer touch-manipulation"
          >
            Host on Big Screen (Stage View)
          </button>
        </section>

        {/* Join Existing Room Card */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 sm:p-6 shadow-xl space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white">
              Join Existing Room
            </h2>
            <p className="text-xs text-slate-400">
              Enter the room code shown on the Stage View screen.
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="join-room-code"
              className="block text-xs font-bold uppercase tracking-wider text-slate-400"
            >
              Room Code
            </label>
            <input
              id="join-room-code"
              data-testid="join-room-input"
              type="text"
              value={joinCodeInput}
              maxLength={8}
              placeholder="ABCD"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                const next = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                setJoinCodeInput(next);
                if (joinValidationError) {
                  setJoinValidationError(null);
                }
              }}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 font-mono text-xl font-black tracking-[0.25em] text-center text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25"
            />
            {joinValidationError && (
              <p className="text-xs font-semibold text-rose-400">
                {joinValidationError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleJoinRoom('controller')}
              data-testid="join-controller-btn"
              className="rounded-xl border border-indigo-400/40 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-100 font-bold py-3 px-4 text-sm transition cursor-pointer touch-manipulation"
            >
              Join as Phone Controller
            </button>
            <button
              type="button"
              onClick={() => handleJoinRoom('full')}
              data-testid="join-full-btn"
              className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold py-3 px-4 text-sm transition cursor-pointer touch-manipulation"
            >
              Join as Full View
            </button>
          </div>
        </section>

        {/* Transport Selector */}
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Signaling Transport
            </h2>
            <p className="text-[11px] text-slate-500">
              Both host and players must use the same transport.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setSelectedTransport('mqtt')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                selectedTransport === 'mqtt'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              MQTT (Default)
            </button>
            <button
              type="button"
              onClick={() => setSelectedTransport('nostr')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                selectedTransport === 'nostr'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Nostr (Fallback)
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

export default App;
