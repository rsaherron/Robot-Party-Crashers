import type {
  BotIconId,
  CommandQueue,
  GameState,
  TurnPayload,
} from '../engine/types';

export type TransportMode = 'mqtt' | 'nostr';

export type ViewMode = 'stage' | 'controller' | 'full';

export type TurnPhase = 'PLANNING' | 'RESOLVING';

export interface SeatMeta {
  robotId: string;
  ownerClientId: string;
  ownerPeerId: string | null;
  connected: boolean;
  lockedIn: boolean;
  playerLabel: string;
}

export interface RoomSnapshot {
  roomCode: string;
  gameState: GameState;
  phase: TurnPhase;
  seats: Record<string, SeatMeta>;
  stateHash: string;
  turnTimerEndsAt: number | null;
}

export type ClientMessage =
  | {
      type: 'HELLO';
      clientId: string;
      mode: 'controller' | 'full';
      requestedSeatIds: string[];
      lastKnownTurn: number;
    }
  | {
      type: 'CLAIM_SEAT';
      clientId: string;
      seatId?: string;
    }
  | {
      type: 'RELEASE_SEAT';
      clientId: string;
      seatId: string;
    }
  | {
      type: 'UPDATE_PROFILE';
      clientId: string;
      robotId: string;
      name?: string;
      color?: string;
      iconId?: BotIconId;
    }
  | {
      type: 'SUBMIT_COMMANDS';
      clientId: string;
      robotId: string;
      round: number;
      turn: number;
      commands: CommandQueue;
    }
  | {
      type: 'UNLOCK_COMMANDS';
      clientId: string;
      robotId: string;
      round: number;
      turn: number;
    }
  | {
      type: 'REQUEST_SNAPSHOT';
      clientId: string;
    }
  | {
      type: 'PING';
      clientId: string;
      ts: number;
    };

export type HostMessage =
  | {
      type: 'STATE_SNAPSHOT';
      snapshot: RoomSnapshot;
    }
  | {
      type: 'SEAT_ASSIGNED';
      clientId: string;
      assignedSeatId: string;
      snapshot: RoomSnapshot;
    }
  | {
      type: 'SEAT_ERROR';
      clientId: string;
      reason: string;
    }
  | {
      type: 'TURN_BUNDLE';
      payload: TurnPayload;
    }
  | {
      type: 'PONG';
      ts: number;
      turn: number;
    };
