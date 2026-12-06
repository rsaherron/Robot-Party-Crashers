import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { getSoundPack } from '../audio';
import { ArenaGrid } from '../components/ArenaGrid';
import { BotCustomizer } from '../components/BotCustomizer';
import { CommandQueue } from '../components/CommandQueue';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { LobbyConfigPanel } from '../components/LobbyConfigPanel';
import { PrivacyHandoff } from '../components/PrivacyHandoff';
import { RoundOverlay } from '../components/RoundOverlay';
import { SEAT_IDS, type SeatId } from '../engine/simulate';
import { MAX_SEATS, type Direction, type MatchPhase } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { getThemePack } from '../themes';

const FACING_ARROWS: Record<Direction, string> = {
  N: '↑',
  E: '→',
  S: '↓',
  W: '←',
};

function getSeatNumber(seatId: string): number {
  const index = SEAT_IDS.indexOf(seatId as SeatId);
  return index !== -1 ? index + 1 : 1;
}

function getSeatBadge(seatId: string): string {
  const index = SEAT_IDS.indexOf(seatId as SeatId);
  return index !== -1 ? `P${index + 1}` : seatId.toUpperCase();
}

function getMatchPhaseLabel(
  matchPhase: MatchPhase,
  round: number,
  totalRounds: number,
): string {
  switch (matchPhase) {
    case 'LOBBY':
      return 'LOBBY';
    case 'PLAYING':
      return `ROUND ${round}/${totalRounds}`;
    case 'ROUND_OVER':
      return 'ROUND OVER';
    case 'MATCH_OVER':
      return 'MATCH OVER';
  }
}

function getMatchPhaseBadgeClass(matchPhase: MatchPhase): string {
  switch (matchPhase) {
    case 'LOBBY':
      return 'border-violet-500/40 bg-violet-500/15 text-violet-200';
    case 'PLAYING':
      return 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200';
    case 'ROUND_OVER':
      return 'border-amber-500/45 bg-amber-500/15 text-amber-200';
    case 'MATCH_OVER':
      return 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200';
  }
}

function computeRemainingSeconds(endsAt: number | null): number | null {
  if (endsAt === null) {
    return null;
  }
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

export function StageView() {
  const roomCode = useGameStore((s) => s.roomCode);
  const transport = useGameStore((s) => s.transport);
  const connectionStatus = useGameStore((s) => s.connectionStatus);
  const peerCount = useGameStore((s) => s.peerCount);
  const errorMessage = useGameStore((s) => s.errorMessage);
  const themeId = useGameStore((s) => s.themeId);
  const soundMuted = useGameStore((s) => s.soundMuted);
  const gameState = useGameStore((s) => s.gameState);
  const displayedState = useGameStore((s) => s.displayedState);
  const seats = useGameStore((s) => s.seats);
  const phase = useGameStore((s) => s.phase);
  const stateHash = useGameStore((s) => s.stateHash);
  const turnTimerEndsAt = useGameStore((s) => s.turnTimerEndsAt);
  const activeResolution = useGameStore((s) => s.activeResolution);
  const animatingStepIndex = useGameStore((s) => s.animatingStepIndex);
  const recentCallouts = useGameStore((s) => s.recentCallouts);
  const localOwnedSeatIds = useGameStore((s) => s.localOwnedSeatIds);
  const activeLocalSeatId = useGameStore((s) => s.activeLocalSeatId);
  const draftCommandsBySeat = useGameStore((s) => s.draftCommandsBySeat);
  const handoffTargetSeatId = useGameStore((s) => s.handoffTargetSeatId);

  const toggleSoundMuted = useGameStore((s) => s.toggleSoundMuted);
  const updateMatchConfig = useGameStore((s) => s.updateMatchConfig);
  const startMatch = useGameStore((s) => s.startMatch);
  const startNextRound = useGameStore((s) => s.startNextRound);
  const returnToLobby = useGameStore((s) => s.returnToLobby);
  const resetMatch = useGameStore((s) => s.resetMatch);
  const leaveRoom = useGameStore((s) => s.leaveRoom);
  const removeDisconnectedSeat = useGameStore((s) => s.removeDisconnectedSeat);
  const dismissError = useGameStore((s) => s.dismissError);
  const claimAdditionalLocalSeat = useGameStore(
    (s) => s.claimAdditionalLocalSeat,
  );
  const releaseLocalSeat = useGameStore((s) => s.releaseLocalSeat);
  const selectLocalSeat = useGameStore((s) => s.selectLocalSeat);
  const updateBotProfile = useGameStore((s) => s.updateBotProfile);
  const appendCommand = useGameStore((s) => s.appendCommand);
  const removeCommandAt = useGameStore((s) => s.removeCommandAt);
  const clearDraft = useGameStore((s) => s.clearDraft);
  const lockInActiveSeat = useGameStore((s) => s.lockInActiveSeat);
  const unlockActiveSeat = useGameStore((s) => s.unlockActiveSeat);
  const confirmPrivacyHandoff = useGameStore((s) => s.confirmPrivacyHandoff);

  const theme = getThemePack(themeId);

  const [copiedTarget, setCopiedTarget] = useState<
    'controller' | 'full' | null
  >(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isHurryUpActive =
    turnTimerEndsAt !== null &&
    phase === 'PLANNING' &&
    gameState.matchPhase === 'PLAYING';

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() =>
    isHurryUpActive ? computeRemainingSeconds(turnTimerEndsAt) : null,
  );

  useEffect(() => {
    if (!isHurryUpActive) {
      setRemainingSeconds(null);
      return;
    }

    const updateTimer = () => {
      setRemainingSeconds(computeRemainingSeconds(turnTimerEndsAt));
    };

    updateTimer();
    const intervalId = window.setInterval(updateTimer, 250);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [isHurryUpActive, turnTimerEndsAt]);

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

  const handleToggleSound = () => {
    getSoundPack().unlock();
    toggleSoundMuted();
  };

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

  const orderedSeatIds =
    gameState.matchPhase === 'LOBBY'
      ? gameState.seatOrder
      : [...gameState.seatOrder].sort((a, b) => {
          const robotA = displayedState.robots[a] ?? gameState.robots[a];
          const robotB = displayedState.robots[b] ?? gameState.robots[b];
          const scoreDiff = (robotB?.score ?? 0) - (robotA?.score ?? 0);
          if (scoreDiff !== 0) return scoreDiff;
          const koDiff = (robotB?.totalKos ?? 0) - (robotA?.totalKos ?? 0);
          if (koDiff !== 0) return koDiff;
          return (
            gameState.seatOrder.indexOf(a) - gameState.seatOrder.indexOf(b)
          );
        });

  const aliveSeatIds = gameState.seatOrder.filter((id) =>
    Boolean((displayedState.robots[id] ?? gameState.robots[id])?.alive),
  );
  const readyAliveCount = aliveSeatIds.filter((id) =>
    Boolean(seats[id]?.lockedIn),
  ).length;

  const isTimerUrgent = remainingSeconds !== null && remainingSeconds <= 8;
  const isTimerCritical = remainingSeconds !== null && remainingSeconds <= 3;

  const activeDraft = activeLocalSeatId
    ? (draftCommandsBySeat[activeLocalSeatId] ?? [])
    : [];
  const activeSeatLocked = activeLocalSeatId
    ? Boolean(seats[activeLocalSeatId]?.lockedIn)
    : false;
  const activeRobot = activeLocalSeatId
    ? (displayedState.robots[activeLocalSeatId] ??
      gameState.robots[activeLocalSeatId])
    : null;
  const handoffRobot = handoffTargetSeatId
    ? (displayedState.robots[handoffTargetSeatId] ??
      gameState.robots[handoffTargetSeatId])
    : null;

  const matchPhaseLabel = getMatchPhaseLabel(
    gameState.matchPhase,
    gameState.round,
    gameState.config.totalRounds,
  );
  const matchPhaseBadgeClass = getMatchPhaseBadgeClass(gameState.matchPhase);
  const isRoundOrMatchOver =
    gameState.matchPhase === 'ROUND_OVER' ||
    gameState.matchPhase === 'MATCH_OVER';

  return (
    <div className={`min-h-screen flex flex-col ${theme.classes.appBg}`}>
      {/* Top Bar */}
      <header className="border-b border-slate-800/90 bg-slate-900/75 backdrop-blur px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">
              Robot Party Crashers
            </h1>
            <span
              data-testid="match-phase-badge"
              className={`rounded-md border px-2.5 py-0.5 text-[11px] font-mono font-bold uppercase tracking-wider ${matchPhaseBadgeClass}`}
            >
              {matchPhaseLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ConnectionBadge
              mode="stage"
              roomCode={roomCode}
              transport={transport}
              status={connectionStatus}
              peerCount={peerCount}
              matchPhase={gameState.matchPhase}
              round={gameState.round}
              totalRounds={gameState.config.totalRounds}
              turn={displayedState.turn}
              stateHash={stateHash}
            />

            <button
              type="button"
              data-testid="sound-toggle"
              aria-pressed={soundMuted}
              onClick={handleToggleSound}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer touch-manipulation ${
                soundMuted
                  ? 'border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-slate-300'
                  : 'border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200'
              }`}
            >
              {soundMuted ? 'SFX: MUTED' : 'SFX: ON'}
            </button>

            <button
              type="button"
              data-testid="stage-match-action-btn"
              onClick={
                gameState.matchPhase !== 'LOBBY' ? returnToLobby : resetMatch
              }
              className="rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1.5 text-xs font-bold text-amber-200 transition cursor-pointer touch-manipulation"
            >
              {gameState.matchPhase !== 'LOBBY'
                ? 'Back to Lobby'
                : 'Reset Match'}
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
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left / Center Primary Arena Area */}
        <section
          className={`lg:col-span-8 flex flex-col items-center justify-center gap-4 rounded-2xl border p-4 sm:p-6 shadow-xl ${theme.classes.panelBg} ${theme.classes.panelBorder}`}
        >
          {/* Hurry-Up Countdown Banner */}
          {isHurryUpActive && remainingSeconds !== null && (
            <div
              data-testid="hurry-up-banner"
              className={`w-full max-w-[540px] flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 shadow-md transition ${
                isTimerCritical
                  ? 'border-rose-500/80 bg-rose-500/20 text-rose-100 animate-pulse'
                  : isTimerUrgent
                    ? 'border-amber-500/80 bg-amber-500/20 text-amber-100 animate-pulse'
                    : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-100'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-base leading-none" aria-hidden="true">
                  ⏱
                </span>
                <span className="text-xs font-black uppercase tracking-wider">
                  {isTimerCritical
                    ? 'Hurry Up! Locking Remaining Bots'
                    : 'Hurry-Up Turn Timer'}
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono">
                <span className="text-xs opacity-80">
                  {readyAliveCount}/{aliveSeatIds.length} Ready
                </span>
                <span
                  data-testid="stage-turn-timer"
                  className="text-lg font-black tabular-nums"
                >
                  {remainingSeconds}s
                </span>
              </div>
            </div>
          )}

          <ArenaGrid
            state={displayedState}
            themeId={themeId}
            activeStepFrame={activeStepFrame}
            animatingStepIndex={animatingStepIndex}
            highlightRobotIds={localOwnedSeatIds}
            callouts={recentCallouts}
          />

          <div className="w-full max-w-[540px] flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="uppercase tracking-wider font-bold text-slate-400">
                {gameState.matchPhase === 'LOBBY' ? 'Arena' : 'Turn'}
              </span>
              <span className={`font-mono font-bold text-sm ${theme.classes.accentText}`}>
                {gameState.matchPhase === 'LOBBY'
                  ? displayedState.board.name
                  : displayedState.turn}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-400 uppercase font-semibold">
                {gameState.matchPhase === 'LOBBY'
                  ? `${gameState.config.totalRounds}R · ${gameState.config.registersPerTurn} Reg`
                  : phase === 'RESOLVING'
                    ? 'Resolving Steps'
                    : gameState.matchPhase === 'PLAYING'
                      ? 'Waiting for Lock-In'
                      : matchPhaseLabel}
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

          {isRoundOrMatchOver && (
            <RoundOverlay
              gameState={gameState}
              themeId={themeId}
              isHost={true}
              onStartNextRound={startNextRound}
              onPlayAgain={startMatch}
              onReturnToLobby={returnToLobby}
            />
          )}
        </section>

        {/* Right Sidebar: Lobby Config, Join Panel, Roster, Optional Solo Test */}
        <aside className="lg:col-span-4 flex flex-col gap-5">
          {/* 1. Match Setup (LOBBY only) */}
          {gameState.matchPhase === 'LOBBY' && (
            <LobbyConfigPanel
              config={gameState.config}
              playerCount={gameState.seatOrder.length}
              onUpdateConfig={updateMatchConfig}
              onStartMatch={startMatch}
            />
          )}

          {/* 2. Join Panel */}
          <section
            className={`rounded-2xl border p-5 shadow-lg ${theme.classes.panelBg} ${theme.classes.panelBorder}`}
          >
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
                      {copiedTarget === 'controller'
                        ? 'Copied!'
                        : 'Copy Phone Link'}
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
                      {copiedTarget === 'full'
                        ? 'Copied!'
                        : 'Copy Full View Link'}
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

          {/* 3. Player Roster & Live Scoreboard */}
          <section
            data-testid="stage-roster"
            className={`rounded-2xl border p-5 shadow-lg ${theme.classes.panelBg} ${theme.classes.panelBorder}`}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400">
                {gameState.matchPhase === 'LOBBY'
                  ? 'Player Roster'
                  : 'Live Scoreboard'}
              </h2>
              <span className="font-mono text-xs text-slate-400">
                {gameState.seatOrder.length} / {MAX_SEATS} Joined
              </span>
            </div>

            {orderedSeatIds.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/50 p-4 text-center text-xs text-slate-400 leading-relaxed">
                No players have joined yet. Scan the QR code on a phone or open
                the Full View link to claim a robot seat.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {orderedSeatIds.map((seatId) => {
                  const robot =
                    displayedState.robots[seatId] ?? gameState.robots[seatId];
                  const seat = seats[seatId];
                  if (!robot) return null;

                  const isOnline = seat ? seat.connected : false;
                  const isLockedIn = seat ? seat.lockedIn : false;
                  const iconDef =
                    theme.botIcons[robot.iconId] ?? theme.botIcons.visor;

                  return (
                    <li
                      key={seatId}
                      data-testid={`roster-seat-${seatId}`}
                      className={`flex items-start justify-between gap-2.5 rounded-xl border px-3 py-2.5 ${
                        robot.alive
                          ? 'border-slate-800 bg-slate-950/75'
                          : 'border-rose-900/50 bg-slate-950/50 opacity-80'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {/* Theme SVG Icon + Color */}
                        <div
                          style={{ backgroundColor: robot.color }}
                          className={`h-9 w-9 mt-0.5 shrink-0 rounded-lg flex items-center justify-center ring-1 ring-white/30 shadow ${
                            !robot.alive ? 'opacity-50 grayscale' : ''
                          }`}
                        >
                          <svg
                            viewBox={iconDef.viewBox}
                            aria-hidden="true"
                            className="w-5 h-5 text-slate-950"
                            fill="currentColor"
                          >
                            {iconDef.paths.map((d, idx) => (
                              <path key={`${seatId}-icon-${idx}`} d={d} />
                            ))}
                          </svg>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          {/* Row 1: Seat Badge, Name, Online/Sleeping Dot */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-black text-white">
                              {getSeatBadge(seatId)}
                            </span>
                            <span className="font-bold text-sm text-white truncate">
                              {robot.name}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-mono ${
                                isOnline ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isOnline ? 'bg-emerald-400' : 'bg-amber-400'
                                }`}
                              />
                              {isOnline ? 'Online' : 'Sleeping'}
                            </span>
                          </div>

                          {/* Row 2: HP Pips / KO + Score + KOs */}
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                            {robot.alive ? (
                              <div
                                className="inline-flex items-center gap-1"
                                aria-label={`HP ${robot.hp} of ${robot.maxHp}`}
                              >
                                <span className="inline-flex items-center gap-0.5">
                                  {Array.from(
                                    { length: robot.maxHp },
                                    (_, idx) => (
                                      <span
                                        key={`hp-${idx}`}
                                        className={`h-2 w-2 rounded-full ${
                                          idx < robot.hp
                                            ? 'bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.8)]'
                                            : 'bg-slate-700'
                                        }`}
                                      />
                                    ),
                                  )}
                                </span>
                                <span className="text-slate-300">
                                  {robot.hp}/{robot.maxHp}
                                </span>
                              </div>
                            ) : (
                              <span className="rounded border border-rose-500/50 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-rose-300">
                                KO
                              </span>
                            )}

                            <span className="text-slate-600">·</span>
                            <span className="font-bold text-cyan-300">
                              {robot.score} pts
                            </span>
                            <span className="text-slate-400">
                              {robot.totalKos} KOs
                            </span>
                          </div>

                          {/* Row 3: Grid Coordinates + Facing */}
                          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                            <span>
                              ({robot.pos.x}, {robot.pos.y})
                            </span>
                            <span className="text-cyan-300 font-bold">
                              {FACING_ARROWS[robot.facing]} {robot.facing}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        {gameState.matchPhase === 'PLAYING' &&
                          robot.alive &&
                          (isLockedIn ? (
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
                          ))}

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

          {/* 4. Subtle Optional Host Solo-Test Toggle */}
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
                disabled={
                  phase !== 'PLANNING' || gameState.seatOrder.length >= MAX_SEATS
                }
                className="rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-1.5 text-xs font-semibold text-slate-300 transition cursor-pointer"
              >
                + Add Local Host Seat
              </button>
            </div>

            {localOwnedSeatIds.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-3">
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

                {gameState.matchPhase === 'LOBBY' &&
                  activeLocalSeatId &&
                  activeRobot && (
                    <BotCustomizer
                      robot={activeRobot}
                      themeId={themeId}
                      disabled={phase !== 'PLANNING'}
                      onChange={(patch) =>
                        updateBotProfile(activeLocalSeatId, patch)
                      }
                    />
                  )}

                {gameState.matchPhase === 'PLAYING' &&
                  handoffTargetSeatId &&
                  handoffRobot && (
                    <PrivacyHandoff
                      robot={handoffRobot}
                      seatNumber={getSeatNumber(handoffTargetSeatId)}
                      onConfirm={confirmPrivacyHandoff}
                    />
                  )}

                {gameState.matchPhase === 'PLAYING' &&
                  !handoffTargetSeatId &&
                  activeLocalSeatId &&
                  activeRobot &&
                  (activeRobot.alive ? (
                    <CommandQueue
                      commands={activeDraft}
                      registerCount={gameState.config.registersPerTurn}
                      lockedIn={activeSeatLocked}
                      phase={phase}
                      turnTimerEndsAt={turnTimerEndsAt}
                      robotName={`${getSeatBadge(activeLocalSeatId)} ${activeRobot.name}`}
                      robotColor={activeRobot.color}
                      onAppend={appendCommand}
                      onRemoveAt={removeCommandAt}
                      onClear={clearDraft}
                      onLockIn={lockInActiveSeat}
                      onUnlock={unlockActiveSeat}
                    />
                  ) : (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 p-3 text-center text-xs font-bold text-rose-200">
                      {getSeatBadge(activeLocalSeatId)} {activeRobot.name} is KO
                      — waiting for next round.
                    </div>
                  ))}
              </div>
            )}
          </section>
        </aside>
      </main>
    </div>
  );
}

export default StageView;
