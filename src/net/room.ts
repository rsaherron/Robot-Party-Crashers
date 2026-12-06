import { joinRoom as joinMqttRoom } from '@trystero-p2p/mqtt';
import {
  joinRoom as joinNostrRoom,
  type JsonValue,
  type MessageAction,
  type Room,
  type Unsubscribe,
} from 'trystero';
import {
  BOT_PRESETS,
  SEAT_IDS,
  addRobotToState,
  createDefaultMatchConfig,
  createInitialState,
  hashGameState,
  removeRobotFromState,
  resolveTurn,
  returnToLobby as returnEngineToLobby,
  startMatch as startEngineMatch,
  startNextRound as startEngineNextRound,
  updateMatchConfig,
  updateRobotProfile,
} from '../engine/simulate';
import {
  MAX_SEATS,
  type Command,
  type CommandQueue,
  type GameState,
  type MatchConfig,
  type RobotProfilePatch,
  type TurnPayload,
} from '../engine/types';
import type {
  ClientMessage,
  HostMessage,
  RoomSnapshot,
  SeatMeta,
  TransportMode,
  TurnPhase,
} from './protocol';

export const TURN_STEP_DURATION_MS = 750;
export const TURN_RESOLVE_BUFFER_MS = 400;

const APP_ID = 'robot-party-crashers-v1';
const HELLO_RETRY_INTERVAL_MS = 2000;
const PING_INTERVAL_MS = 4000;
const WAKE_PONG_TIMEOUT_MS = 1800;

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

function openTrysteroRoom(roomCode: string, transport: TransportMode): Room {
  const roomId = `rpc-room-${roomCode.toUpperCase()}`;
  const config = {
    appId: APP_ID,
    identity: 'none' as const,
    rtcConfig: RTC_CONFIG,
  };
  return transport === 'nostr'
    ? joinNostrRoom(config, roomId)
    : joinMqttRoom(config, roomId);
}

const VALID_COMMANDS = new Set<Command>([
  'FORWARD',
  'TURN_LEFT',
  'TURN_RIGHT',
  'WAIT',
]);

function generateMatchSeed(): number {
  try {
    if (
      typeof crypto !== 'undefined' &&
      typeof crypto.getRandomValues === 'function'
    ) {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] >>> 0;
    }
  } catch {
    // Fall back to timestamp-based integer seed if crypto is unavailable.
  }
  return Math.floor(Date.now() % 0xffffffff) >>> 0;
}

function normalizeCommandQueue(
  commands: readonly Command[],
  registersPerTurn: number,
): CommandQueue {
  const normalized: CommandQueue = [];
  for (let i = 0; i < registersPerTurn; i += 1) {
    const cmd = commands[i];
    normalized.push(cmd && VALID_COMMANDS.has(cmd) ? cmd : 'WAIT');
  }
  return normalized;
}

function createWaitQueue(registersPerTurn: number): CommandQueue {
  return Array.from({ length: registersPerTurn }, () => 'WAIT');
}

function isValidSeatId(seatId: string): boolean {
  return (SEAT_IDS as readonly string[]).includes(seatId);
}

function cloneSeats(seats: Record<string, SeatMeta>): Record<string, SeatMeta> {
  const copy: Record<string, SeatMeta> = {};
  for (const [seatId, meta] of Object.entries(seats)) {
    copy[seatId] = { ...meta };
  }
  return copy;
}

export interface CreateHostRoomOptions {
  roomCode: string;
  transport: TransportMode;
  onSnapshot: (snapshot: RoomSnapshot) => void;
  onTurnBundle: (payload: TurnPayload) => void;
  onPeerCountChange: (count: number) => void;
  onError?: (message: string) => void;
}

export interface HostRoomHandle {
  claimLocalSeat: (clientId: string, seatId?: string) => string | null;
  releaseLocalSeat: (clientId: string, seatId: string) => boolean;
  submitLocalCommands: (
    clientId: string,
    robotId: string,
    round: number,
    turn: number,
    commands: CommandQueue,
  ) => boolean;
  unlockLocalCommands: (
    clientId: string,
    robotId: string,
    round: number,
    turn: number,
  ) => boolean;
  updateLocalProfile: (
    clientId: string,
    robotId: string,
    profile: RobotProfilePatch,
  ) => boolean;
  updateConfig: (partial: Partial<MatchConfig>) => void;
  startMatch: () => void;
  startNextRound: () => void;
  returnToLobby: () => void;
  removeSeat: (seatId: string) => boolean;
  resetMatch: () => void;
  getSnapshot: () => RoomSnapshot;
  destroy: () => Promise<void>;
}

/**
 * Creates the authoritative WebRTC host room for StageView (0 seats owned by default).
 */
export function createHostRoom(options: CreateHostRoomOptions): HostRoomHandle {
  const normalizedRoomCode = options.roomCode.toUpperCase();
  const room = openTrysteroRoom(normalizedRoomCode, options.transport);
  const c2hAction = room.makeAction<JsonValue>('rpc-c2h');
  const h2cAction = room.makeAction<JsonValue>('rpc-h2c');

  let destroyed = false;
  let gameState: GameState = createInitialState(
    [],
    createDefaultMatchConfig(generateMatchSeed()),
  );
  let phase: TurnPhase = 'PLANNING';
  let seats: Record<string, SeatMeta> = {};
  let pendingCommandsByRobotId: Record<string, CommandQueue> = {};
  let stateHash = hashGameState(gameState);
  let turnTimerEndsAt: number | null = null;
  let hurryUpTimer: ReturnType<typeof setTimeout> | null = null;
  let resolveTimer: ReturnType<typeof setTimeout> | null = null;

  const getSnapshot = (): RoomSnapshot => ({
    roomCode: normalizedRoomCode,
    gameState,
    phase,
    seats: cloneSeats(seats),
    stateHash,
    turnTimerEndsAt,
  });

  const sendToPeer = (peerId: string, msg: HostMessage): void => {
    if (destroyed) return;
    void h2cAction.send(msg as unknown as JsonValue, { target: peerId }).catch(() => {
      // Ignore transient send failures if peer is disconnecting.
    });
  };

  const broadcast = (msg: HostMessage): void => {
    if (destroyed) return;
    void h2cAction.send(msg as unknown as JsonValue).catch(() => {
      // Ignore transient broadcast failures across disconnecting peers.
    });
  };

  const broadcastSnapshot = (): RoomSnapshot => {
    const snapshot = getSnapshot();
    if (!destroyed) {
      broadcast({ type: 'STATE_SNAPSHOT', snapshot });
      options.onSnapshot(snapshot);
    }
    return snapshot;
  };

  const clearHurryUpTimer = (): void => {
    if (hurryUpTimer !== null) {
      clearTimeout(hurryUpTimer);
      hurryUpTimer = null;
    }
    turnTimerEndsAt = null;
  };

  const clearResolveTimer = (): void => {
    if (resolveTimer !== null) {
      clearTimeout(resolveTimer);
      resolveTimer = null;
    }
  };

  const clearAllLocksAndTimers = (): void => {
    clearResolveTimer();
    clearHurryUpTimer();
    pendingCommandsByRobotId = {};
    for (const seatId of Object.keys(seats)) {
      seats[seatId] = {
        ...seats[seatId],
        lockedIn: false,
      };
    }
    phase = 'PLANNING';
  };

  const getAliveSeatIds = (): string[] =>
    gameState.seatOrder.filter((id) => Boolean(gameState.robots[id]?.alive));

  const findNextOpenSeat = (): string | null => {
    for (const seatId of SEAT_IDS) {
      if (!seats[seatId]) {
        return seatId;
      }
    }
    return null;
  };

  const assignSeatToClient = (
    seatId: string,
    clientId: string,
    peerId: string | null,
  ): void => {
    if (!gameState.robots[seatId]) {
      gameState = addRobotToState(gameState, seatId);
    }
    seats[seatId] = {
      robotId: seatId,
      ownerClientId: clientId,
      ownerPeerId: peerId,
      connected: true,
      lockedIn: false,
      playerLabel:
        gameState.robots[seatId]?.name ??
        BOT_PRESETS[seatId]?.name ??
        seatId.toUpperCase(),
    };
    stateHash = hashGameState(gameState);
  };

  const executeTurn = (commandsToResolve: Record<string, CommandQueue>): void => {
    if (destroyed || phase !== 'PLANNING' || gameState.matchPhase !== 'PLAYING') {
      return;
    }

    clearHurryUpTimer();
    const resolution = resolveTurn(gameState, commandsToResolve);
    phase = 'RESOLVING';

    const payload: TurnPayload = {
      round: gameState.round,
      turn: gameState.turn,
      commandsByRobotId: commandsToResolve,
      expectedHash: resolution.finalHash,
    };

    broadcast({ type: 'TURN_BUNDLE', payload });
    options.onTurnBundle(payload);
    options.onSnapshot(getSnapshot());

    clearResolveTimer();

    const resolveDurationMs = Math.max(
      TURN_RESOLVE_BUFFER_MS,
      resolution.frames.length * TURN_STEP_DURATION_MS + TURN_RESOLVE_BUFFER_MS,
    );

    resolveTimer = setTimeout(() => {
      resolveTimer = null;
      if (destroyed) return;

      let nextState = resolution.nextState;
      // Preserve any seat that joined/reclaimed while the turn was resolving.
      for (const seatId of Object.keys(seats)) {
        if (!nextState.robots[seatId]) {
          nextState = addRobotToState(nextState, seatId);
        }
        seats[seatId] = {
          ...seats[seatId],
          lockedIn: false,
        };
      }

      gameState = nextState;
      pendingCommandsByRobotId = {};
      phase = 'PLANNING';
      clearHurryUpTimer();
      stateHash = hashGameState(gameState);
      broadcastSnapshot();
    }, resolveDurationMs);
  };

  const maybeResolveTurn = (): void => {
    if (destroyed || phase !== 'PLANNING' || gameState.matchPhase !== 'PLAYING') {
      return;
    }

    const aliveSeatIds = getAliveSeatIds();
    if (aliveSeatIds.length === 0) return;

    const allLockedIn = aliveSeatIds.every((seatId) => seats[seatId]?.lockedIn === true);
    if (!allLockedIn) return;

    const registersPerTurn = gameState.config.registersPerTurn;
    const commandsToResolve: Record<string, CommandQueue> = {};
    for (const seatId of aliveSeatIds) {
      const queued = pendingCommandsByRobotId[seatId];
      if (!queued) return;
      commandsToResolve[seatId] = normalizeCommandQueue(queued, registersPerTurn);
    }

    executeTurn(commandsToResolve);
  };

  const syncHurryUpTimer = (): void => {
    if (
      destroyed ||
      phase !== 'PLANNING' ||
      gameState.matchPhase !== 'PLAYING' ||
      gameState.config.turnTimerSeconds <= 0
    ) {
      clearHurryUpTimer();
      return;
    }

    const aliveSeatIds = getAliveSeatIds();
    const lockedCount = aliveSeatIds.filter((id) => seats[id]?.lockedIn === true).length;
    const unlockedCount = aliveSeatIds.length - lockedCount;

    if (lockedCount >= 1 && unlockedCount >= 1) {
      if (turnTimerEndsAt === null) {
        const timerRound = gameState.round;
        const timerTurn = gameState.turn;
        const durationMs = gameState.config.turnTimerSeconds * 1000;
        turnTimerEndsAt = Date.now() + durationMs;
        hurryUpTimer = setTimeout(() => {
          hurryUpTimer = null;
          if (
            destroyed ||
            phase !== 'PLANNING' ||
            gameState.matchPhase !== 'PLAYING' ||
            gameState.round !== timerRound ||
            gameState.turn !== timerTurn
          ) {
            turnTimerEndsAt = null;
            return;
          }

          turnTimerEndsAt = null;
          const currentAliveIds = getAliveSeatIds();
          if (currentAliveIds.length === 0) return;

          const registersPerTurn = gameState.config.registersPerTurn;
          for (const seatId of currentAliveIds) {
            if (!seats[seatId]?.lockedIn || !pendingCommandsByRobotId[seatId]) {
              pendingCommandsByRobotId[seatId] = createWaitQueue(registersPerTurn);
              if (seats[seatId]) {
                seats[seatId] = {
                  ...seats[seatId],
                  lockedIn: true,
                };
              }
            }
          }

          maybeResolveTurn();
        }, durationMs);
      }
      return;
    }

    clearHurryUpTimer();
  };

  const handleHello = (
    peerId: string,
    msg: Extract<ClientMessage, { type: 'HELLO' }>,
  ): void => {
    const ownedSeatIds: string[] = [];
    for (const [seatId, meta] of Object.entries(seats)) {
      if (meta.ownerClientId === msg.clientId) {
        seats[seatId] = {
          ...meta,
          ownerPeerId: peerId,
          connected: true,
        };
        ownedSeatIds.push(seatId);
      }
    }

    const newlyAssigned: string[] = [];
    for (const requestedId of msg.requestedSeatIds) {
      if (!isValidSeatId(requestedId)) continue;
      if (!seats[requestedId]) {
        assignSeatToClient(requestedId, msg.clientId, peerId);
        ownedSeatIds.push(requestedId);
        newlyAssigned.push(requestedId);
      }
    }

    if (ownedSeatIds.length === 0) {
      const openSeat = findNextOpenSeat();
      if (openSeat) {
        assignSeatToClient(openSeat, msg.clientId, peerId);
        ownedSeatIds.push(openSeat);
        newlyAssigned.push(openSeat);
      }
    }

    const snapshot = broadcastSnapshot();

    for (const assignedSeatId of newlyAssigned) {
      sendToPeer(peerId, {
        type: 'SEAT_ASSIGNED',
        clientId: msg.clientId,
        assignedSeatId,
        snapshot,
      });
    }

    if (ownedSeatIds.length === 0) {
      sendToPeer(peerId, {
        type: 'SEAT_ERROR',
        clientId: msg.clientId,
        reason: `Room is full (${MAX_SEATS}/${MAX_SEATS} seats occupied).`,
      });
    }
  };

  const claimSeatInternal = (
    clientId: string,
    peerId: string | null,
    requestedSeatId?: string,
  ): { seatId: string | null; error?: string } => {
    if (phase !== 'PLANNING') {
      return { seatId: null, error: 'Cannot claim a seat while turn is resolving.' };
    }

    let targetSeatId: string | null = null;
    if (requestedSeatId !== undefined) {
      if (!isValidSeatId(requestedSeatId)) {
        return { seatId: null, error: `Invalid seat ID: ${requestedSeatId}` };
      }
      if (seats[requestedSeatId]) {
        return { seatId: null, error: `Seat ${requestedSeatId} is already occupied.` };
      }
      targetSeatId = requestedSeatId;
    } else {
      targetSeatId = findNextOpenSeat();
      if (!targetSeatId) {
        return {
          seatId: null,
          error: `Room is full (${MAX_SEATS}/${MAX_SEATS} seats occupied).`,
        };
      }
    }

    assignSeatToClient(targetSeatId, clientId, peerId);
    const snapshot = broadcastSnapshot();

    if (peerId) {
      sendToPeer(peerId, {
        type: 'SEAT_ASSIGNED',
        clientId,
        assignedSeatId: targetSeatId,
        snapshot,
      });
    }

    return { seatId: targetSeatId };
  };

  const releaseSeatInternal = (clientId: string, seatId: string): boolean => {
    if (phase !== 'PLANNING') return false;
    const seat = seats[seatId];
    if (!seat || seat.ownerClientId !== clientId) return false;

    delete seats[seatId];
    delete pendingCommandsByRobotId[seatId];
    gameState = removeRobotFromState(gameState, seatId);
    stateHash = hashGameState(gameState);
    syncHurryUpTimer();
    broadcastSnapshot();
    maybeResolveTurn();
    return true;
  };

  const updateProfileInternal = (
    clientId: string,
    robotId: string,
    profile: RobotProfilePatch,
  ): boolean => {
    if (destroyed || phase !== 'PLANNING' || gameState.matchPhase !== 'LOBBY') {
      return false;
    }
    const seat = seats[robotId];
    if (!seat || seat.ownerClientId !== clientId || !gameState.robots[robotId]) {
      return false;
    }

    gameState = updateRobotProfile(gameState, robotId, profile);
    const updatedRobot = gameState.robots[robotId];
    if (updatedRobot) {
      seats[robotId] = {
        ...seat,
        playerLabel: updatedRobot.name,
      };
    }
    stateHash = hashGameState(gameState);
    broadcastSnapshot();
    return true;
  };

  const submitCommandsInternal = (
    clientId: string,
    robotId: string,
    round: number,
    turn: number,
    commands: CommandQueue,
  ): boolean => {
    if (destroyed || phase !== 'PLANNING' || gameState.matchPhase !== 'PLAYING') {
      return false;
    }
    if (round !== gameState.round || turn !== gameState.turn) return false;

    const seat = seats[robotId];
    if (!seat || seat.ownerClientId !== clientId) return false;
    if (gameState.robots[robotId]?.alive !== true) return false;
    if (!Array.isArray(commands)) return false;

    pendingCommandsByRobotId[robotId] = normalizeCommandQueue(
      commands,
      gameState.config.registersPerTurn,
    );
    seats[robotId] = {
      ...seat,
      lockedIn: true,
    };

    syncHurryUpTimer();
    broadcastSnapshot();
    maybeResolveTurn();
    return true;
  };

  const unlockCommandsInternal = (
    clientId: string,
    robotId: string,
    round: number,
    turn: number,
  ): boolean => {
    if (destroyed || phase !== 'PLANNING' || gameState.matchPhase !== 'PLAYING') {
      return false;
    }
    if (round !== gameState.round || turn !== gameState.turn) return false;

    const seat = seats[robotId];
    if (!seat || seat.ownerClientId !== clientId) return false;
    if (gameState.robots[robotId]?.alive !== true) return false;

    delete pendingCommandsByRobotId[robotId];
    seats[robotId] = {
      ...seat,
      lockedIn: false,
    };
    syncHurryUpTimer();
    broadcastSnapshot();
    return true;
  };

  const returnToLobbyInternal = (): void => {
    if (destroyed) return;
    clearAllLocksAndTimers();
    gameState = returnEngineToLobby(gameState);
    stateHash = hashGameState(gameState);
    broadcastSnapshot();
  };

  const unsubscribers: Unsubscribe[] = [];

  unsubscribers.push(
    c2hAction.onMessage((data, ctx) => {
      if (destroyed) return;
      const msg = data as unknown as ClientMessage;
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

      const peerId = ctx.peerId;
      switch (msg.type) {
        case 'HELLO':
          handleHello(peerId, msg);
          break;
        case 'CLAIM_SEAT': {
          const result = claimSeatInternal(msg.clientId, peerId, msg.seatId);
          if (!result.seatId && result.error) {
            sendToPeer(peerId, {
              type: 'SEAT_ERROR',
              clientId: msg.clientId,
              reason: result.error,
            });
          }
          break;
        }
        case 'RELEASE_SEAT':
          if (!releaseSeatInternal(msg.clientId, msg.seatId)) {
            sendToPeer(peerId, {
              type: 'SEAT_ERROR',
              clientId: msg.clientId,
              reason: 'Unable to release seat right now.',
            });
          }
          break;
        case 'UPDATE_PROFILE': {
          const updated = updateProfileInternal(msg.clientId, msg.robotId, {
            name: msg.name,
            color: msg.color,
            iconId: msg.iconId,
          });
          if (!updated) {
            sendToPeer(peerId, { type: 'STATE_SNAPSHOT', snapshot: getSnapshot() });
          }
          break;
        }
        case 'SUBMIT_COMMANDS': {
          const accepted = submitCommandsInternal(
            msg.clientId,
            msg.robotId,
            msg.round,
            msg.turn,
            msg.commands,
          );
          if (!accepted) {
            sendToPeer(peerId, { type: 'STATE_SNAPSHOT', snapshot: getSnapshot() });
          }
          break;
        }
        case 'UNLOCK_COMMANDS': {
          const unlocked = unlockCommandsInternal(
            msg.clientId,
            msg.robotId,
            msg.round,
            msg.turn,
          );
          if (!unlocked) {
            sendToPeer(peerId, { type: 'STATE_SNAPSHOT', snapshot: getSnapshot() });
          }
          break;
        }
        case 'REQUEST_SNAPSHOT':
          sendToPeer(peerId, { type: 'STATE_SNAPSHOT', snapshot: getSnapshot() });
          break;
        case 'PING':
          sendToPeer(peerId, { type: 'PONG', ts: msg.ts, turn: gameState.turn });
          break;
      }
    }),
  );

  unsubscribers.push(
    room.onPeerJoin(() => {
      if (destroyed) return;
      options.onPeerCountChange(Object.keys(room.getPeers()).length);
    }),
  );

  unsubscribers.push(
    room.onPeerLeave(({ peerId }) => {
      if (destroyed) return;
      options.onPeerCountChange(Object.keys(room.getPeers()).length);

      let updated = false;
      for (const [seatId, meta] of Object.entries(seats)) {
        if (meta.ownerPeerId === peerId) {
          seats[seatId] = {
            ...meta,
            connected: false,
            ownerPeerId: null,
          };
          updated = true;
        }
      }

      if (updated) {
        broadcastSnapshot();
      }
    }),
  );

  unsubscribers.push(
    room.onError((err) => {
      if (destroyed) return;
      options.onError?.(err.message);
    }),
  );

  options.onSnapshot(getSnapshot());

  return {
    claimLocalSeat: (clientId, seatId) =>
      claimSeatInternal(clientId, null, seatId).seatId,
    releaseLocalSeat: (clientId, seatId) => releaseSeatInternal(clientId, seatId),
    submitLocalCommands: (clientId, robotId, round, turn, commands) =>
      submitCommandsInternal(clientId, robotId, round, turn, commands),
    unlockLocalCommands: (clientId, robotId, round, turn) =>
      unlockCommandsInternal(clientId, robotId, round, turn),
    updateLocalProfile: (clientId, robotId, profile) =>
      updateProfileInternal(clientId, robotId, profile),
    updateConfig: (partial) => {
      if (
        destroyed ||
        phase !== 'PLANNING' ||
        (gameState.matchPhase !== 'LOBBY' && gameState.matchPhase !== 'MATCH_OVER')
      ) {
        return;
      }
      gameState = updateMatchConfig(gameState, partial);
      stateHash = hashGameState(gameState);
      broadcastSnapshot();
    },
    startMatch: () => {
      if (destroyed || phase !== 'PLANNING') return;
      clearAllLocksAndTimers();
      gameState = startEngineMatch(gameState, generateMatchSeed());
      stateHash = hashGameState(gameState);
      broadcastSnapshot();
    },
    startNextRound: () => {
      if (destroyed || phase !== 'PLANNING' || gameState.matchPhase !== 'ROUND_OVER') {
        return;
      }
      clearAllLocksAndTimers();
      gameState = startEngineNextRound(gameState);
      stateHash = hashGameState(gameState);
      broadcastSnapshot();
    },
    returnToLobby: returnToLobbyInternal,
    removeSeat: (seatId) => {
      if (destroyed || phase !== 'PLANNING' || !seats[seatId]) return false;
      delete seats[seatId];
      delete pendingCommandsByRobotId[seatId];
      gameState = removeRobotFromState(gameState, seatId);
      stateHash = hashGameState(gameState);
      syncHurryUpTimer();
      broadcastSnapshot();
      maybeResolveTurn();
      return true;
    },
    resetMatch: returnToLobbyInternal,
    getSnapshot,
    destroy: async () => {
      if (destroyed) return;
      destroyed = true;
      clearResolveTimer();
      clearHurryUpTimer();
      for (const unsub of unsubscribers) {
        try {
          unsub();
        } catch {
          // Ignore unsubscribe errors during teardown.
        }
      }
      await room.leave().catch(() => {
        // Ignore leave errors during teardown.
      });
    },
  };
}

export type ClientConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

export interface CreateClientRoomOptions {
  roomCode: string;
  transport: TransportMode;
  clientId: string;
  mode: 'controller' | 'full';
  requestedSeatIds: string[];
  onSnapshot: (snapshot: RoomSnapshot) => void;
  onSeatAssigned: (seatId: string, snapshot: RoomSnapshot) => void;
  onTurnBundle: (payload: TurnPayload) => void;
  onSeatError: (reason: string) => void;
  onConnectionChange: (status: ClientConnectionStatus, peerCount: number) => void;
  onError?: (message: string) => void;
}

export interface ClientRoomHandle {
  updateRequestedSeatIds: (seatIds: string[]) => void;
  claimSeat: (seatId?: string) => void;
  releaseSeat: (seatId: string) => void;
  updateProfile: (robotId: string, profile: RobotProfilePatch) => void;
  submitCommands: (
    robotId: string,
    round: number,
    turn: number,
    commands: CommandQueue,
  ) => void;
  unlockCommands: (robotId: string, round: number, turn: number) => void;
  requestSnapshot: () => void;
  forceReconnect: () => Promise<void>;
  destroy: () => Promise<void>;
}

/**
 * Creates a mobile-resilient client room connection that handles seat reclaim and wake recovery.
 */
export function createClientRoom(options: CreateClientRoomOptions): ClientRoomHandle {
  const normalizedRoomCode = options.roomCode.toUpperCase();

  let destroyed = false;
  let requestedSeatIds = [...options.requestedSeatIds];
  let lastKnownTurn = 0;
  let room: Room | null = null;
  let c2hAction: MessageAction<JsonValue> | null = null;
  let unsubscribers: Unsubscribe[] = [];

  let hasReceivedSnapshot = false;
  let lastPongAt = 0;
  let currentStatus: ClientConnectionStatus = 'connecting';
  let isReconnecting = false;

  let helloIntervalId: ReturnType<typeof setInterval> | null = null;
  let pingIntervalId: ReturnType<typeof setInterval> | null = null;
  let wakeCheckTimeoutId: ReturnType<typeof setTimeout> | null = null;

  const getPeerCount = (): number => {
    if (!room) return 0;
    return Object.keys(room.getPeers()).length;
  };

  const emitConnection = (status: ClientConnectionStatus, peerCount: number): void => {
    if (destroyed) return;
    currentStatus = status;
    options.onConnectionChange(status, peerCount);
  };

  const sendToHost = (msg: ClientMessage): void => {
    if (destroyed || !c2hAction) return;
    void c2hAction.send(msg as unknown as JsonValue).catch(() => {
      // Ignore transient WebRTC send errors while reconnecting.
    });
  };

  const sendHello = (): void => {
    sendToHost({
      type: 'HELLO',
      clientId: options.clientId,
      mode: options.mode,
      requestedSeatIds: [...requestedSeatIds],
      lastKnownTurn,
    });
  };

  const sendPing = (): void => {
    sendToHost({
      type: 'PING',
      clientId: options.clientId,
      ts: Date.now(),
    });
  };

  const clearTimers = (): void => {
    if (helloIntervalId !== null) {
      clearInterval(helloIntervalId);
      helloIntervalId = null;
    }
    if (pingIntervalId !== null) {
      clearInterval(pingIntervalId);
      pingIntervalId = null;
    }
    if (wakeCheckTimeoutId !== null) {
      clearTimeout(wakeCheckTimeoutId);
      wakeCheckTimeoutId = null;
    }
  };

  const cleanupRoom = async (): Promise<void> => {
    clearTimers();
    for (const unsub of unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore unsubscribe failures during cleanup.
      }
    }
    unsubscribers = [];
    c2hAction = null;

    if (room) {
      const prevRoom = room;
      room = null;
      await prevRoom.leave().catch(() => {
        // Ignore leave failures during reconnect/teardown.
      });
    }
  };

  const connectRoom = (): void => {
    if (destroyed) return;

    hasReceivedSnapshot = false;
    const nextRoom = openTrysteroRoom(normalizedRoomCode, options.transport);
    room = nextRoom;

    const nextC2hAction = nextRoom.makeAction<JsonValue>('rpc-c2h');
    const nextH2cAction = nextRoom.makeAction<JsonValue>('rpc-h2c');
    c2hAction = nextC2hAction;

    unsubscribers.push(
      nextH2cAction.onMessage((data) => {
        if (destroyed || room !== nextRoom) return;
        const msg = data as unknown as HostMessage;
        if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

        switch (msg.type) {
          case 'STATE_SNAPSHOT':
            hasReceivedSnapshot = true;
            lastPongAt = Date.now();
            lastKnownTurn = msg.snapshot.gameState.turn;
            emitConnection('connected', getPeerCount());
            options.onSnapshot(msg.snapshot);
            break;
          case 'SEAT_ASSIGNED':
            if (msg.clientId === options.clientId) {
              hasReceivedSnapshot = true;
              lastPongAt = Date.now();
              lastKnownTurn = msg.snapshot.gameState.turn;
              emitConnection('connected', getPeerCount());
              options.onSeatAssigned(msg.assignedSeatId, msg.snapshot);
            }
            break;
          case 'SEAT_ERROR':
            if (msg.clientId === options.clientId) {
              options.onSeatError(msg.reason);
            }
            break;
          case 'TURN_BUNDLE':
            lastKnownTurn = msg.payload.turn;
            options.onTurnBundle(msg.payload);
            break;
          case 'PONG':
            lastPongAt = Date.now();
            lastKnownTurn = msg.turn;
            if (wakeCheckTimeoutId !== null) {
              clearTimeout(wakeCheckTimeoutId);
              wakeCheckTimeoutId = null;
            }
            if (currentStatus !== 'connected') {
              emitConnection('connected', getPeerCount());
            }
            break;
        }
      }),
    );

    unsubscribers.push(
      nextRoom.onPeerJoin(() => {
        if (destroyed || room !== nextRoom) return;
        const count = getPeerCount();
        emitConnection(hasReceivedSnapshot ? 'connected' : 'connecting', count);
        sendHello();
      }),
    );

    unsubscribers.push(
      nextRoom.onPeerLeave(() => {
        if (destroyed || room !== nextRoom) return;
        const count = getPeerCount();
        const nextStatus: ClientConnectionStatus =
          count > 0
            ? hasReceivedSnapshot
              ? 'connected'
              : 'connecting'
            : 'reconnecting';
        emitConnection(nextStatus, count);
      }),
    );

    unsubscribers.push(
      nextRoom.onError((err) => {
        if (destroyed || room !== nextRoom) return;
        options.onError?.(err.message);
      }),
    );

    helloIntervalId = setInterval(() => {
      if (destroyed || room !== nextRoom) return;
      if (!hasReceivedSnapshot && getPeerCount() > 0) {
        sendHello();
      }
    }, HELLO_RETRY_INTERVAL_MS);

    pingIntervalId = setInterval(() => {
      if (destroyed || room !== nextRoom) return;
      if (getPeerCount() > 0) {
        sendPing();
      }
    }, PING_INTERVAL_MS);
  };

  const forceReconnect = async (): Promise<void> => {
    if (destroyed || isReconnecting) return;
    isReconnecting = true;
    emitConnection('reconnecting', 0);
    try {
      await cleanupRoom();
      if (!destroyed) {
        connectRoom();
      }
    } finally {
      isReconnecting = false;
    }
  };

  const verifyAliveOrReconnect = (): void => {
    if (destroyed) return;
    if (getPeerCount() === 0) {
      void forceReconnect();
      return;
    }

    const pingSentAt = Date.now();
    sendPing();

    if (wakeCheckTimeoutId !== null) {
      clearTimeout(wakeCheckTimeoutId);
    }
    wakeCheckTimeoutId = setTimeout(() => {
      wakeCheckTimeoutId = null;
      if (destroyed) return;
      if (lastPongAt < pingSentAt || getPeerCount() === 0) {
        void forceReconnect();
      }
    }, WAKE_PONG_TIMEOUT_MS);
  };

  const handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      verifyAliveOrReconnect();
    }
  };

  const handleOnline = (): void => {
    verifyAliveOrReconnect();
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }

  emitConnection('connecting', 0);
  connectRoom();

  return {
    updateRequestedSeatIds: (seatIds) => {
      requestedSeatIds = [...seatIds];
    },
    claimSeat: (seatId) => {
      sendToHost({
        type: 'CLAIM_SEAT',
        clientId: options.clientId,
        seatId,
      });
    },
    releaseSeat: (seatId) => {
      sendToHost({
        type: 'RELEASE_SEAT',
        clientId: options.clientId,
        seatId,
      });
    },
    updateProfile: (robotId, profile) => {
      sendToHost({
        type: 'UPDATE_PROFILE',
        clientId: options.clientId,
        robotId,
        name: profile.name,
        color: profile.color,
        iconId: profile.iconId,
      });
    },
    submitCommands: (robotId, round, turn, commands) => {
      sendToHost({
        type: 'SUBMIT_COMMANDS',
        clientId: options.clientId,
        robotId,
        round,
        turn,
        commands: [...commands] as CommandQueue,
      });
    },
    unlockCommands: (robotId, round, turn) => {
      sendToHost({
        type: 'UNLOCK_COMMANDS',
        clientId: options.clientId,
        robotId,
        round,
        turn,
      });
    },
    requestSnapshot: () => {
      sendToHost({
        type: 'REQUEST_SNAPSHOT',
        clientId: options.clientId,
      });
    },
    forceReconnect,
    destroy: async () => {
      if (destroyed) return;
      destroyed = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
      await cleanupRoom();
    },
  };
}
