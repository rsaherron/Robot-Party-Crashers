import {
  GRID_SIZE,
  type BlockReason,
  type Command,
  type CommandQueue,
  type Direction,
  type GameState,
  type GridPos,
  type Robot,
  type StepFrame,
  type StepRobotEvent,
  type TurnResolution,
} from './types';

export const SEAT_IDS = ['bot-1', 'bot-2', 'bot-3', 'bot-4'] as const;

export type SeatId = (typeof SEAT_IDS)[number];

export const SPAWN_PRESETS: Record<
  string,
  { name: string; color: string; pos: GridPos; facing: Direction }
> = {
  'bot-1': { name: 'Cobalt', color: '#38bdf8', pos: { x: 0, y: 0 }, facing: 'E' },
  'bot-2': { name: 'Crimson', color: '#f43f5e', pos: { x: 4, y: 0 }, facing: 'S' },
  'bot-3': { name: 'Amber', color: '#f59e0b', pos: { x: 4, y: 4 }, facing: 'W' },
  'bot-4': { name: 'Emerald', color: '#10b981', pos: { x: 0, y: 4 }, facing: 'N' },
};

const CLOCKWISE_DIRECTIONS: readonly Direction[] = ['N', 'E', 'S', 'W'];

const DIRECTION_DELTAS: Record<Direction, GridPos> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};

const FNV1A_OFFSET_BASIS = 0x811c9dc5;
const FNV1A_PRIME = 0x01000193;

const DEFAULT_COMMAND_QUEUE: CommandQueue = ['WAIT', 'WAIT', 'WAIT'];

function posKey(pos: GridPos): string {
  return `${pos.x},${pos.y}`;
}

function clonePos(pos: GridPos): GridPos {
  return { x: pos.x, y: pos.y };
}

function canonicalizeSeatIds(ids: Iterable<string>): string[] {
  const unique = Array.from(new Set(ids));
  return unique.sort((a, b) => {
    const idxA = SEAT_IDS.indexOf(a as SeatId);
    const idxB = SEAT_IDS.indexOf(b as SeatId);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

function isInBounds(pos: GridPos, gridSize: number): boolean {
  return pos.x >= 0 && pos.x < gridSize && pos.y >= 0 && pos.y < gridSize;
}

function findSpawnPosition(
  state: GameState,
  preferred: GridPos,
): GridPos | null {
  const occupied = new Set<string>();
  for (const robot of Object.values(state.robots)) {
    occupied.add(posKey(robot.pos));
  }

  if (isInBounds(preferred, state.gridSize) && !occupied.has(posKey(preferred))) {
    return clonePos(preferred);
  }

  for (let y = 0; y < state.gridSize; y += 1) {
    for (let x = 0; x < state.gridSize; x += 1) {
      const candidate: GridPos = { x, y };
      if (!occupied.has(posKey(candidate))) {
        return candidate;
      }
    }
  }

  return null;
}

/**
 * Creates a fresh deterministic GameState at turn 1 with the requested seats spawned.
 */
export function createInitialState(activeSeatIds: string[] = []): GameState {
  let state: GameState = {
    turn: 1,
    gridSize: GRID_SIZE,
    robots: {},
    seatOrder: [],
  };

  for (const seatId of canonicalizeSeatIds(activeSeatIds)) {
    state = addRobotToState(state, seatId);
  }

  return state;
}

/**
 * Adds a robot for the given seatId if known and not already present,
 * falling back to the first row-major unoccupied tile if the preset is taken.
 */
export function addRobotToState(state: GameState, seatId: string): GameState {
  if (
    Object.prototype.hasOwnProperty.call(state.robots, seatId) ||
    !Object.prototype.hasOwnProperty.call(SPAWN_PRESETS, seatId)
  ) {
    return state;
  }

  const preset = SPAWN_PRESETS[seatId];
  const spawnPos = findSpawnPosition(state, preset.pos);
  if (spawnPos === null) {
    return state;
  }

  const newRobot: Robot = {
    id: seatId,
    name: preset.name,
    color: preset.color,
    pos: spawnPos,
    facing: preset.facing,
  };

  const nextRobots: Record<string, Robot> = {};
  const nextSeatOrder = canonicalizeSeatIds([...Object.keys(state.robots), seatId]);
  for (const id of nextSeatOrder) {
    if (id === seatId) {
      nextRobots[id] = newRobot;
    } else {
      const existing = state.robots[id];
      nextRobots[id] = {
        ...existing,
        pos: clonePos(existing.pos),
      };
    }
  }

  return {
    turn: state.turn,
    gridSize: state.gridSize,
    robots: nextRobots,
    seatOrder: nextSeatOrder,
  };
}

/**
 * Removes a robot by seatId from the GameState, returning an updated immutable state.
 */
export function removeRobotFromState(state: GameState, seatId: string): GameState {
  if (
    !Object.prototype.hasOwnProperty.call(state.robots, seatId) &&
    !state.seatOrder.includes(seatId)
  ) {
    return state;
  }

  const remainingIds = Object.keys(state.robots).filter((id) => id !== seatId);
  const nextSeatOrder = canonicalizeSeatIds(remainingIds);
  const nextRobots: Record<string, Robot> = {};

  for (const id of nextSeatOrder) {
    const existing = state.robots[id];
    nextRobots[id] = {
      ...existing,
      pos: clonePos(existing.pos),
    };
  }

  return {
    turn: state.turn,
    gridSize: state.gridSize,
    robots: nextRobots,
    seatOrder: nextSeatOrder,
  };
}

/**
 * Rotates a cardinal Direction 90 degrees left or right.
 */
export function rotateDirection(
  facing: Direction,
  cmd: 'TURN_LEFT' | 'TURN_RIGHT',
): Direction {
  const index = CLOCKWISE_DIRECTIONS.indexOf(facing);
  const offset = cmd === 'TURN_RIGHT' ? 1 : 3;
  return CLOCKWISE_DIRECTIONS[(index + offset) % 4];
}

/**
 * Computes the resulting facing direction after applying a sequence of commands.
 */
export function previewFacing(
  startFacing: Direction,
  commands: readonly Command[],
): Direction {
  let current = startFacing;
  for (const cmd of commands) {
    if (cmd === 'TURN_LEFT' || cmd === 'TURN_RIGHT') {
      current = rotateDirection(current, cmd);
    }
  }
  return current;
}

/**
 * Computes a deterministic 32-bit FNV-1a hex hash over turn, gridSize, and canonical robot states.
 */
export function hashGameState(state: GameState): string {
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const parts: string[] = [String(state.turn), String(state.gridSize)];

  for (const id of canonicalIds) {
    const robot = state.robots[id];
    parts.push(`${robot.id}:${robot.pos.x},${robot.pos.y},${robot.facing}`);
  }

  const serialized = parts.join('|');
  let hash = FNV1A_OFFSET_BASIS;

  for (let i = 0; i < serialized.length; i += 1) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, FNV1A_PRIME);
  }

  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

interface PendingIntent {
  robot: Robot;
  command: Command;
  from: GridPos;
  target: GridPos;
  fromFacing: Direction;
  toFacing: Direction;
  moving: boolean;
  blockReason?: BlockReason;
}

/**
 * Resolves a single simultaneous step across all active robots using a fixed-point collision solver.
 */
export function resolveStep(
  state: GameState,
  stepCommands: Record<string, Command>,
  stepIndex: 0 | 1 | 2,
): StepFrame {
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const intents: Record<string, PendingIntent> = {};

  for (const id of canonicalIds) {
    const robot = state.robots[id];
    const command: Command = stepCommands[id] ?? 'WAIT';
    const from = clonePos(robot.pos);
    const fromFacing = robot.facing;

    if (command === 'TURN_LEFT' || command === 'TURN_RIGHT') {
      intents[id] = {
        robot,
        command,
        from,
        target: clonePos(from),
        fromFacing,
        toFacing: rotateDirection(fromFacing, command),
        moving: false,
      };
    } else if (command === 'FORWARD') {
      const delta = DIRECTION_DELTAS[fromFacing];
      intents[id] = {
        robot,
        command,
        from,
        target: { x: from.x + delta.x, y: from.y + delta.y },
        fromFacing,
        toFacing: fromFacing,
        moving: true,
      };
    } else {
      intents[id] = {
        robot,
        command,
        from,
        target: clonePos(from),
        fromFacing,
        toFacing: fromFacing,
        moving: false,
      };
    }
  }

  let changed = true;
  while (changed) {
    changed = false;

    // 1) Out of bounds [0, gridSize - 1]
    for (const id of canonicalIds) {
      const intent = intents[id];
      if (intent.moving && !isInBounds(intent.target, state.gridSize)) {
        intent.moving = false;
        intent.blockReason = 'OUT_OF_BOUNDS';
        changed = true;
      }
    }

    // 2) Contested target: 2+ currently moving robots targeting the same tile
    const targetGroups = new Map<string, string[]>();
    for (const id of canonicalIds) {
      const intent = intents[id];
      if (!intent.moving) continue;
      const key = posKey(intent.target);
      const group = targetGroups.get(key);
      if (group) {
        group.push(id);
      } else {
        targetGroups.set(key, [id]);
      }
    }
    for (const group of targetGroups.values()) {
      if (group.length >= 2) {
        for (const id of group) {
          intents[id].moving = false;
          intents[id].blockReason = 'CONTESTED';
        }
        changed = true;
      }
    }

    // 3) Head-on swap: pair of currently moving robots swapping positions
    const headOnIds: string[] = [];
    for (let i = 0; i < canonicalIds.length; i += 1) {
      const idA = canonicalIds[i];
      const intentA = intents[idA];
      if (!intentA.moving) continue;

      for (let j = i + 1; j < canonicalIds.length; j += 1) {
        const idB = canonicalIds[j];
        const intentB = intents[idB];
        if (!intentB.moving) continue;

        const aIntoB =
          intentA.target.x === intentB.from.x && intentA.target.y === intentB.from.y;
        const bIntoA =
          intentB.target.x === intentA.from.x && intentB.target.y === intentA.from.y;

        if (aIntoB && bIntoA) {
          headOnIds.push(idA, idB);
        }
      }
    }
    for (const id of headOnIds) {
      if (intents[id].moving) {
        intents[id].moving = false;
        intents[id].blockReason = 'HEAD_ON';
        changed = true;
      }
    }

    // 4) Occupied: currently moving robot targeting the tile of any non-moving robot
    const nonMovingPositions = new Set<string>();
    for (const id of canonicalIds) {
      const intent = intents[id];
      if (!intent.moving) {
        nonMovingPositions.add(posKey(intent.from));
      }
    }
    for (const id of canonicalIds) {
      const intent = intents[id];
      if (intent.moving && nonMovingPositions.has(posKey(intent.target))) {
        intent.moving = false;
        intent.blockReason = 'OCCUPIED';
        changed = true;
      }
    }
  }

  const events: Record<string, StepRobotEvent> = {};
  const nextRobots: Record<string, Robot> = {};

  for (const id of canonicalIds) {
    const intent = intents[id];
    const finalPos = intent.moving ? clonePos(intent.target) : clonePos(intent.from);
    const blocked = intent.blockReason !== undefined;

    const event: StepRobotEvent = {
      robotId: id,
      command: intent.command,
      from: clonePos(intent.from),
      to: clonePos(finalPos),
      fromFacing: intent.fromFacing,
      toFacing: intent.toFacing,
      blocked,
    };
    if (intent.blockReason !== undefined) {
      event.blockReason = intent.blockReason;
    }

    events[id] = event;
    nextRobots[id] = {
      ...intent.robot,
      pos: finalPos,
      facing: intent.toFacing,
    };
  }

  const stateAfterStep: GameState = {
    turn: state.turn,
    gridSize: state.gridSize,
    robots: nextRobots,
    seatOrder: [...canonicalIds],
  };

  return {
    stepIndex,
    events,
    stateAfterStep,
  };
}

/**
 * Resolves a full 3-step simultaneous turn, increments turn, and computes finalHash.
 */
export function resolveTurn(
  state: GameState,
  commandsByRobotId: Record<string, CommandQueue>,
): TurnResolution {
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));

  const getQueue = (id: string): CommandQueue =>
    commandsByRobotId[id] ?? DEFAULT_COMMAND_QUEUE;

  const step0Commands: Record<string, Command> = {};
  const step1Commands: Record<string, Command> = {};
  const step2Commands: Record<string, Command> = {};

  for (const id of canonicalIds) {
    const queue = getQueue(id);
    step0Commands[id] = queue[0] ?? 'WAIT';
    step1Commands[id] = queue[1] ?? 'WAIT';
    step2Commands[id] = queue[2] ?? 'WAIT';
  }

  const frame0 = resolveStep(state, step0Commands, 0);
  const frame1 = resolveStep(frame0.stateAfterStep, step1Commands, 1);
  const frame2 = resolveStep(frame1.stateAfterStep, step2Commands, 2);

  const nextState: GameState = {
    ...frame2.stateAfterStep,
    turn: state.turn + 1,
  };

  return {
    initialState: state,
    frames: [frame0, frame1, frame2],
    nextState,
    finalHash: hashGameState(nextState),
  };
}
