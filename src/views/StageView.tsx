import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ArenaGrid } from '../components/ArenaGrid';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { SEAT_IDS, type SeatId } from '../engine/simulate';
import { REGISTERS_PER_TURN, type Command, type Direction } from '../engine/types';
import { useGameStore } from '../store/useGameStore';

const FACING_ARROWS: Record<Direction, string> = {
  N: '↑',
  E: '→',
  S: '↓',
  W: '←',
};

const COMMAND_LABELS: Record<Command, string> = {
  FORWARD: 'Forward',
  TURN_LEFT: 'Turn Left',
  TURN_RIGHT: 'Turn Right',
  WAIT: 'Wait',
};

function getSeatBadge(seatId: string): string {
  const index = SEAT_IDS.indexOf(seatId as SeatId);
  return index !== -1 ? `P${index + 1}` : seatId.toUpperCase();
}

export function StageView() {
  const roomCode = useGameStore((s) => s.roomCode);
  const transport = useGameStore((s) => s.transport);
  const connectionStatus = useGameStore((s) => s.connectionStatus);
  const peerCount = useGameStore((s) => s.peerCount);
  const errorMessage = useGameStore((s) => s.errorMessage);
  const gameState = useGameStore((s) => s.gameState);
  const displayedState = useGameStore((s) => s.displayedState);
  const seats = useGameStore((s) => s.seats);
  const phase = useGameStore((s) => s.phase);
  const stateHash = useGameStore((s) => s.stateHash);
  const activeResolution = useGameStore((s) => s.activeResolution);
  const animatingStepIndex = useGameStore((s) => s.animatingStepIndex);
  const localOwnedSeatIds = useGameStore((s) => s.localOwnedSeatIds);
  const activeLocalSeatId = useGameStore((s) => s.activeLocalSeatId);
  const draftCommandsBySeat = useGameStore((s) => s.draftCommandsBySeat);

  const resetMatch = useGameStore((s) => s.resetMatch);
  const leaveRoom = useGameStore((s) => s.leaveRoom);
  const removeDisconnectedSeat = useGameStore((s) => s.removeDisconnectedSeat);
  const dismissError = useGameStore((s) => s.dismissError);
  const claimAdditionalLocalSeat = useGameStore((s) => s.claimAdditionalLocalSeat);
  const releaseLocalSeat = useGameStore((s) => s.releaseLocalSeat);
  const selectLocalSeat = useGameStore((s) => s.selectLocalSeat);
  const appendCommand = useGameStore((s) => s.appendCommand);
  const removeCommandAt = useGameStore((s) => s.removeCommandAt);
  const clearDraft = useGameStore((s) => s.clearDraft);
  const lockInActiveSeat = useGameStore((s) => s.lockInActiveSeat);
  const unlockActiveSeat = useGameStore((s) => s.unlockActiveSeat);

  const [copiedTarget, setCopiedTarget] = useState<'controller' | 'full' | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  const transportQuery = transport === 'nostr' ? '&transport=nostr' : '';
  const controllerUrl = `${baseUrl}?room=${roomCode}&mode=controller${transportQuery}`;
  const fullUrl = `${baseUrl}?room=${roomCode}&mode=full${transportQuery}`;

  const activeStepFrame =
    animatingStepIndex !== null && activeResolution
      ? activeResolution.frames[animatingStepIndex]
      : null;

  const handleCopy = async (target: 'controller' | 'full', value: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedTarget(target);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedTarget(null);
      }, 2000);
    } catch {
      // Clipboard API may be unavailable in insecure contexts; ignore silently.
    }
  };

  const handleLeaveRoom = async () => {
    await leaveRoom();
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const activeDraft = activeLocalSeatId
    ? draftCommandsBySeat[activeLocalSeatId] ?? []
    : [];
  const activeSeatLocked = activeLocalSeatId
    ? Boolean(seats[activeLocalSeatId]?.lockedIn)
    : false;
  const activeRobot = activeLocalSeatId
    ? displayedState.robots[activeLocalSeatId] ?? gameState.robots[activeLocalSeatId]
    : null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800/90 bg-slate-900/75 backdrop-blur px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">
              Robot Party Crashers
            </h1>
            <span className="rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              Stage View
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ConnectionBadge
              mode="stage"
              roomCode={roomCode}
              transport={transport}
              status={connectionStatus}
              peerCount={peerCount}
              turn={displayedState.turn}
              stateHash={stateHash}
            />

            <button
              type="button"
              onClick={resetMatch}
              className="rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1.5 text-xs font-bold text-amber-200 transition cursor-pointer touch-manipulation"
            >
              Reset Match
            </button>

            <button
              type="button"
              onClick={handleLeaveRoom}
              className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-bold text-slate-200 transition cursor-pointer touch-manipulation"
            >
              Leave Room
            </button>
          </div>
        </div>
      </header>

      {/* Error Banner */}
      {errorMessage && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-2.5 text-sm text-rose-200">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={dismissError}
              className="rounded-md border border-rose-400/30 bg-rose-500/20 hover:bg-rose-500/30 px-2.5 py-1 text-xs font-bold text-rose-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px] gap-6 items-start">
        {/* Left / Center Primary Arena Area */}
        <section className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-6 shadow-xl">
          <ArenaGrid
            state={displayedState}
            activeStepFrame={activeStepFrame}
            animatingStepIndex={animatingStepIndex}
            highlightRobotIds={localOwnedSeatIds}
          />

          <div className="mt-4 w-full max-w-[480px] flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="uppercase tracking-wider font-bold text-slate-400">
                Turn
              </span>
              <span className="font-mono font-bold text-sm text-cyan-300">
                {displayedState.turn}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400 uppercase font-semibold">
                {phase === 'RESOLVING' ? 'Resolving Steps' : 'Waiting for Lock-In'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 font-mono">
              <span className="text-slate-500">Sync</span>
              <span
                data-testid="sync-hash"
                className="rounded bg-slate-900 border border-slate-700/80 px-2 py-0.5 font-bold text-emerald-300"
              >
                #{stateHash}
              </span>
            </div>
          </div>
        </section>

        {/* Right Sidebar: Join Panel, Roster, Optional Solo Test */}
        <aside className="flex flex-col gap-5">
          {/* 1. Join Panel */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Scan to Join
              </h2>
              <span className="text-[11px] font-mono uppercase text-cyan-300">
                {transport}
              </span>
            </div>

            <div className="flex flex-col items-center text-center gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                  Room Code
                </p>
                <div
                  data-testid="room-code"
                  className="font-mono text-4xl sm:text-5xl font-black tracking-[0.22em] text-cyan-300 drop-shadow-[0_0_16px_rgba(34,211,238,0.3)] select-all"
                >
                  {roomCode}
                </div>
              </div>

              <div className="bg-white p-3 rounded-2xl inline-block shadow-[0_0_24px_rgba(255,255,255,0.12)]">
                <QRCodeSVG
                  value={controllerUrl}
                  size={180}
                  level="M"
                  marginSize={4}
                  bgColor="#ffffff"
                  fgColor="#0f172a"
                />
              </div>

              {/* Copyable / Clickable Join URLs */}
              <div className="w-full space-y-2.5 text-left">
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Phone Controller
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('controller', controllerUrl)}
                      className="rounded-md border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-2.5 py-1 text-[11px] font-bold text-cyan-200 transition cursor-pointer"
                    >
                      {copiedTarget === 'controller' ? 'Copied!' : 'Copy Phone Link'}
                    </button>
                  </div>
                  <a
                    href={controllerUrl}
                    target="_blank"
                    rel="noreferrer"
                    data-testid="controller-join-url"
                    className="block font-mono text-[11px] text-cyan-300/90 hover:text-cyan-200 underline break-all"
                  >
                    {controllerUrl}
                  </a>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Remote Laptop / Tablet
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('full', fullUrl)}
                      className="rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-200 transition cursor-pointer"
                    >
                      {copiedTarget === 'full' ? 'Copied!' : 'Copy Full View Link'}
                    </button>
                  </div>
                  <a
                    href={fullUrl}
                    target="_blank"
                    rel="noreferrer"
                    data-testid="full-join-url"
                    className="block font-mono text-[11px] text-slate-300 hover:text-white underline break-all"
                  >
                    {fullUrl}
                  </a>
                </div>
              </div>
            </div>
          </section>

          {/* 2. Player Roster */}
          <section
            data-testid="stage-roster"
            className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg"
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Player Roster
              </h2>
              <span className="font-mono text-xs text-slate-400">
                {gameState.seatOrder.length} / 4 Joined
              </span>
            </div>

            {gameState.seatOrder.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/50 p-4 text-center text-xs text-slate-400 leading-relaxed">
                No players have joined yet. Scan the QR code on a phone or open
                the Full View link to claim a robot seat.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {gameState.seatOrder.map((seatId) => {
                  const robot =
                    displayedState.robots[seatId] ?? gameState.robots[seatId];
                  const seat = seats[seatId];
                  if (!robot) return null;

                  const isOnline = seat ? seat.connected : false;
                  const isLockedIn = seat ? seat.lockedIn : false;

                  return (
                    <li
                      key={seatId}
                      data-testid={`roster-seat-${seatId}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="h-4 w-4 rounded-full shrink-0 ring-2 ring-white/25"
                          style={{ backgroundColor: robot.color }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-black text-white">
                              {getSeatBadge(seatId)}
                            </span>
                            <span className="font-bold text-sm text-white truncate">
                              {robot.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 mt-0.5">
                            <span>
                              ({robot.pos.x}, {robot.pos.y})
                            </span>
                            <span className="text-cyan-300 font-bold">
                              {FACING_ARROWS[robot.facing]} {robot.facing}
                            </span>
                            <span className="text-slate-600">·</span>
                            <span
                              className={
                                isOnline ? 'text-emerald-400' : 'text-amber-400'
                              }
                            >
                              {isOnline ? 'Online' : 'Sleeping'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isLockedIn ? (
                          <span
                            data-testid={`ready-check-${seatId}`}
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300"
                          >
                            <span aria-hidden="true">✓</span> Ready
                          </span>
                        ) : (
                          <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-400">
                            Planning
                          </span>
                        )}

                        {!isOnline && (
                          <button
                            type="button"
                            onClick={() => removeDisconnectedSeat(seatId)}
                            className="rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1 text-[11px] font-bold text-rose-200 transition cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 3. Subtle Optional Host Solo-Test Toggle */}
          <section className="rounded-2xl border border-slate-800/70 bg-slate-900/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-400">
                  Optional Solo Test
                </p>
                <p className="text-[11px] text-slate-500">
                  Stage owns 0 seats by default.
                </p>
              </div>
              <button
                type="button"
                onClick={claimAdditionalLocalSeat}
                disabled={phase !== 'PLANNING' || gameState.seatOrder.length >= 4}
                className="rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-1.5 text-xs font-semibold text-slate-300 transition cursor-pointer"
              >
                + Add Local Host Seat
              </button>
            </div>

            {localOwnedSeatIds.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {localOwnedSeatIds.map((seatId) => (
                    <div key={seatId} className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => selectLocalSeat(seatId)}
                        className={`rounded-md px-2 py-1 text-[11px] font-bold cursor-pointer ${
                          activeLocalSeatId === seatId
                            ? 'bg-cyan-500/25 border border-cyan-400/50 text-cyan-200'
                            : 'bg-slate-800 border border-slate-700 text-slate-300'
                        }`}
                      >
                        {getSeatBadge(seatId)}
                      </button>
                      <button
                        type="button"
                        onClick={() => releaseLocalSeat(seatId)}
                        title={`Release ${getSeatBadge(seatId)}`}
                        className="rounded-md bg-slate-900 border border-slate-700 hover:border-rose-500/50 px-1.5 py-1 text-[10px] text-slate-400 hover:text-rose-300 cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>

                {activeLocalSeatId && activeRobot && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-200">
                        {getSeatBadge(activeLocalSeatId)} {activeRobot.name}
                      </span>
                      <span className="font-mono text-slate-400">
                        {activeDraft.length}/{REGISTERS_PER_TURN} queued
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {[0, 1, 2].map((slot) => {
                        const cmd = activeDraft[slot];
                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={!cmd || activeSeatLocked || phase !== 'PLANNING'}
                            onClick={() => removeCommandAt(slot)}
                            className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1.5 text-[11px] font-mono text-slate-300 disabled:opacity-60 cursor-pointer"
                          >
                            {cmd ? COMMAND_LABELS[cmd] : `Slot ${slot + 1}`}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {(['FORWARD', 'TURN_LEFT', 'TURN_RIGHT', 'WAIT'] as Command[]).map(
                        (cmd) => (
                          <button
                            key={cmd}
                            type="button"
                            disabled={
                              activeSeatLocked ||
                              phase !== 'PLANNING' ||
                              activeDraft.length >= REGISTERS_PER_TURN
                            }
                            onClick={() => appendCommand(cmd)}
                            className="rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-1.5 py-1.5 text-[10px] font-bold text-slate-200 cursor-pointer"
                          >
                            {COMMAND_LABELS[cmd]}
                          </button>
                        ),
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {activeSeatLocked ? (
                        <button
                          type="button"
                          onClick={unlockActiveSeat}
                          disabled={phase !== 'PLANNING'}
                          className="flex-1 rounded-md border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 py-1.5 text-xs font-bold text-amber-200 cursor-pointer"
                        >
                          Unlock
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={clearDraft}
                            disabled={activeDraft.length === 0 || phase !== 'PLANNING'}
                            className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 disabled:opacity-40 cursor-pointer"
                          >
                            Clear
                          </button>
                          <button
                            type="button"
                            onClick={lockInActiveSeat}
                            disabled={
                              activeDraft.length !== REGISTERS_PER_TURN ||
                              phase !== 'PLANNING'
                            }
                            className="flex-1 rounded-md border border-emerald-500/40 bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 py-1.5 text-xs font-bold text-emerald-200 cursor-pointer"
                          >
                            Lock In
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </aside>
      </main>
    </div>
  );
}

export default StageView;
