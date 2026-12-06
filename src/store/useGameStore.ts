import { create } from 'zustand';
import { createInitialState, hashGameState, resolveTurn } from '../engine/simulate';
import {
  REGISTERS_PER_TURN,
  type Command,
  type CommandQueue,
  type GameState,
  type TurnPayload,
  type TurnResolution,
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
  gameState: GameState;
  displayedState: GameState;
  seats: Record<string, SeatMeta>;
  phase: TurnPhase;
  stateHash: string;
  activeResolution: TurnResolution | null;
  animatingStepIndex: 0 | 1 | 2 | null;
  localOwnedSeatIds: string[];
  activeLocalSeatId: string | null;
  draftCommandsBySeat: Record<string, Command[]>;
  handoffTargetSeatId: string | null;

  startHost: (roomCode: string, transport?: TransportMode) => Promise<void>;
  joinAsClient: (
    roomCode: string,
    mode: 'controller' | 'full',
    transport?: TransportMode,
  ) => Promise<void>;
  claimAdditionalLocalSeat: () => void;
  releaseLocalSeat: (seatId: string) => void;
  selectLocalSeat: (seatId: string) => void;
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
let lastSnapshotTurn = 0;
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
  lastSnapshotTurn = 0;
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

function pickFirstUnlockedSeat(
  ownedSeatIds: string[],
  seats: Record<string, SeatMeta>,
): string | null {
  const unlocked = ownedSeatIds.find((id) => !seats[id]?.lockedIn);
  return unlocked ?? ownedSeatIds[0] ?? null;
}

export const useGameStore = create<GameStoreState>()((set, get) => {
  const applySnapshot = (snapshot: RoomSnapshot, epoch: number): void => {
    if (epoch !== sessionEpoch) return;

    const state = get();
    const localOwnedSeatIds = snapshot.gameState.seatOrder.filter(
      (id) => snapshot.seats[id]?.ownerClientId === state.clientId,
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

    const turnAdvanced = snapshot.gameState.turn > lastSnapshotTurn;
    const matchResetToTurnOne =
      snapshot.gameState.turn < lastSnapshotTurn ||
      (snapshot.phase === 'PLANNING' &&
        state.phase === 'RESOLVING' &&
        snapshot.gameState.turn === 1 &&
        lastSnapshotTurn <= 1 &&
        snapshot.stateHash !== state.stateHash);

    lastSnapshotTurn = snapshot.gameState.turn;

    if (snapshot.phase === 'PLANNING' && (turnAdvanced || matchResetToTurnOne)) {
      clearStepTimers();
    }

    let nextDrafts: Record<string, Command[]> = {};
    if (!turnAdvanced && !matchResetToTurnOne) {
      for (const seatId of localOwnedSeatIds) {
        if (state.draftCommandsBySeat[seatId]) {
          nextDrafts[seatId] = [...state.draftCommandsBySeat[seatId]];
        }
      }
    }

    let nextActiveLocalSeatId = state.activeLocalSeatId;
    let nextHandoffTargetSeatId = state.handoffTargetSeatId;

    if (turnAdvanced || matchResetToTurnOne) {
      if (localOwnedSeatIds.length >= 2) {
        nextHandoffTargetSeatId = localOwnedSeatIds[0];
        nextActiveLocalSeatId = null;
      } else {
        nextHandoffTargetSeatId = null;
        nextActiveLocalSeatId = localOwnedSeatIds[0] ?? null;
      }
    } else {
      if (
        nextHandoffTargetSeatId !== null &&
        !localOwnedSeatIds.includes(nextHandoffTargetSeatId)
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
        nextActiveLocalSeatId === null &&
        nextHandoffTargetSeatId === null &&
        localOwnedSeatIds.length > 0
      ) {
        nextActiveLocalSeatId = pickFirstUnlockedSeat(
          localOwnedSeatIds,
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
      localOwnedSeatIds,
      activeLocalSeatId: nextActiveLocalSeatId,
      handoffTargetSeatId: nextHandoffTargetSeatId,
      draftCommandsBySeat: nextDrafts,
      reclaimedNotice,
      activeResolution: shouldClearAnimation ? null : state.activeResolution,
      animatingStepIndex: shouldClearAnimation ? null : state.animatingStepIndex,
    });
  };

  const handleTurnBundle = (payload: TurnPayload, epoch: number): void => {
    if (epoch !== sessionEpoch) return;

    clearStepTimers();
    const state = get();
    const resolution = resolveTurn(state.gameState, payload.commandsByRobotId);

    if (
      resolution.finalHash !== payload.expectedHash ||
      state.gameState.turn !== payload.turn
    ) {
      const mismatchMsg = `Turn ${payload.turn} state mismatch (local ${resolution.finalHash} vs expected ${payload.expectedHash}). Resyncing...`;
      console.warn(mismatchMsg);
      set({
        errorMessage: mismatchMsg,
        activeResolution: null,
        animatingStepIndex: null,
      });
      activeClientHandle?.requestSnapshot();
      return;
    }

    set({
      phase: 'RESOLVING',
      activeResolution: resolution,
      animatingStepIndex: 0,
      displayedState: resolution.frames[0].stateAfterStep,
      handoffTargetSeatId: null,
    });

    const timer1 = setTimeout(() => {
      if (epoch !== sessionEpoch) return;
      set({
        animatingStepIndex: 1,
        displayedState: resolution.frames[1].stateAfterStep,
      });
    }, TURN_STEP_DURATION_MS);

    const timer2 = setTimeout(() => {
      if (epoch !== sessionEpoch) return;
      set({
        animatingStepIndex: 2,
        displayedState: resolution.frames[2].stateAfterStep,
      });
    }, TURN_STEP_DURATION_MS * 2);

    const finishTimer = setTimeout(() => {
      if (epoch !== sessionEpoch) return;
      set({
        displayedState: resolution.nextState,
        gameState: resolution.nextState,
        stateHash: resolution.finalHash,
        animatingStepIndex: null,
        activeResolution: null,
      });
    }, TURN_STEP_DURATION_MS * 3);

    stepTimers = [timer1, timer2, finishTimer];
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
    gameState: initial.gameState,
    displayedState: initial.gameState,
    seats: {},
    phase: 'PLANNING',
    stateHash: initial.stateHash,
    activeResolution: null,
    animatingStepIndex: null,
    localOwnedSeatIds: [],
    activeLocalSeatId: null,
    draftCommandsBySeat: {},
    handoffTargetSeatId: null,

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
        activeResolution: null,
        animatingStepIndex: null,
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
        activeResolution: null,
        animatingStepIndex: null,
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

      if (
        state.localOwnedSeatIds.length >= 2 &&
        seatId !== state.activeLocalSeatId &&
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

    appendCommand: (cmd) => {
      const state = get();
      const seatId = state.activeLocalSeatId;
      if (!seatId || state.phase !== 'PLANNING') return;
      if (state.seats[seatId]?.lockedIn) return;

      const current = state.draftCommandsBySeat[seatId] ?? [];
      if (current.length >= REGISTERS_PER_TURN) return;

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
      if (!seatId || state.phase !== 'PLANNING') return;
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
      if (!seatId || state.phase !== 'PLANNING') return;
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
      if (!seatId || state.phase !== 'PLANNING') return;
      if (state.seats[seatId]?.lockedIn) return;

      const draft = state.draftCommandsBySeat[seatId] ?? [];
      if (draft.length !== REGISTERS_PER_TURN) return;

      const queue: CommandQueue = [draft[0], draft[1], draft[2]];

      if (activeHostHandle) {
        const accepted = activeHostHandle.submitLocalCommands(
          state.clientId,
          seatId,
          state.gameState.turn,
          queue,
        );
        if (!accepted) return;
      } else if (activeClientHandle) {
        activeClientHandle.submitCommands(seatId, state.gameState.turn, queue);
      } else {
        return;
      }

      const latest = get();
      if (latest.phase !== 'PLANNING') return;

      const nextUnlockedSeatId = latest.localOwnedSeatIds.find(
        (id) => id !== seatId && !latest.seats[id]?.lockedIn,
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
      if (!seatId || state.phase !== 'PLANNING') return;
      if (!state.seats[seatId]?.lockedIn) return;

      if (activeHostHandle) {
        activeHostHandle.unlockLocalCommands(
          state.clientId,
          seatId,
          state.gameState.turn,
        );
      } else if (activeClientHandle) {
        activeClientHandle.unlockCommands(seatId, state.gameState.turn);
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
        activeResolution: null,
        animatingStepIndex: null,
        localOwnedSeatIds: [],
        activeLocalSeatId: null,
        draftCommandsBySeat: {},
        handoffTargetSeatId: null,
      });
    },
  };
});
