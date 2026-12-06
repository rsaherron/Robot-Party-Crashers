import { ArenaGrid } from '../components/ArenaGrid';
import { CommandQueue } from '../components/CommandQueue';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { PrivacyHandoff } from '../components/PrivacyHandoff';
import { SEAT_IDS, previewFacing, type SeatId } from '../engine/simulate';
import { MAX_SEATS, type Command, type Direction } from '../engine/types';
import { useGameStore } from '../store/useGameStore';

const DIRECTION_LABELS: Record<Direction, string> = {
  N: 'N ↑',
  E: 'E →',
  S: 'S ↓',
  W: 'W ←',
};

const DIRECTION_DEGREES: Record<Direction, number> = {
  N: 0,
  E: 90,
  S: 180,
  W: 270,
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

export function FullView() {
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

  const handleLeave = () => {
    clearUrlQueryParams();
    void leaveRoom();
  };

  const activeStepFrame =
    activeResolution && animatingStepIndex !== null
      ? activeResolution.frames[animatingStepIndex]
      : null;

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
    activeRobot && activeStepFrame
      ? activeStepFrame.events[activeRobot.id]
      : undefined;

  const predictedFacing = activeRobot
    ? previewFacing(activeRobot.facing, draftCommands)
    : null;

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800/90 bg-slate-950/95 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">
            Robot Party Crashers
          </h1>
          <span className="hidden sm:inline-flex rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-mono uppercase tracking-wider text-cyan-300">
            Full View
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ConnectionBadge
            mode="full"
            roomCode={roomCode}
            transport={transport}
            status={connectionStatus}
            peerCount={peerCount}
            turn={displayedState.turn}
            stateHash={stateHash}
            onReconnect={() => void forceReconnect()}
          />

          <button
            type="button"
            onClick={handleLeave}
            className="rounded-full border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-slate-200 transition cursor-pointer touch-manipulation"
          >
            Leave
          </button>
        </div>
      </header>

      {/* Banners + Split Screen Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col gap-4">
        {reclaimedNotice && (
          <div
            data-testid="reclaimed-notice"
            role="status"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-emerald-200"
          >
            <span>{reclaimedNotice}</span>
            <button
              type="button"
              onClick={dismissReclaimedNotice}
              aria-label="Dismiss reclaimed notice"
              className="shrink-0 rounded-lg border border-emerald-400/30 bg-slate-900/70 px-2.5 py-1 text-xs font-bold text-emerald-200 hover:bg-slate-800 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-rose-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={dismissError}
              aria-label="Dismiss error"
              className="shrink-0 rounded-lg border border-rose-400/30 bg-slate-900/70 px-2.5 py-1 text-xs font-bold text-rose-200 hover:bg-slate-800 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Arena + Sync Hash + Roster */}
          <section className="lg:col-span-7 flex flex-col items-center gap-4">
            <ArenaGrid
              state={displayedState}
              activeStepFrame={activeStepFrame}
              animatingStepIndex={animatingStepIndex}
              highlightRobotIds={localOwnedSeatIds}
            />

            <div className="w-full max-w-[480px] flex items-center justify-between px-2">
              <span className="text-xs font-medium text-slate-400">
                Deterministic State Hash
              </span>
              <span
                data-testid="sync-hash"
                className="font-mono text-xs font-bold text-slate-200"
              >
                #{stateHash}
              </span>
            </div>

            {/* Compact Player Roster */}
            <div className="w-full max-w-[480px] rounded-2xl border border-slate-800 bg-slate-900/85 p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Arena Roster ({displayedState.seatOrder.length}/{MAX_SEATS})
                </h2>
                <span className="text-[11px] font-mono text-slate-500">
                  {phase}
                </span>
              </div>

              {displayedState.seatOrder.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  No robots in the arena yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {displayedState.seatOrder.map((seatId) => {
                    const robot = displayedState.robots[seatId];
                    if (!robot) return null;
                    const seatMeta = seats[seatId];
                    const isOnline = seatMeta ? seatMeta.connected : true;
                    const isReady = Boolean(seatMeta?.lockedIn);
                    const isLocal = localOwnedSeatIds.includes(seatId);

                    return (
                      <div
                        key={seatId}
                        className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                          isLocal
                            ? 'border-cyan-500/40 bg-slate-800/80'
                            : 'border-slate-800 bg-slate-950/70'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            style={{ backgroundColor: robot.color }}
                            className="shrink-0 h-3 w-3 rounded-sm ring-1 ring-white/30"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100 truncate">
                              <span className="font-mono text-slate-400">
                                {getSeatBadge(seatId)}
                              </span>
                              <span className="truncate">{robot.name}</span>
                              {isLocal && (
                                <span className="rounded bg-cyan-500/20 px-1 py-0.2 text-[9px] font-black uppercase text-cyan-300">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">
                              ({robot.pos.x}, {robot.pos.y}) ·{' '}
                              {DIRECTION_LABELS[robot.facing]}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-1.5">
                          <span
                            title={isOnline ? 'Online' : 'Offline'}
                            className={`h-2 w-2 rounded-full ${
                              isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                            }`}
                          />
                          {isReady ? (
                            <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
                              ✓
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono text-slate-500">
                              ...
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Right Column: Pass-and-Play Seat Bar + Private Controls */}
          <section className="lg:col-span-5 flex flex-col gap-3.5">
            {/* Pass-and-Play Seat Bar */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3 flex flex-wrap items-center gap-2">
              {localOwnedSeatIds.map((seatId) => {
                const robot =
                  displayedState.robots[seatId] ?? gameState.robots[seatId];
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
            </div>

            {/* Privacy Handoff OR Active Robot Controls OR Claim Prompt */}
            {handoffTargetSeatId && handoffRobot ? (
              <PrivacyHandoff
                robot={handoffRobot}
                seatNumber={getSeatNumber(handoffTargetSeatId)}
                onConfirm={confirmPrivacyHandoff}
              />
            ) : activeRobot && activeLocalSeatId ? (
              <div className="flex flex-col gap-3">
                {/* Active Robot Orientation Summary */}
                <div
                  data-testid="orientation-indicator"
                  style={{ borderColor: activeRobot.color }}
                  className="rounded-2xl border-2 bg-slate-900/90 p-3.5 flex items-center justify-between gap-3"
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
                      <span className="font-semibold text-slate-200">
                        Facing: {DIRECTION_LABELS[activeRobot.facing]}
                      </span>
                    </div>

                    {predictedFacing && (
                      <div className="text-xs font-semibold text-cyan-300">
                        After Queue Preview:{' '}
                        {DIRECTION_LABELS[predictedFacing]}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 flex flex-col items-center justify-center rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 min-w-[70px]">
                    <svg
                      viewBox="0 0 24 24"
                      aria-label={`Compass facing ${DIRECTION_LABELS[activeRobot.facing]}`}
                      style={{
                        transform: `rotate(${DIRECTION_DEGREES[activeRobot.facing]}deg)`,
                        color: activeRobot.color,
                      }}
                      className="w-7 h-7 transition-transform duration-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 19V5" />
                      <path d="M5 12l7-7 7 7" />
                    </svg>
                    <span className="text-[11px] font-mono font-bold text-slate-200">
                      {DIRECTION_LABELS[activeRobot.facing]}
                    </span>
                  </div>
                </div>

                {/* Live Step Ticker during Resolution */}
                {phase === 'RESOLVING' && animatingStepIndex !== null && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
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
                  </div>
                )}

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
              <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-6 flex flex-col items-center text-center gap-4">
                <div className="flex flex-col gap-1">
                  <h2 className="text-lg font-black text-white">
                    {localOwnedSeatIds.length === 0
                      ? 'No Robot Seat Claimed'
                      : 'Select a Seat'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {localOwnedSeatIds.length === 0
                      ? 'Claim an available robot seat to program your commands, or reconnect if your seat is still loading.'
                      : 'Choose one of your local seats above to enter commands.'}
                  </p>
                </div>

                {localOwnedSeatIds.length === 0 && (
                  <div className="w-full flex flex-col sm:flex-row gap-2.5">
                    <button
                      type="button"
                      onClick={claimAdditionalLocalSeat}
                      disabled={phase !== 'PLANNING' || totalActiveSeats >= MAX_SEATS}
                      className="flex-1 min-h-[46px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-black text-xs uppercase tracking-wider transition cursor-pointer touch-manipulation"
                    >
                      Claim Robot Seat
                    </button>
                    <button
                      type="button"
                      onClick={() => void forceReconnect()}
                      className="flex-1 min-h-[46px] rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs uppercase tracking-wider transition cursor-pointer touch-manipulation"
                    >
                      Reconnect
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
