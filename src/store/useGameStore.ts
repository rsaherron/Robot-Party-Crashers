import { create } from 'zustand';
import { getSoundPack } from '../audio';
import { createInitialState, hashGameState, resolveTurn } from '../engine/simulate';
import type {
  Command,
  CommandQueue,
  GameState,
  MatchConfig,
  MatchPhase,
  RobotProfilePatch,
  TurnPayload,
  TurnResolution,
} from '../engine/types';
import type {
  RoomSnapshot,
  SeatMeta,
  TransportMode,
  TurnPhase,
} from '../net/protocol';
import {
  TURN_STEP_DURATION_MS,
  createClientRoom,
  createHostRoom,
  type ClientRoomHandle,
  type HostRoomHandle,
} from '../net/room';
import {
  clearSession,
  getOrCreateClientId,
  loadSession,
  saveSession,
} from '../net/storage';
import { DEFAULT_THEME_ID, getThemePack } from '../themes';

export type AppMode = 'home' | 'stage' | 'controller' | 'full';

export type ConnectionStatus =
  | 'idle'
  | 'hosting'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export interface GameStoreState {
  mode: AppMode;
  roomCode: string;
  transport: TransportMode;
  clientId: string;
  connectionStatus: ConnectionStatus;
  peerCount: number;
  errorMessage: string | null;
  reclaimedNotice: string | null;
  themeId: string;
  soundMuted: boolean;
  gameState: GameState;
  displayedState: GameState;
  seats: Record<string, SeatMeta>;
  phase: TurnPhase;
  stateHash: string;
  turnTimerEndsAt: number | null;
  activeResolution: TurnResolution | null;
  animatingStepIndex: number | null;
  recentCallouts: string[];
  localOwnedSeatIds: string[];
  activeLocalSeatId: string | null;
  draftCommandsBySeat: Record<string, Command[]>;
  handoffTargetSeatId: string | null;

  setThemeId: (themeId: string) => void;
  toggleSoundMuted: () => void;
  startHost: (roomCode: string, transport?: TransportMode) => Promise<void>;
  joinAsClient: (
    roomCode: string,
    mode: 'controller' | 'full',
    transport?: TransportMode,
  ) => Promise<void>;
  claimAdditionalLocalSeat: () => void;
  releaseLocalSeat: (seatId: string) => void;
  selectLocalSeat: (seatId: string) => void;
  updateBotProfile: (robotId: string, profile: RobotProfilePatch) => void;
  updateMatchConfig: (partial: Partial<MatchConfig>) => void;
  startMatch: () => void;
  startNextRound: () => void;
  returnToLobby: () => void;
  appendCommand: (cmd: Command) => void;
  removeCommandAt: (index: number) => void;
  clearDraft: () => void;
  lockInActiveSeat: () => void;
  unlockActiveSeat: () => void;
  confirmPrivacyHandoff: () => void;
  dismissReclaimedNotice: () => void;
  dismissError: () => void;
  resetMatch: () => void;
  removeDisconnectedSeat: (seatId: string) => void;
  forceReconnect: () => Promise<void>;
  leaveRoom: () => Promise<void>;
}

let activeHostHandle: HostRoomHandle | null = null;
let activeClientHandle: ClientRoomHandle | null = null;
let stepTimers: ReturnType<typeof setTimeout>[] = [];
let sessionEpoch = 0;
let lastSnapshotRound = 1;
let lastSnapshotTurn = 0;
let lastSnapshotMatchPhase: MatchPhase = 'LOBBY';
let pendingReclaimSeatIds: string[] = [];

function clearStepTimers(): void {
  for (const timer of stepTimers) {
    clearTimeout(timer);
  }
  stepTimers = [];
}

async function teardownActiveRoom(): Promise<void> {
  sessionEpoch += 1;
  clearStepTimers();
  lastSnapshotRound = 1;
  lastSnapshotTurn = 0;
  lastSnapshotMatchPhase = 'LOBBY';
  pendingReclaimSeatIds = [];

  const hostToDestroy = activeHostHandle;
  const clientToDestroy = activeClientHandle;
  activeHostHandle = null;
  activeClientHandle = null;

  await Promise.all([
    hostToDestroy ? hostToDestroy.destroy() : Promise.resolve(),
    clientToDestroy ? clientToDestroy.destroy() : Promise.resolve(),
  ]);
}

function createFreshGameState(): { gameState: GameState; stateHash: string } {
  const gameState = createInitialState([]);
  return {
    gameState,
    stateHash: hashGameState(gameState),
  };
}

function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toUpperCase();
}

function shouldPlaySfx(state: Pick<GameStoreState, 'mode' | 'soundMuted'>): boolean {
  return (state.mode === 'stage' || state.mode === 'full') && !state.soundMuted;
}

function pickFirstUnlockedAliveSeat(
  ownedSeatIds: string[],
  aliveLocalSeatIds: string[],
  seats: Record<string, SeatMeta>,
): string | null {
  const unlockedAlive = aliveLocalSeatIds.find((id) => !seats[id]?.lockedIn);
  return unlockedAlive ?? aliveLocalSeatIds[0] ?? ownedSeatIds[0] ?? null;
}

export const useGameStore = create<GameStoreState>()((set, get) => {
  const applySnapshot = (snapshot: RoomSnapshot, epoch: number): void => {
    if (epoch !== sessionEpoch) return;

    const state = get();
    const localOwnedSeatIds = snapshot.gameState.seatOrder.filter(
      (id) => snapshot.seats[id]?.ownerClientId === state.clientId,
    );
    const aliveLocalSeatIds = localOwnedSeatIds.filter((id) =>
      Boolean(snapshot.gameState.robots[id]?.alive),
    );

    if (activeClientHandle) {
      activeClientHandle.updateRequestedSeatIds(localOwnedSeatIds);
    }

    if (state.mode !== 'home') {
      saveSession({
        roomCode: snapshot.roomCode,
        robotId: localOwnedSeatIds[0] ?? null,
        ownedSeatIds: localOwnedSeatIds,
        mode: state.mode,
        transport: state.transport,
        updatedAt: Date.now(),
      });
    }

    let reclaimedNotice = state.reclaimedNotice;
    if (pendingReclaimSeatIds.length > 0) {
      const reclaimed = pendingReclaimSeatIds.filter((id) =>
        localOwnedSeatIds.includes(id),
      );
      if (reclaimed.length > 0) {
        const labels = reclaimed.map(
          (id) => snapshot.gameState.robots[id]?.name ?? id.toUpperCase(),
        );
        reclaimedNotice = `Reconnected & reclaimed ${labels.join(', ')}!`;
      }
      pendingReclaimSeatIds = [];
    }

    const prevRound = lastSnapshotRound;
    const prevTurn = lastSnapshotTurn;
    const prevMatchPhase = lastSnapshotMatchPhase;

    const nextRound = snapshot.gameState.round;
    const nextTurn = snapshot.gameState.turn;
    const nextMatchPhase = snapshot.gameState.matchPhase;

    lastSnapshotRound = nextRound;
    lastSnapshotTurn = nextTurn;
    lastSnapshotMatchPhase = nextMatchPhase;

    const enteredPlaying =
      nextMatchPhase === 'PLAYING' && prevMatchPhase !== 'PLAYING';
    const roundOrTurnChanged = nextRound !== prevRound || nextTurn !== prevTurn;
    const returnedToLobby =
      nextMatchPhase === 'LOBBY' && prevMatchPhase !== 'LOBBY';
    const matchResetToTurnOne =
      returnedToLobby ||
      (snapshot.phase === 'PLANNING' &&
        state.phase === 'RESOLVING' &&
        nextTurn === 1 &&
        prevTurn <= 1 &&
        snapshot.stateHash !== state.stateHash);

    const turnCycleReset =
      enteredPlaying || roundOrTurnChanged || matchResetToTurnOne;

    if (snapshot.phase === 'PLANNING' && turnCycleReset) {
      clearStepTimers();
    }

    let nextDrafts: Record<string, Command[]> = {};
    if (!turnCycleReset && nextMatchPhase === 'PLAYING') {
      const maxRegs = snapshot.gameState.config.registersPerTurn;
      for (const seatId of aliveLocalSeatIds) {
        if (state.draftCommandsBySeat[seatId]) {
          nextDrafts[seatId] = state.draftCommandsBySeat[seatId].slice(0, maxRegs);
        }
      }
    }

    let nextActiveLocalSeatId = state.activeLocalSeatId;
    let nextHandoffTargetSeatId = state.handoffTargetSeatId;

    if (nextMatchPhase !== 'PLAYING') {
      nextHandoffTargetSeatId = null;
      if (
        nextActiveLocalSeatId === null ||
        !localOwnedSeatIds.includes(nextActiveLocalSeatId)
      ) {
        nextActiveLocalSeatId = localOwnedSeatIds[0] ?? null;
      }
    } else if (turnCycleReset) {
      if (aliveLocalSeatIds.length >= 2) {
        nextHandoffTargetSeatId = aliveLocalSeatIds[0];
        nextActiveLocalSeatId = null;
      } else {
        nextHandoffTargetSeatId = null;
        nextActiveLocalSeatId =
          aliveLocalSeatIds[0] ?? localOwnedSeatIds[0] ?? null;
      }
    } else {
      if (
        nextHandoffTargetSeatId !== null &&
        (!aliveLocalSeatIds.includes(nextHandoffTargetSeatId) ||
          snapshot.seats[nextHandoffTargetSeatId]?.lockedIn)
      ) {
        nextHandoffTargetSeatId = null;
      }
      if (
        nextActiveLocalSeatId !== null &&
        !localOwnedSeatIds.includes(nextActiveLocalSeatId)
      ) {
        nextActiveLocalSeatId = null;
      }
      if (
        nextActiveLocalSeatId !== null &&
        !aliveLocalSeatIds.includes(nextActiveLocalSeatId) &&
        aliveLocalSeatIds.length > 0
      ) {
        nextActiveLocalSeatId = pickFirstUnlockedAliveSeat(
          localOwnedSeatIds,
          aliveLocalSeatIds,
          snapshot.seats,
        );
      }
      if (
        nextActiveLocalSeatId === null &&
        nextHandoffTargetSeatId === null &&
        localOwnedSeatIds.length > 0
      ) {
        nextActiveLocalSeatId = pickFirstUnlockedAliveSeat(
          localOwnedSeatIds,
          aliveLocalSeatIds,
          snapshot.seats,
        );
      }
    }

    const keepAnimatingDisplay =
      snapshot.phase === 'RESOLVING' && state.animatingStepIndex !== null;

    const shouldClearAnimation = snapshot.phase === 'PLANNING';

    set({
      roomCode: snapshot.roomCode,
      gameState: snapshot.gameState,
      displayedState: keepAnimatingDisplay
        ? state.displayedState
        : snapshot.gameState,
      seats: snapshot.seats,
      phase: snapshot.phase,
      stateHash: snapshot.stateHash,
      turnTimerEndsAt:
        snapshot.phase === 'RESOLVING' ? null : snapshot.turnTimerEndsAt,
      localOwnedSeatIds,
      activeLocalSeatId: nextActiveLocalSeatId,
      handoffTargetSeatId: nextHandoffTargetSeatId,
      draftCommandsBySeat: nextDrafts,
      reclaimedNotice,
      activeResolution: shouldClearAnimation ? null : state.activeResolution,
      animatingStepIndex: shouldClearAnimation ? null : state.animatingStepIndex,
      recentCallouts: shouldClearAnimation ? [] : state.recentCallouts,
    });
  };

  const handleTurnBundle = (payload: TurnPayload, epoch: number): void => {
    if (epoch !== sessionEpoch) return;

    clearStepTimers();
    const state = get();

    if (
      payload.round !== state.gameState.round ||
      payload.turn !== state.gameState.turn
    ) {
      const staleMsg = `Turn R${payload.round} T${payload.turn} out of sync with local R${state.gameState.round} T${state.gameState.turn}. Resyncing...`;
      console.warn(staleMsg);
      set({
        errorMessage: staleMsg,
        activeResolution: null,
        animatingStepIndex: null,
        recentCallouts: [],
      });
      activeClientHandle?.requestSnapshot();
      return;
    }

    const resolution = resolveTurn(state.gameState, payload.commandsByRobotId);

    if (resolution.finalHash !== payload.expectedHash) {
      const mismatchMsg = `Turn ${payload.turn} state mismatch (local ${resolution.finalHash} vs expected ${payload.expectedHash}). Resyncing...`;
      console.warn(mismatchMsg);
      set({
        errorMessage: mismatchMsg,
        activeResolution: null,
        animatingStepIndex: null,
        recentCallouts: [],
      });
      activeClientHandle?.requestSnapshot();
      return;
    }

    if (resolution.frames.length === 0) {
      set({
        phase: 'RESOLVING',
        turnTimerEndsAt: null,
        displayedState: resolution.nextState,
        gameState: resolution.nextState,
        stateHash: resolution.finalHash,
        animatingStepIndex: null,
        activeResolution: null,
        recentCallouts: [],
        handoffTargetSeatId: null,
      });
      if (
        (resolution.roundEnded || resolution.matchEnded) &&
        shouldPlaySfx(get())
      ) {
        getSoundPack().play(
          resolution.matchEnded ? 'match-win' : 'round-win',
        );
      }
      return;
    }

    const playStepFrameAudio = (stepCues: readonly string[]): void => {
      if (!shouldPlaySfx(get())) return;
      const filtered = stepCues.filter(
        (cue): cue is Parameters<ReturnType<typeof getSoundPack>['play']>[0] =>
          cue !== 'round-win' && cue !== 'match-win',
      );
      getSoundPack().playBatch(filtered);
    };

    const firstFrame = resolution.frames[0];
    set({
      phase: 'RESOLVING',
      turnTimerEndsAt: null,
      activeResolution: resolution,
      animatingStepIndex: 0,
      displayedState: firstFrame.stateAfterStep,
      recentCallouts: [...firstFrame.callouts],
      handoffTargetSeatId: null,
    });
    playStepFrameAudio(firstFrame.sfxCues);

    const timers: ReturnType<typeof setTimeout>[] = [];

    for (let i = 1; i < resolution.frames.length; i += 1) {
      const frame = resolution.frames[i];
      const timer = setTimeout(() => {
        if (epoch !== sessionEpoch) return;
        set({
          animatingStepIndex: i,
          displayedState: frame.stateAfterStep,
          recentCallouts: [...frame.callouts],
        });
        playStepFrameAudio(frame.sfxCues);
      }, i * TURN_STEP_DURATION_MS);
      timers.push(timer);
    }

    const finishTimer = setTimeout(() => {
      if (epoch !== sessionEpoch) return;
      set({
        displayedState: resolution.nextState,
        gameState: resolution.nextState,
        stateHash: resolution.finalHash,
        animatingStepIndex: null,
        activeResolution: null,
        recentCallouts: [],
      });
      if (
        (resolution.roundEnded || resolution.matchEnded) &&
        shouldPlaySfx(get())
      ) {
        getSoundPack().play(
          resolution.matchEnded ? 'match-win' : 'round-win',
        );
      }
    }, resolution.frames.length * TURN_STEP_DURATION_MS);
    timers.push(finishTimer);

    stepTimers = timers;
  };

  const initial = createFreshGameState();

  return {
    mode: 'home',
    roomCode: '',
    transport: 'mqtt',
    clientId: getOrCreateClientId(),
    connectionStatus: 'idle',
    peerCount: 0,
    errorMessage: null,
    reclaimedNotice: null,
    themeId: DEFAULT_THEME_ID,
    soundMuted: false,
    gameState: initial.gameState,
    displayedState: initial.gameState,
    seats: {},
    phase: 'PLANNING',
    stateHash: initial.stateHash,
    turnTimerEndsAt: null,
    activeResolution: null,
    animatingStepIndex: null,
    recentCallouts: [],
    localOwnedSeatIds: [],
    activeLocalSeatId: null,
    draftCommandsBySeat: {},
    handoffTargetSeatId: null,

    setThemeId: (themeId) => {
      set({ themeId: getThemePack(themeId).id });
    },

    toggleSoundMuted: () => {
      const nextMuted = !get().soundMuted;
      set({ soundMuted: nextMuted });
      if (!nextMuted) {
        getSoundPack().unlock();
      }
    },

    startHost: async (roomCode, transport = 'mqtt') => {
      await teardownActiveRoom();
      const epoch = sessionEpoch;
      const normalizedCode = normalizeRoomCode(roomCode);
      const fresh = createFreshGameState();

      set({
        mode: 'stage',
        roomCode: normalizedCode,
        transport,
        connectionStatus: 'hosting',
        peerCount: 0,
        errorMessage: null,
        reclaimedNotice: null,
        gameState: fresh.gameState,
        displayedState: fresh.gameState,
        seats: {},
        phase: 'PLANNING',
        stateHash: fresh.stateHash,
        turnTimerEndsAt: null,
        activeResolution: null,
        animatingStepIndex: null,
        recentCallouts: [],
        localOwnedSeatIds: [],
        activeLocalSeatId: null,
        draftCommandsBySeat: {},
        handoffTargetSeatId: null,
      });

      saveSession({
        roomCode: normalizedCode,
        robotId: null,
        ownedSeatIds: [],
        mode: 'stage',
        transport,
        updatedAt: Date.now(),
      });

      activeHostHandle = createHostRoom({
        roomCode: normalizedCode,
        transport,
        onSnapshot: (snapshot) => applySnapshot(snapshot, epoch),
        onTurnBundle: (payload) => handleTurnBundle(payload, epoch),
        onPeerCountChange: (count) => {
          if (epoch !== sessionEpoch) return;
          set({ peerCount: count });
        },
        onError: (message) => {
          if (epoch !== sessionEpoch) return;
          set({ errorMessage: message });
        },
      });
    },

    joinAsClient: async (roomCode, mode, transport = 'mqtt') => {
      await teardownActiveRoom();
      const epoch = sessionEpoch;
      const normalizedCode = normalizeRoomCode(roomCode);
      const fresh = createFreshGameState();

      const existingSession = loadSession();
      const matchingSession =
        existingSession &&
        normalizeRoomCode(existingSession.roomCode) === normalizedCode
          ? existingSession
          : null;

      const requestedSeatIds = matchingSession
        ? matchingSession.ownedSeatIds.length > 0
          ? [...matchingSession.ownedSeatIds]
          : matchingSession.robotId
            ? [matchingSession.robotId]
            : []
        : [];

      pendingReclaimSeatIds = [...requestedSeatIds];

      set({
        mode,
        roomCode: normalizedCode,
        transport,
        connectionStatus: 'connecting',
        peerCount: 0,
        errorMessage: null,
        reclaimedNotice: null,
        gameState: fresh.gameState,
        displayedState: fresh.gameState,
        seats: {},
        phase: 'PLANNING',
        stateHash: fresh.stateHash,
        turnTimerEndsAt: null,
        activeResolution: null,
        animatingStepIndex: null,
        recentCallouts: [],
        localOwnedSeatIds: [],
        activeLocalSeatId: null,
        draftCommandsBySeat: {},
        handoffTargetSeatId: null,
      });

      saveSession({
        roomCode: normalizedCode,
        robotId: requestedSeatIds[0] ?? null,
        ownedSeatIds: requestedSeatIds,
        mode,
        transport,
        updatedAt: Date.now(),
      });

      const clientId = get().clientId;
      activeClientHandle = createClientRoom({
        roomCode: normalizedCode,
        transport,
        clientId,
        mode,
        requestedSeatIds,
        onSnapshot: (snapshot) => applySnapshot(snapshot, epoch),
        onSeatAssigned: (_seatId, snapshot) => applySnapshot(snapshot, epoch),
        onTurnBundle: (payload) => handleTurnBundle(payload, epoch),
        onSeatError: (reason) => {
          if (epoch !== sessionEpoch) return;
          set({ errorMessage: reason });
        },
        onConnectionChange: (status, peerCount) => {
          if (epoch !== sessionEpoch) return;
          set({ connectionStatus: status, peerCount });
        },
        onError: (message) => {
          if (epoch !== sessionEpoch) return;
          set({ errorMessage: message });
        },
      });
    },

    claimAdditionalLocalSeat: () => {
      const state = get();
      if (state.phase !== 'PLANNING') {
        set({ errorMessage: 'Cannot add a seat while a turn is resolving.' });
        return;
      }
      if (activeHostHandle) {
        const assigned = activeHostHandle.claimLocalSeat(state.clientId);
        if (!assigned) {
          set({ errorMessage: 'Unable to claim an additional seat.' });
        }
        return;
      }
      if (activeClientHandle) {
        activeClientHandle.claimSeat();
      }
    },

    releaseLocalSeat: (seatId) => {
      const state = get();
      if (
        state.phase !== 'PLANNING' ||
        !state.localOwnedSeatIds.includes(seatId)
      ) {
        return;
      }

      if (activeHostHandle) {
        activeHostHandle.releaseLocalSeat(state.clientId, seatId);
      } else if (activeClientHandle) {
        activeClientHandle.releaseSeat(seatId);
      }

      const nextDrafts = { ...state.draftCommandsBySeat };
      delete nextDrafts[seatId];
      set({
        draftCommandsBySeat: nextDrafts,
        activeLocalSeatId:
          state.activeLocalSeatId === seatId ? null : state.activeLocalSeatId,
        handoffTargetSeatId:
          state.handoffTargetSeatId === seatId ? null : state.handoffTargetSeatId,
      });
    },

    selectLocalSeat: (seatId) => {
      const state = get();
      if (!state.localOwnedSeatIds.includes(seatId)) return;

      const aliveLocalSeatIds = state.localOwnedSeatIds.filter((id) =>
        Boolean(state.gameState.robots[id]?.alive),
      );

      if (
        state.gameState.matchPhase === 'PLAYING' &&
        aliveLocalSeatIds.length >= 2 &&
        seatId !== state.activeLocalSeatId &&
        Boolean(state.gameState.robots[seatId]?.alive) &&
        !state.seats[seatId]?.lockedIn
      ) {
        set({
          handoffTargetSeatId: seatId,
          activeLocalSeatId: null,
        });
      } else {
        set({
          activeLocalSeatId: seatId,
          handoffTargetSeatId: null,
        });
      }
    },

    updateBotProfile: (robotId, profile) => {
      const state = get();
      if (
        state.phase !== 'PLANNING' ||
        state.gameState.matchPhase !== 'LOBBY' ||
        !state.localOwnedSeatIds.includes(robotId)
      ) {
        return;
      }

      if (activeHostHandle) {
        activeHostHandle.updateLocalProfile(state.clientId, robotId, profile);
      } else if (activeClientHandle) {
        activeClientHandle.updateProfile(robotId, profile);
      }
    },

    updateMatchConfig: (partial) => {
      if (!activeHostHandle) return;
      activeHostHandle.updateConfig(partial);
    },

    startMatch: () => {
      if (!activeHostHandle) return;
      getSoundPack().unlock();
      clearStepTimers();
      set({
        activeResolution: null,
        animatingStepIndex: null,
        recentCallouts: [],
        draftCommandsBySeat: {},
        handoffTargetSeatId: null,
      });
      activeHostHandle.startMatch();
    },

    startNextRound: () => {
      if (!activeHostHandle) return;
      clearStepTimers();
      set({
        activeResolution: null,
        animatingStepIndex: null,
        recentCallouts: [],
        draftCommandsBySeat: {},
        handoffTargetSeatId: null,
      });
      activeHostHandle.startNextRound();
    },

    returnToLobby: () => {
      if (!activeHostHandle) return;
      clearStepTimers();
      set({
        activeResolution: null,
        animatingStepIndex: null,
        recentCallouts: [],
        draftCommandsBySeat: {},
        handoffTargetSeatId: null,
      });
      activeHostHandle.returnToLobby();
    },

    appendCommand: (cmd) => {
      const state = get();
      const seatId = state.activeLocalSeatId;
      if (
        !seatId ||
        state.phase !== 'PLANNING' ||
        state.gameState.matchPhase !== 'PLAYING'
      ) {
        return;
      }
      if (!state.gameState.robots[seatId]?.alive) return;
      if (state.seats[seatId]?.lockedIn) return;

      const registersPerTurn = state.gameState.config.registersPerTurn;
      const current = state.draftCommandsBySeat[seatId] ?? [];
      if (current.length >= registersPerTurn) return;

      set({
        draftCommandsBySeat: {
          ...state.draftCommandsBySeat,
          [seatId]: [...current, cmd],
        },
      });
    },

    removeCommandAt: (index) => {
      const state = get();
      const seatId = state.activeLocalSeatId;
      if (
        !seatId ||
        state.phase !== 'PLANNING' ||
        state.gameState.matchPhase !== 'PLAYING'
      ) {
        return;
      }
      if (!state.gameState.robots[seatId]?.alive) return;
      if (state.seats[seatId]?.lockedIn) return;

      const current = state.draftCommandsBySeat[seatId] ?? [];
      if (index < 0 || index >= current.length) return;

      set({
        draftCommandsBySeat: {
          ...state.draftCommandsBySeat,
          [seatId]: current.filter((_, i) => i !== index),
        },
      });
    },

    clearDraft: () => {
      const state = get();
      const seatId = state.activeLocalSeatId;
      if (
        !seatId ||
        state.phase !== 'PLANNING' ||
        state.gameState.matchPhase !== 'PLAYING'
      ) {
        return;
      }
      if (!state.gameState.robots[seatId]?.alive) return;
      if (state.seats[seatId]?.lockedIn) return;

      set({
        draftCommandsBySeat: {
          ...state.draftCommandsBySeat,
          [seatId]: [],
        },
      });
    },

    lockInActiveSeat: () => {
      const state = get();
      const seatId = state.activeLocalSeatId;
      if (
        !seatId ||
        state.phase !== 'PLANNING' ||
        state.gameState.matchPhase !== 'PLAYING'
      ) {
        return;
      }
      if (!state.gameState.robots[seatId]?.alive) return;
      if (state.seats[seatId]?.lockedIn) return;

      const registersPerTurn = state.gameState.config.registersPerTurn;
      const draft = state.draftCommandsBySeat[seatId] ?? [];
      if (draft.length !== registersPerTurn) return;

      const queue: CommandQueue = draft.slice(0, registersPerTurn);

      if (activeHostHandle) {
        const accepted = activeHostHandle.submitLocalCommands(
          state.clientId,
          seatId,
          state.gameState.round,
          state.gameState.turn,
          queue,
        );
        if (!accepted) return;
      } else if (activeClientHandle) {
        activeClientHandle.submitCommands(
          seatId,
          state.gameState.round,
          state.gameState.turn,
          queue,
        );
      } else {
        return;
      }

      if (shouldPlaySfx(state)) {
        getSoundPack().play('lock-in');
      }

      const latest = get();
      if (
        latest.phase !== 'PLANNING' ||
        latest.gameState.matchPhase !== 'PLAYING'
      ) {
        return;
      }

      const nextUnlockedSeatId = latest.localOwnedSeatIds.find(
        (id) =>
          id !== seatId &&
          Boolean(latest.gameState.robots[id]?.alive) &&
          !latest.seats[id]?.lockedIn,
      );
      if (nextUnlockedSeatId) {
        set({
          handoffTargetSeatId: nextUnlockedSeatId,
          activeLocalSeatId: null,
        });
      }
    },

    unlockActiveSeat: () => {
      const state = get();
      const seatId = state.activeLocalSeatId;
      if (
        !seatId ||
        state.phase !== 'PLANNING' ||
        state.gameState.matchPhase !== 'PLAYING'
      ) {
        return;
      }
      if (!state.gameState.robots[seatId]?.alive) return;
      if (!state.seats[seatId]?.lockedIn) return;

      if (activeHostHandle) {
        activeHostHandle.unlockLocalCommands(
          state.clientId,
          seatId,
          state.gameState.round,
          state.gameState.turn,
        );
      } else if (activeClientHandle) {
        activeClientHandle.unlockCommands(
          seatId,
          state.gameState.round,
          state.gameState.turn,
        );
      }
    },

    confirmPrivacyHandoff: () => {
      const state = get();
      if (!state.handoffTargetSeatId) return;
      set({
        activeLocalSeatId: state.handoffTargetSeatId,
        handoffTargetSeatId: null,
      });
    },

    dismissReclaimedNotice: () => set({ reclaimedNotice: null }),

    dismissError: () => set({ errorMessage: null }),

    resetMatch: () => {
      if (!activeHostHandle) return;
      clearStepTimers();
      set({
        activeResolution: null,
        animatingStepIndex: null,
        recentCallouts: [],
        draftCommandsBySeat: {},
        handoffTargetSeatId: null,
      });
      activeHostHandle.resetMatch();
    },

    removeDisconnectedSeat: (seatId) => {
      if (!activeHostHandle) return;
      activeHostHandle.removeSeat(seatId);
    },

    forceReconnect: async () => {
      if (activeClientHandle) {
        await activeClientHandle.forceReconnect();
      }
    },

    leaveRoom: async () => {
      await teardownActiveRoom();
      clearSession();
      const fresh = createFreshGameState();
      set({
        mode: 'home',
        roomCode: '',
        connectionStatus: 'idle',
        peerCount: 0,
        errorMessage: null,
        reclaimedNotice: null,
        gameState: fresh.gameState,
        displayedState: fresh.gameState,
        seats: {},
        phase: 'PLANNING',
        stateHash: fresh.stateHash,
        turnTimerEndsAt: null,
        activeResolution: null,
        animatingStepIndex: null,
        recentCallouts: [],
        localOwnedSeatIds: [],
        activeLocalSeatId: null,
        draftCommandsBySeat: {},
        handoffTargetSeatId: null,
      });
    },
  };
});
