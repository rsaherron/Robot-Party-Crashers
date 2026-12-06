import { CommandQueue } from '../components/CommandQueue';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { PrivacyHandoff } from '../components/PrivacyHandoff';
import { SEAT_IDS, previewFacing, type SeatId } from '../engine/simulate';
import { MAX_SEATS, type Command, type Direction } from '../engine/types';
import { useWakeLock } from '../hooks/useWakeLock';
import { useGameStore } from '../store/useGameStore';

const DIRECTION_INFO: Record<
  Direction,
  { arrow: string; label: string; degrees: number }
> = {
  N: { arrow: '↑', label: 'N ↑', degrees: 0 },
  E: { arrow: '→', label: 'E →', degrees: 90 },
  S: { arrow: '↓', label: 'S ↓', degrees: 180 },
  W: { arrow: '←', label: 'W ←', degrees: 270 },
};

const COMMAND_LABELS: Record<Command, string> = {
  FORWARD: 'FORWARD',
  TURN_LEFT: 'TURN LEFT',
  TURN_RIGHT: 'TURN RIGHT',
  WAIT: 'WAIT',
};

function getSeatNumber(seatId: string): number {
  const index = SEAT_IDS.indexOf(seatId as SeatId);
  return index !== -1 ? index + 1 : 1;
}

function getSeatBadge(seatId: string): string {
  const index = SEAT_IDS.indexOf(seatId as SeatId);
  return index !== -1 ? `P${index + 1}` : seatId.toUpperCase();
}

function clearUrlQueryParams(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.search || url.hash) {
    window.history.replaceState({}, '', url.pathname);
  }
}

export function ControllerView() {
  const roomCode = useGameStore((s) => s.roomCode);
  const transport = useGameStore((s) => s.transport);
  const connectionStatus = useGameStore((s) => s.connectionStatus);
  const peerCount = useGameStore((s) => s.peerCount);
  const errorMessage = useGameStore((s) => s.errorMessage);
  const reclaimedNotice = useGameStore((s) => s.reclaimedNotice);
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
  const handoffTargetSeatId = useGameStore((s) => s.handoffTargetSeatId);

  const claimAdditionalLocalSeat = useGameStore(
    (s) => s.claimAdditionalLocalSeat,
  );
  const releaseLocalSeat = useGameStore((s) => s.releaseLocalSeat);
  const selectLocalSeat = useGameStore((s) => s.selectLocalSeat);
  const appendCommand = useGameStore((s) => s.appendCommand);
  const removeCommandAt = useGameStore((s) => s.removeCommandAt);
  const clearDraft = useGameStore((s) => s.clearDraft);
  const lockInActiveSeat = useGameStore((s) => s.lockInActiveSeat);
  const unlockActiveSeat = useGameStore((s) => s.unlockActiveSeat);
  const confirmPrivacyHandoff = useGameStore((s) => s.confirmPrivacyHandoff);
  const dismissReclaimedNotice = useGameStore(
    (s) => s.dismissReclaimedNotice,
  );
  const dismissError = useGameStore((s) => s.dismissError);
  const forceReconnect = useGameStore((s) => s.forceReconnect);
  const leaveRoom = useGameStore((s) => s.leaveRoom);

  const wakeLock = useWakeLock(true);

  const handleFirstPointerWakeLock = () => {
    if (wakeLock.supported && !wakeLock.active) {
      void wakeLock.request();
    }
  };

  const handleLeave = () => {
    clearUrlQueryParams();
    void leaveRoom();
  };

  const totalActiveSeats = gameState.seatOrder.length;
  const canAddLocalPlayer =
    totalActiveSeats < MAX_SEATS && phase === 'PLANNING';

  const handoffRobot = handoffTargetSeatId
    ? gameState.robots[handoffTargetSeatId]
    : undefined;

  const activeRobot = activeLocalSeatId
    ? displayedState.robots[activeLocalSeatId]
    : undefined;

  const draftCommands = activeLocalSeatId
    ? (draftCommandsBySeat[activeLocalSeatId] ?? [])
    : [];

  const activeSeatLocked = activeLocalSeatId
    ? Boolean(seats[activeLocalSeatId]?.lockedIn)
    : false;

  const activeStepEvent =
    activeRobot && activeResolution && animatingStepIndex !== null
      ? activeResolution.frames[animatingStepIndex]?.events[activeRobot.id]
      : undefined;

  const currentDirInfo = activeRobot
    ? DIRECTION_INFO[activeRobot.facing]
    : null;
  const predictedFacing = activeRobot
    ? previewFacing(activeRobot.facing, draftCommands)
    : null;
  const predictedDirInfo = predictedFacing
    ? DIRECTION_INFO[predictedFacing]
    : null;

  return (
    <div
      onPointerDown={handleFirstPointerWakeLock}
      className="min-h-[100dvh] w-full overflow-x-hidden bg-slate-950 text-slate-100 flex flex-col"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/95 backdrop-blur px-3 py-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <ConnectionBadge
              mode="controller"
              roomCode={roomCode}
              transport={transport}
              status={connectionStatus}
              peerCount={peerCount}
              turn={displayedState.turn}
              stateHash={stateHash}
              onReconnect={() => void forceReconnect()}
            />
          </div>

          <button
            type="button"
            onClick={handleLeave}
            className="shrink-0 rounded-full border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 transition cursor-pointer touch-manipulation"
          >
            Leave
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Mobile Controller · Turn {displayedState.turn}
          </span>

          {wakeLock.supported ? (
            <button
              type="button"
              onClick={() => void wakeLock.request()}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition touch-manipulation ${
                wakeLock.active
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 cursor-pointer'
              }`}
            >
              {wakeLock.active ? 'Wake Lock: ON' : 'Tap for Wake Lock'}
            </button>
          ) : (
            <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-400">
              Wake Lock: N/A
            </span>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-lg mx-auto px-3 py-3 flex flex-col gap-3">
        {/* Reclaimed Notice Banner */}
        {reclaimedNotice && (
          <div
            data-testid="reclaimed-notice"
            role="status"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-200"
          >
            <span>{reclaimedNotice}</span>
            <button
              type="button"
              onClick={dismissReclaimedNotice}
              aria-label="Dismiss reclaimed notice"
              className="shrink-0 rounded-lg border border-emerald-400/30 bg-slate-900/70 px-2 py-1 text-[11px] font-bold text-emerald-200 hover:bg-slate-800 cursor-pointer touch-manipulation"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-rose-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={dismissError}
              aria-label="Dismiss error"
              className="shrink-0 rounded-lg border border-rose-400/30 bg-slate-900/70 px-2 py-1 text-[11px] font-bold text-rose-200 hover:bg-slate-800 cursor-pointer touch-manipulation"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Waiting / Claiming Seat State */}
        {localOwnedSeatIds.length === 0 ? (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 flex flex-col items-center text-center gap-4 my-auto">
            <div className="h-10 w-10 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-black text-white">
                {connectionStatus === 'connected'
                  ? 'Ready to Claim a Robot'
                  : 'Connecting to Room...'}
              </h2>
              <p className="text-xs text-slate-400">
                Room <span className="font-mono text-slate-200">{roomCode}</span>{' '}
                · Claiming your robot seat automatically, or tap below to claim
                manually.
              </p>
            </div>

            <div className="w-full flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={claimAdditionalLocalSeat}
                className="w-full min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-sm uppercase tracking-wider transition cursor-pointer touch-manipulation"
              >
                Claim Robot Seat
              </button>
              <button
                type="button"
                onClick={() => void forceReconnect()}
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs uppercase tracking-wider transition cursor-pointer touch-manipulation"
              >
                Reconnect
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Pass-and-Play Seat Bar */}
            <section
              aria-label="Local player seats"
              className="rounded-2xl border border-slate-800 bg-slate-900/75 p-2.5 flex flex-wrap items-center gap-2"
            >
              {localOwnedSeatIds.map((seatId) => {
                const robot = displayedState.robots[seatId] ?? gameState.robots[seatId];
                const isSelected =
                  activeLocalSeatId === seatId && handoffTargetSeatId === null;
                const isLocked = Boolean(seats[seatId]?.lockedIn);
                const showRelease =
                  localOwnedSeatIds.length > 1 && phase === 'PLANNING';

                return (
                  <div
                    key={seatId}
                    className={`inline-flex items-center rounded-xl border transition ${
                      isSelected
                        ? 'border-white/70 bg-slate-800 shadow-sm'
                        : 'border-slate-700/80 bg-slate-950/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectLocalSeat(seatId)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-100 cursor-pointer touch-manipulation"
                    >
                      <span
                        style={{
                          backgroundColor: robot?.color ?? '#94a3b8',
                        }}
                        className="inline-block h-2.5 w-2.5 rounded-full ring-1 ring-white/40"
                      />
                      <span className="font-mono text-slate-300">
                        {getSeatBadge(seatId)}
                      </span>
                      <span>{robot?.name ?? seatId}</span>
                      {isLocked && (
                        <span className="text-emerald-400 font-black">✓</span>
                      )}
                    </button>

                    {showRelease && (
                      <button
                        type="button"
                        onClick={() => releaseLocalSeat(seatId)}
                        aria-label={`Release ${robot?.name ?? seatId}`}
                        className="mr-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-rose-950/60 hover:border-rose-500/50 px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-rose-200 transition cursor-pointer touch-manipulation"
                      >
                        Release
                      </button>
                    )}
                  </div>
                );
              })}

              {canAddLocalPlayer && (
                <button
                  type="button"
                  data-testid="add-local-player"
                  onClick={claimAdditionalLocalSeat}
                  className="ml-auto rounded-xl border border-dashed border-cyan-500/50 bg-cyan-500/10 hover:bg-cyan-500/20 px-3 py-2 text-xs font-bold text-cyan-200 transition cursor-pointer touch-manipulation"
                >
                  + Add Local Player
                </button>
              )}
            </section>

            {/* Privacy Handoff OR Active Seat Area */}
            {handoffTargetSeatId && handoffRobot ? (
              <PrivacyHandoff
                robot={handoffRobot}
                seatNumber={getSeatNumber(handoffTargetSeatId)}
                onConfirm={confirmPrivacyHandoff}
              />
            ) : activeRobot && activeLocalSeatId ? (
              <div className="flex flex-col gap-3">
                {/* Live Orientation Indicator Card */}
                <section
                  data-testid="orientation-indicator"
                  style={{ borderColor: activeRobot.color }}
                  className="rounded-2xl border-2 bg-slate-900/90 p-3.5 shadow-lg flex items-center justify-between gap-3"
                >
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        style={{ backgroundColor: activeRobot.color }}
                        className="rounded-md px-1.5 py-0.5 text-xs font-black text-slate-950"
                      >
                        {getSeatBadge(activeRobot.id)}
                      </span>
                      <span className="text-base font-black text-white truncate">
                        {activeRobot.name}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                      <span className="font-mono">
                        Pos: ({activeRobot.pos.x}, {activeRobot.pos.y})
                      </span>
                      {currentDirInfo && (
                        <span className="font-semibold text-slate-200">
                          Facing: {currentDirInfo.label}
                        </span>
                      )}
                    </div>

                    {predictedDirInfo && (
                      <div className="text-xs font-semibold text-cyan-300">
                        After Queue Preview: {predictedDirInfo.label}
                      </div>
                    )}
                  </div>

                  {/* Large Rotated Compass Arrow */}
                  {currentDirInfo && (
                    <div className="shrink-0 flex flex-col items-center justify-center rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2 min-w-[76px]">
                      <svg
                        viewBox="0 0 24 24"
                        aria-label={`Compass facing ${currentDirInfo.label}`}
                        style={{
                          transform: `rotate(${currentDirInfo.degrees}deg)`,
                          color: activeRobot.color,
                        }}
                        className="w-8 h-8 transition-transform duration-300"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 19V5" />
                        <path d="M5 12l7-7 7 7" />
                      </svg>
                      <span className="text-xs font-mono font-bold text-slate-200">
                        {currentDirInfo.label}
                      </span>
                    </div>
                  )}
                </section>

                {/* Live Step Ticker during Resolution */}
                {phase === 'RESOLVING' && animatingStepIndex !== null && (
                  <section className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-amber-200">
                      <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                      <span>Step {animatingStepIndex + 1} of 3</span>
                      {activeStepEvent && (
                        <span className="font-mono text-white">
                          · {COMMAND_LABELS[activeStepEvent.command]}
                        </span>
                      )}
                    </div>

                    {activeStepEvent?.blocked && (
                      <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                        BLOCKED
                      </span>
                    )}
                  </section>
                )}

                {/* Command Queue */}
                <CommandQueue
                  commands={draftCommands}
                  lockedIn={activeSeatLocked}
                  phase={phase}
                  robotName={activeRobot.name}
                  robotColor={activeRobot.color}
                  onAppend={appendCommand}
                  onRemoveAt={removeCommandAt}
                  onClear={clearDraft}
                  onLockIn={lockInActiveSeat}
                  onUnlock={unlockActiveSeat}
                />
              </div>
            ) : (
              <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 text-center text-sm text-slate-300">
                Tap a seat above to view and program your robot.
              </section>
            )}
          </>
        )}
      </main>

      {/* Sync Hash Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-950/95 px-3 py-2 text-center">
        <span
          data-testid="sync-hash"
          className="text-xs font-mono text-slate-400"
        >
          Sync Hash: #{stateHash}
        </span>
      </footer>
    </div>
  );
}
