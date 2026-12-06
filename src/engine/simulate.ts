import { buildArenaBoard, DEFAULT_ARENA_ID, getArenaTemplate } from './arenas';
import { DEFAULT_MODE_ID, getGameMode } from './modes';
import { createRng, deriveSeed } from './rng';
import {
  DEFAULT_MAX_HP,
  DEFAULT_MAX_TURNS_PER_ROUND,
  DEFAULT_REGISTERS_PER_TURN,
  DEFAULT_TOTAL_ROUNDS,
  DEFAULT_TURN_TIMER_SECONDS,
  type BlockReason,
  type BotIconId,
  type Command,
  type CommandQueue,
  type Direction,
  type GameState,
  type GridPos,
  type KoAwardEvent,
  type MatchConfig,
  type Robot,
  type RobotProfilePatch,
  type SoundCueId,
  type SpawnPoint,
  type StepFrame,
  type StepRobotEvent,
  type TurnResolution,
} from './types';

export const SEAT_IDS = [
  'bot-1',
  'bot-2',
  'bot-3',
  'bot-4',
  'bot-5',
  'bot-6',
  'bot-7',
  'bot-8',
] as const;

export type SeatId = (typeof SEAT_IDS)[number];

export const BOT_PALETTE: readonly string[] = [
  '#3b82f6', // Cobalt
  '#f43f5e', // Crimson
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#a855f7', // Violet
  '#ff6b4a', // Coral
  '#a3e635', // Lime
  '#22d3ee', // Cyan
] as const;

export interface BotPreset {
  name: string;
  color: string;
  iconId: BotIconId;
}

export const BOT_PRESETS: Record<string, BotPreset> = {
  'bot-1': { name: 'Cobalt', color: BOT_PALETTE[0], iconId: 'visor' },
  'bot-2': { name: 'Crimson', color: BOT_PALETTE[1], iconId: 'horns' },
  'bot-3': { name: 'Amber', color: BOT_PALETTE[2], iconId: 'cyclops' },
  'bot-4': { name: 'Emerald', color: BOT_PALETTE[3], iconId: 'crown' },
  'bot-5': { name: 'Violet', color: BOT_PALETTE[4], iconId: 'bolt' },
  'bot-6': { name: 'Coral', color: BOT_PALETTE[5], iconId: 'star' },
  'bot-7': { name: 'Lime', color: BOT_PALETTE[6], iconId: 'claw' },
  'bot-8': { name: 'Cyan', color: BOT_PALETTE[7], iconId: 'antenna' },
};

const VALID_ICON_IDS = new Set<BotIconId>([
  'visor',
  'horns',
  'cyclops',
  'crown',
  'bolt',
  'star',
  'claw',
  'antenna',
]);

const CLOCKWISE_DIRECTIONS: readonly Direction[] = ['N', 'E', 'S', 'W'];

const DIRECTION_DELTAS: Record<Direction, GridPos> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};

const FNV1A_OFFSET_BASIS = 0x811c9dc5;
const FNV1A_PRIME = 0x01000193;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function posKey(pos: GridPos): string {
  return `${pos.x},${pos.y}`;
}

function clonePos(pos: GridPos): GridPos {
  return { x: pos.x, y: pos.y };
}

function cloneRobot(robot: Robot): Robot {
  return {
    ...robot,
    pos: clonePos(robot.pos),
  };
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  const truncated = Math.trunc(value);
  if (truncated < min) return min;
  if (truncated > max) return max;
  return truncated;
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

function isValidHexColor(color: unknown): color is string {
  return typeof color === 'string' && HEX_COLOR_RE.test(color);
}

function isValidIconId(iconId: unknown): iconId is BotIconId {
  return typeof iconId === 'string' && VALID_ICON_IDS.has(iconId as BotIconId);
}

function sanitizeName(name: unknown, fallback: string): string {
  if (typeof name !== 'string') return fallback;
  const trimmed = name.trim().slice(0, 16);
  return trimmed.length >= 1 ? trimmed : fallback;
}

function normalizeMatchConfig(
  base: MatchConfig,
  partial?: Partial<MatchConfig>,
): MatchConfig {
  const arena = getArenaTemplate(partial?.arenaId ?? base.arenaId);
  const mode = getGameMode(partial?.modeId ?? base.modeId);
  const rawSeed = partial?.matchSeed ?? base.matchSeed;
  const matchSeed = Number.isFinite(rawSeed) ? Math.trunc(rawSeed) : base.matchSeed;

  return {
    modeId: mode.id,
    arenaId: arena.id,
    gridSize: arena.gridSize,
    totalRounds: clampInt(
      partial?.totalRounds ?? base.totalRounds,
      1,
      5,
      base.totalRounds,
    ),
    registersPerTurn: clampInt(
      partial?.registersPerTurn ?? base.registersPerTurn,
      3,
      5,
      base.registersPerTurn,
    ),
    maxTurnsPerRound: clampInt(
      partial?.maxTurnsPerRound ?? base.maxTurnsPerRound,
      3,
      12,
      base.maxTurnsPerRound,
    ),
    maxHp: clampInt(partial?.maxHp ?? base.maxHp, 1, 5, base.maxHp),
    turnTimerSeconds: clampInt(
      partial?.turnTimerSeconds ?? base.turnTimerSeconds,
      0,
      60,
      base.turnTimerSeconds,
    ),
    matchSeed,
  };
}

function findUnoccupiedFloorSpawn(
  board: GameState['board'],
  occupied: Set<string>,
  preferredIndex: number,
): SpawnPoint | null {
  const { spawnPoints, gridSize, tiles } = board;
  const preferred = spawnPoints[preferredIndex];
  if (
    preferred &&
    isInBounds(preferred.pos, gridSize) &&
    tiles[preferred.pos.y][preferred.pos.x] === 'FLOOR' &&
    !occupied.has(posKey(preferred.pos))
  ) {
    return { pos: clonePos(preferred.pos), facing: preferred.facing };
  }

  for (const sp of spawnPoints) {
    if (
      isInBounds(sp.pos, gridSize) &&
      tiles[sp.pos.y][sp.pos.x] === 'FLOOR' &&
      !occupied.has(posKey(sp.pos))
    ) {
      return { pos: clonePos(sp.pos), facing: sp.facing };
    }
  }

  const fallbackFacing: Direction = preferred?.facing ?? 'E';
  for (let y = 0; y < gridSize; y += 1) {
    for (let x = 0; x < gridSize; x += 1) {
      if (tiles[y][x] === 'FLOOR' && !occupied.has(`${x},${y}`)) {
        return { pos: { x, y }, facing: fallbackFacing };
      }
    }
  }

  return null;
}

/**
 * Creates the default MatchConfig for Party Brawl.
 */
export function createDefaultMatchConfig(matchSeed = 1337): MatchConfig {
  const arena = getArenaTemplate(DEFAULT_ARENA_ID);
  const seed = Number.isFinite(matchSeed) ? Math.trunc(matchSeed) : 1337;
  return {
    modeId: DEFAULT_MODE_ID,
    arenaId: arena.id,
    gridSize: arena.gridSize,
    totalRounds: DEFAULT_TOTAL_ROUNDS,
    registersPerTurn: DEFAULT_REGISTERS_PER_TURN,
    maxTurnsPerRound: DEFAULT_MAX_TURNS_PER_ROUND,
    maxHp: DEFAULT_MAX_HP,
    turnTimerSeconds: DEFAULT_TURN_TIMER_SECONDS,
    matchSeed: seed,
  };
}

/**
 * Creates a fresh deterministic GameState in LOBBY with the requested seats spawned.
 */
export function createInitialState(
  activeSeatIds: string[] = [],
  configOverrides?: Partial<MatchConfig>,
): GameState {
  const config = normalizeMatchConfig(
    createDefaultMatchConfig(configOverrides?.matchSeed ?? 1337),
    configOverrides,
  );
  const board = buildArenaBoard(config.arenaId);

  let state: GameState = {
    matchPhase: 'LOBBY',
    round: 1,
    turn: 1,
    config,
    board,
    robots: {},
    seatOrder: [],
    lastRoundSummary: null,
    matchWinnerIds: [],
  };

  for (const seatId of canonicalizeSeatIds(activeSeatIds)) {
    state = addRobotToState(state, seatId);
  }

  return state;
}

/**
 * Adds a robot for the given seatId if known and not already present.
 * Late-joiners added during PLAYING spawn dead (alive: false, hp: 0) to spectate until next round.
 */
export function addRobotToState(
  state: GameState,
  seatId: string,
  profile?: RobotProfilePatch,
): GameState {
  if (
    Object.prototype.hasOwnProperty.call(state.robots, seatId) ||
    !Object.prototype.hasOwnProperty.call(BOT_PRESETS, seatId)
  ) {
    return state;
  }

  const preset = BOT_PRESETS[seatId];
  const seatIndex = SEAT_IDS.indexOf(seatId as SeatId);
  const occupied = new Set<string>();
  for (const robot of Object.values(state.robots)) {
    if (robot.alive) {
      occupied.add(posKey(robot.pos));
    }
  }

  const spawn =
    findUnoccupiedFloorSpawn(state.board, occupied, seatIndex >= 0 ? seatIndex : 0) ??
    findUnoccupiedFloorSpawn(state.board, new Set<string>(), seatIndex >= 0 ? seatIndex : 0);

  if (spawn === null) {
    return state;
  }

  const isPlaying = state.matchPhase === 'PLAYING';
  const maxHp = state.config.maxHp;

  const newRobot: Robot = {
    id: seatId,
    name: sanitizeName(profile?.name, preset.name),
    color: isValidHexColor(profile?.color) ? profile.color : preset.color,
    iconId: isValidIconId(profile?.iconId) ? profile.iconId : preset.iconId,
    pos: spawn.pos,
    facing: spawn.facing,
    hp: isPlaying ? 0 : maxHp,
    maxHp,
    alive: !isPlaying,
    score: 0,
    roundKos: 0,
    totalKos: 0,
    lastAttackerId: null,
  };

  const nextRobots: Record<string, Robot> = {};
  const nextSeatOrder = canonicalizeSeatIds([...Object.keys(state.robots), seatId]);
  for (const id of nextSeatOrder) {
    nextRobots[id] = id === seatId ? newRobot : cloneRobot(state.robots[id]);
  }

  return {
    ...state,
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
    nextRobots[id] = cloneRobot(state.robots[id]);
  }

  return {
    ...state,
    robots: nextRobots,
    seatOrder: nextSeatOrder,
  };
}

/**
 * Updates a robot's name, color, and/or iconId with validation.
 */
export function updateRobotProfile(
  state: GameState,
  seatId: string,
  profile: RobotProfilePatch,
): GameState {
  if (!Object.prototype.hasOwnProperty.call(state.robots, seatId)) {
    return state;
  }

  const existing = state.robots[seatId];
  const nextRobots: Record<string, Robot> = {};
  for (const id of state.seatOrder) {
    nextRobots[id] = cloneRobot(state.robots[id]);
  }

  nextRobots[seatId] = {
    ...cloneRobot(existing),
    name:
      profile.name !== undefined
        ? sanitizeName(profile.name, existing.name)
        : existing.name,
    color:
      profile.color !== undefined && isValidHexColor(profile.color)
        ? profile.color
        : existing.color,
    iconId:
      profile.iconId !== undefined && isValidIconId(profile.iconId)
        ? profile.iconId
        : existing.iconId,
  };

  return {
    ...state,
    robots: nextRobots,
  };
}

/**
 * Updates MatchConfig with clamping, rebuilds the arena board, and repositions lobby robots.
 */
export function updateMatchConfig(
  state: GameState,
  partial: Partial<MatchConfig>,
): GameState {
  const nextConfig = normalizeMatchConfig(state.config, partial);
  const nextBoard = buildArenaBoard(nextConfig.arenaId);
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const nextRobots: Record<string, Robot> = {};

  if (state.matchPhase === 'LOBBY') {
    const occupied = new Set<string>();
    for (const id of canonicalIds) {
      const existing = state.robots[id];
      const seatIndex = SEAT_IDS.indexOf(id as SeatId);
      const spawn = findUnoccupiedFloorSpawn(
        nextBoard,
        occupied,
        seatIndex >= 0 ? seatIndex : 0,
      );
      const pos = spawn ? spawn.pos : clonePos(existing.pos);
      const facing = spawn ? spawn.facing : existing.facing;
      occupied.add(posKey(pos));

      nextRobots[id] = {
        ...cloneRobot(existing),
        pos,
        facing,
        maxHp: nextConfig.maxHp,
        hp: nextConfig.maxHp,
        alive: true,
      };
    }
  } else {
    for (const id of canonicalIds) {
      nextRobots[id] = cloneRobot(state.robots[id]);
    }
  }

  return {
    ...state,
    config: nextConfig,
    board: nextBoard,
    robots: nextRobots,
    seatOrder: canonicalIds,
  };
}

function spawnRobotsDeterministically(
  state: GameState,
  board: GameState['board'],
  config: MatchConfig,
  round: number,
  resetCumulativeStats: boolean,
): Record<string, Robot> {
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const rng = createRng(deriveSeed(config.matchSeed, round, 999));
  const shuffledSpawns = rng.shuffle(board.spawnPoints);
  const occupied = new Set<string>();
  const nextRobots: Record<string, Robot> = {};

  for (let i = 0; i < canonicalIds.length; i += 1) {
    const id = canonicalIds[i];
    const existing = state.robots[id];
    const candidate = shuffledSpawns[i];
    let spawn: SpawnPoint | null = null;

    if (
      candidate &&
      isInBounds(candidate.pos, board.gridSize) &&
      board.tiles[candidate.pos.y][candidate.pos.x] === 'FLOOR' &&
      !occupied.has(posKey(candidate.pos))
    ) {
      spawn = { pos: clonePos(candidate.pos), facing: candidate.facing };
    } else {
      spawn = findUnoccupiedFloorSpawn(board, occupied, i);
    }

    const pos = spawn ? spawn.pos : clonePos(existing.pos);
    const facing = spawn ? spawn.facing : existing.facing;
    occupied.add(posKey(pos));

    nextRobots[id] = {
      ...cloneRobot(existing),
      pos,
      facing,
      hp: config.maxHp,
      maxHp: config.maxHp,
      alive: true,
      score: resetCumulativeStats ? 0 : existing.score,
      roundKos: 0,
      totalKos: resetCumulativeStats ? 0 : existing.totalKos,
      lastAttackerId: null,
    };
  }

  return nextRobots;
}

/**
 * Starts a fresh match at round 1, turn 1 in PLAYING with deterministically shuffled spawns.
 */
export function startMatch(state: GameState, matchSeed?: number): GameState {
  const nextConfig =
    matchSeed !== undefined
      ? normalizeMatchConfig(state.config, { matchSeed })
      : { ...state.config };
  const board = buildArenaBoard(nextConfig.arenaId);
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const nextRobots = spawnRobotsDeterministically(state, board, nextConfig, 1, true);

  return {
    matchPhase: 'PLAYING',
    round: 1,
    turn: 1,
    config: nextConfig,
    board,
    robots: nextRobots,
    seatOrder: canonicalIds,
    lastRoundSummary: null,
    matchWinnerIds: [],
  };
}

/**
 * Advances to the next round, preserving cumulative scores & totalKos and resetting HP/roundKos.
 */
export function startNextRound(state: GameState): GameState {
  const nextRound = state.round + 1;
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const nextRobots = spawnRobotsDeterministically(
    state,
    state.board,
    state.config,
    nextRound,
    false,
  );

  return {
    ...state,
    matchPhase: 'PLAYING',
    round: nextRound,
    turn: 1,
    robots: nextRobots,
    seatOrder: canonicalIds,
    matchWinnerIds: [],
  };
}

/**
 * Returns the match to LOBBY at round 1, turn 1, preserving seats & custom robot profiles.
 */
export function returnToLobby(state: GameState): GameState {
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const occupied = new Set<string>();
  const nextRobots: Record<string, Robot> = {};

  for (const id of canonicalIds) {
    const existing = state.robots[id];
    const seatIndex = SEAT_IDS.indexOf(id as SeatId);
    const spawn = findUnoccupiedFloorSpawn(
      state.board,
      occupied,
      seatIndex >= 0 ? seatIndex : 0,
    );
    const pos = spawn ? spawn.pos : clonePos(existing.pos);
    const facing = spawn ? spawn.facing : existing.facing;
    occupied.add(posKey(pos));

    nextRobots[id] = {
      ...cloneRobot(existing),
      pos,
      facing,
      hp: state.config.maxHp,
      maxHp: state.config.maxHp,
      alive: true,
      score: 0,
      roundKos: 0,
      totalKos: 0,
      lastAttackerId: null,
    };
  }

  return {
    ...state,
    matchPhase: 'LOBBY',
    round: 1,
    turn: 1,
    robots: nextRobots,
    seatOrder: canonicalIds,
    lastRoundSummary: null,
    matchWinnerIds: [],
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
 * Computes a deterministic 32-bit FNV-1a hex hash over phase, round, turn, config, and canonical robot states.
 */
export function hashGameState(state: GameState): string {
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const parts: string[] = [
    state.matchPhase,
    String(state.round),
    String(state.turn),
    state.config.arenaId,
    String(state.config.gridSize),
    String(state.config.registersPerTurn),
  ];

  for (const id of canonicalIds) {
    const r = state.robots[id];
    parts.push(
      `${r.id}:${r.pos.x},${r.pos.y},${r.facing},${r.hp},${r.alive ? 1 : 0},${r.score},${r.totalKos}`,
    );
  }

  const serialized = parts.join('|');
  let hash = FNV1A_OFFSET_BASIS;

  for (let i = 0; i < serialized.length; i += 1) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, FNV1A_PRIME);
  }

  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

interface WorkingBot {
  id: string;
  robot: Robot;
  command: Command;
  from: GridPos;
  pos: GridPos;
  target: GridPos;
  fromFacing: Direction;
  toFacing: Direction;
  intentState: 'MOVING' | 'STATIONARY' | 'DONE';
  blocked: boolean;
  blockReason?: BlockReason;
  pushedBy: string | null;
  pushedRobotIds: string[];
  wallSlamDamage: number;
  fellInPit: boolean;
  eliminated: boolean;
  killerId: string | null;
}

/**
 * Resolves a single simultaneous step across all robots:
 * 1) Rotations, bounds, head-on, contested empty tiles, clean movers, and recursive chain-shoves/wall-slams
 * 2) Weapons & Gadgets hook (M3)
 * 3) Board Hazards (PIT instant KO)
 * 4) Damage & KO scoring
 */
export function resolveStep(
  state: GameState,
  stepCommands: Record<string, Command>,
  stepIndex: number,
): StepFrame {
  const mode = getGameMode(state.config.modeId);
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const gridSize = state.board.gridSize;
  const callouts: string[] = [];
  const sfxCues: SoundCueId[] = [];

  const addSfx = (cue: SoundCueId): void => {
    if (!sfxCues.includes(cue)) {
      sfxCues.push(cue);
    }
  };

  const nextRobots: Record<string, Robot> = {};
  for (const id of canonicalIds) {
    nextRobots[id] = cloneRobot(state.robots[id]);
  }

  const working: Record<string, WorkingBot> = {};
  const aliveIds: string[] = [];

  for (const id of canonicalIds) {
    const robot = nextRobots[id];
    const command: Command = stepCommands[id] ?? 'WAIT';
    const from = clonePos(robot.pos);
    const fromFacing = robot.facing;

    if (!robot.alive) {
      working[id] = {
        id,
        robot,
        command,
        from,
        pos: clonePos(from),
        target: clonePos(from),
        fromFacing,
        toFacing: fromFacing,
        intentState: 'DONE',
        blocked: false,
        pushedBy: null,
        pushedRobotIds: [],
        wallSlamDamage: 0,
        fellInPit: false,
        eliminated: false,
        killerId: null,
      };
      continue;
    }

    aliveIds.push(id);

    if (command === 'TURN_LEFT' || command === 'TURN_RIGHT') {
      const toFacing = rotateDirection(fromFacing, command);
      robot.facing = toFacing;
      addSfx('turn');
      working[id] = {
        id,
        robot,
        command,
        from,
        pos: clonePos(from),
        target: clonePos(from),
        fromFacing,
        toFacing,
        intentState: 'STATIONARY',
        blocked: false,
        pushedBy: null,
        pushedRobotIds: [],
        wallSlamDamage: 0,
        fellInPit: false,
        eliminated: false,
        killerId: null,
      };
    } else if (command === 'FORWARD') {
      const delta = DIRECTION_DELTAS[fromFacing];
      working[id] = {
        id,
        robot,
        command,
        from,
        pos: clonePos(from),
        target: { x: from.x + delta.x, y: from.y + delta.y },
        fromFacing,
        toFacing: fromFacing,
        intentState: 'MOVING',
        blocked: false,
        pushedBy: null,
        pushedRobotIds: [],
        wallSlamDamage: 0,
        fellInPit: false,
        eliminated: false,
        killerId: null,
      };
    } else {
      working[id] = {
        id,
        robot,
        command,
        from,
        pos: clonePos(from),
        target: clonePos(from),
        fromFacing,
        toFacing: fromFacing,
        intentState: 'STATIONARY',
        blocked: false,
        pushedBy: null,
        pushedRobotIds: [],
        wallSlamDamage: 0,
        fellInPit: false,
        eliminated: false,
        killerId: null,
      };
    }
  }

  // Sub-phase 1A: Voluntary wall walk (OUT_OF_BOUNDS)
  for (const id of aliveIds) {
    const bot = working[id];
    if (bot.intentState === 'MOVING' && !isInBounds(bot.target, gridSize)) {
      bot.intentState = 'STATIONARY';
      bot.blocked = true;
      bot.blockReason = 'OUT_OF_BOUNDS';
      addSfx('blocked');
    }
  }

  // Sub-phase 1B: Direct Head-On swaps
  const headOnPairIds: string[] = [];
  for (let i = 0; i < aliveIds.length; i += 1) {
    const botA = working[aliveIds[i]];
    if (botA.intentState !== 'MOVING') continue;

    for (let j = i + 1; j < aliveIds.length; j += 1) {
      const botB = working[aliveIds[j]];
      if (botB.intentState !== 'MOVING') continue;

      if (
        botA.target.x === botB.from.x &&
        botA.target.y === botB.from.y &&
        botB.target.x === botA.from.x &&
        botB.target.y === botA.from.y
      ) {
        headOnPairIds.push(botA.id, botB.id);
      }
    }
  }
  for (const id of headOnPairIds) {
    const bot = working[id];
    if (bot.intentState === 'MOVING') {
      bot.intentState = 'STATIONARY';
      bot.blocked = true;
      bot.blockReason = 'HEAD_ON';
      addSfx('blocked');
    }
  }

  // Sub-phase 1C: Contested unoccupied / vacated tiles (fixed-point loop)
  let contestedChanged = true;
  while (contestedChanged) {
    contestedChanged = false;
    const byFromPos = new Map<string, WorkingBot>();
    for (const id of aliveIds) {
      const bot = working[id];
      byFromPos.set(posKey(bot.from), bot);
    }

    const moversByTarget = new Map<string, WorkingBot[]>();
    for (const id of aliveIds) {
      const bot = working[id];
      if (bot.intentState !== 'MOVING') continue;
      const key = posKey(bot.target);
      const list = moversByTarget.get(key);
      if (list) {
        list.push(bot);
      } else {
        moversByTarget.set(key, [bot]);
      }
    }

    for (const [key, group] of moversByTarget.entries()) {
      if (group.length < 2) continue;
      const occupant = byFromPos.get(key);
      if (!occupant || occupant.intentState === 'MOVING') {
        for (const bot of group) {
          bot.intentState = 'STATIONARY';
          bot.blocked = true;
          bot.blockReason = 'CONTESTED';
        }
        addSfx('blocked');
        contestedChanged = true;
      }
    }
  }

  // Sub-phase 1D: Pure clean movers (trains & cycles with no stationary obstacle ahead)
  const stationaryByFrom = new Map<string, WorkingBot>();
  const movingByFrom = new Map<string, WorkingBot>();
  for (const id of aliveIds) {
    const bot = working[id];
    if (bot.intentState === 'MOVING') {
      movingByFrom.set(posKey(bot.from), bot);
    } else {
      stationaryByFrom.set(posKey(bot.from), bot);
    }
  }

  const pureMoverIds: string[] = [];
  for (const id of aliveIds) {
    const startBot = working[id];
    if (startBot.intentState !== 'MOVING') continue;

    let curr: WorkingBot | undefined = startBot;
    let isPure = true;
    const visited = new Set<string>();

    while (curr) {
      if (visited.has(curr.id)) {
        break;
      }
      visited.add(curr.id);
      const nextKey = posKey(curr.target);
      if (stationaryByFrom.has(nextKey)) {
        isPure = false;
        break;
      }
      curr = movingByFrom.get(nextKey);
    }

    if (isPure) {
      pureMoverIds.push(id);
    }
  }

  const movedThisStep = new Set<string>();
  const wallSlammedThisStep = new Set<string>();

  for (const id of pureMoverIds) {
    const bot = working[id];
    bot.pos = clonePos(bot.target);
    bot.robot.pos = clonePos(bot.pos);
    bot.intentState = 'DONE';
    movedThisStep.add(id);
    addSfx('move');
  }

  // Sub-phase 1E: Recursive chain-shoves & followers with seeded tie-breaking
  const tieBreakRng = createRng(
    deriveSeed(state.config.matchSeed, state.round, state.turn * 10 + stepIndex),
  );
  const remainingMovers = tieBreakRng.shuffle(
    aliveIds.filter((id) => working[id].intentState === 'MOVING'),
  );

  const findAliveBotAt = (coord: GridPos): WorkingBot | undefined => {
    for (const id of aliveIds) {
      const bot = working[id];
      if (bot.robot.alive && bot.pos.x === coord.x && bot.pos.y === coord.y) {
        return bot;
      }
    }
    return undefined;
  };

  let forceBreakCycle = false;
  while (true) {
    let anyUnresolved = false;
    let madeProgress = false;

    for (const id of remainingMovers) {
      const mover = working[id];
      if (mover.intentState !== 'MOVING') continue;
      anyUnresolved = true;

      const delta = DIRECTION_DELTAS[mover.fromFacing];
      const chain: WorkingBot[] = [];
      let currPos = clonePos(mover.target);
      let deferredForMovingBot = false;
      let blockedByResolvedTarget = false;
      let hitWall = false;

      while (true) {
        if (!isInBounds(currPos, gridSize)) {
          hitWall = true;
          break;
        }

        const occupant = findAliveBotAt(currPos);
        if (!occupant) {
          break;
        }

        if (occupant.intentState === 'MOVING' && !forceBreakCycle) {
          deferredForMovingBot = true;
          break;
        }

        if (movedThisStep.has(occupant.id)) {
          blockedByResolvedTarget = true;
          break;
        }

        chain.push(occupant);
        currPos = { x: currPos.x + delta.x, y: currPos.y + delta.y };
      }

      if (deferredForMovingBot) {
        continue;
      }

      madeProgress = true;

      if (blockedByResolvedTarget) {
        mover.intentState = 'DONE';
        mover.blocked = true;
        mover.blockReason = chain.length === 0 ? 'CONTESTED' : 'OCCUPIED';
        addSfx('blocked');
        continue;
      }

      if (hitWall) {
        const pinned = chain[chain.length - 1];
        if (!pinned || wallSlammedThisStep.has(pinned.id)) {
          mover.intentState = 'DONE';
          mover.blocked = true;
          mover.blockReason = 'OCCUPIED';
          addSfx('blocked');
          continue;
        }

        mover.intentState = 'DONE';
        mover.blocked = true;
        mover.blockReason = 'WALL_SLAM';

        wallSlammedThisStep.add(pinned.id);
        pinned.wallSlamDamage += 1;
        pinned.robot.hp = Math.max(0, pinned.robot.hp - 1);
        pinned.robot.lastAttackerId = mover.id;
        addSfx('wall-slam');
        callouts.push(`${pinned.robot.name} slammed into the wall!`);

        if (pinned.robot.hp <= 0) {
          pinned.robot.alive = false;
          pinned.eliminated = true;
          pinned.killerId = mover.id;
          pinned.intentState = 'DONE';
          mover.robot.score += mode.koPoints;
          mover.robot.roundKos += 1;
          mover.robot.totalKos += 1;
          addSfx('ko');
          callouts.push(`${mover.robot.name} KO'd ${pinned.robot.name}!`);
        }
        continue;
      }

      // Chain ends on an empty in-bounds tile (FLOOR or PIT)
      if (chain.length === 0) {
        mover.pos = clonePos(mover.target);
        mover.robot.pos = clonePos(mover.pos);
        mover.intentState = 'DONE';
        movedThisStep.add(mover.id);
        addSfx('move');
      } else {
        for (let k = chain.length - 1; k >= 0; k -= 1) {
          const pushed = chain[k];
          pushed.pos = {
            x: pushed.pos.x + delta.x,
            y: pushed.pos.y + delta.y,
          };
          pushed.robot.pos = clonePos(pushed.pos);
          pushed.pushedBy = mover.id;
          pushed.robot.lastAttackerId = mover.id;
          pushed.intentState = 'DONE';
          movedThisStep.add(pushed.id);
        }

        mover.pos = clonePos(mover.target);
        mover.robot.pos = clonePos(mover.pos);
        mover.pushedRobotIds.push(...chain.map((b) => b.id));
        mover.intentState = 'DONE';
        movedThisStep.add(mover.id);
        addSfx('shove');
        const names = chain.map((b) => b.robot.name).join(', ');
        callouts.push(`${mover.robot.name} shoved ${names}!`);
      }
    }

    if (!anyUnresolved) {
      break;
    }
    if (!madeProgress) {
      if (forceBreakCycle) {
        break;
      }
      forceBreakCycle = true;
    } else {
      forceBreakCycle = false;
    }
  }

  // Phase 2: Weapons & Gadgets (M3 Extension Hook)

  // Phase 3 & 4: Board Hazards (PIT instant elimination) & KO attribution
  for (const id of aliveIds) {
    const bot = working[id];
    if (!bot.robot.alive) continue;

    if (state.board.tiles[bot.pos.y][bot.pos.x] === 'PIT') {
      bot.robot.hp = 0;
      bot.robot.alive = false;
      bot.fellInPit = true;
      bot.eliminated = true;

      const attackerId =
        bot.robot.lastAttackerId !== null && bot.robot.lastAttackerId !== bot.id
          ? bot.robot.lastAttackerId
          : null;
      bot.killerId = attackerId;

      if (attackerId !== null && nextRobots[attackerId]) {
        const killer = nextRobots[attackerId];
        killer.score += mode.koPoints;
        killer.roundKos += 1;
        killer.totalKos += 1;
        callouts.push(`${killer.name} shoved ${bot.robot.name} into a pit!`);
      } else {
        callouts.push(`${bot.robot.name} fell into a pit!`);
      }

      addSfx('pit-fall');
      addSfx('ko');
    }
  }

  const events: Record<string, StepRobotEvent> = {};
  for (const id of canonicalIds) {
    const bot = working[id];
    const event: StepRobotEvent = {
      robotId: id,
      command: bot.command,
      from: clonePos(bot.from),
      to: clonePos(bot.pos),
      fromFacing: bot.fromFacing,
      toFacing: bot.toFacing,
      blocked: bot.blocked,
      pushedBy: bot.pushedBy,
      pushedRobotIds: [...bot.pushedRobotIds],
      wallSlamDamage: bot.wallSlamDamage,
      fellInPit: bot.fellInPit,
      eliminated: bot.eliminated,
      killerId: bot.killerId,
      hpAfter: bot.robot.hp,
    };
    if (bot.blockReason !== undefined) {
      event.blockReason = bot.blockReason;
    }
    events[id] = event;
  }

  const stateAfterStep: GameState = {
    ...state,
    robots: nextRobots,
    seatOrder: [...canonicalIds],
  };

  return {
    stepIndex,
    events,
    callouts,
    sfxCues,
    stateAfterStep,
  };
}

function hasEarlyRoundElimination(state: GameState): boolean {
  let aliveCount = 0;
  for (const id of state.seatOrder) {
    if (state.robots[id]?.alive) {
      aliveCount += 1;
    }
  }
  if (state.seatOrder.length >= 2 && aliveCount <= 1) {
    return true;
  }
  if (state.seatOrder.length === 1 && aliveCount === 0) {
    return true;
  }
  return false;
}

/**
 * Resolves all registers of a turn sequentially, stopping early on round elimination,
 * checking mode round-end conditions, and computing finalHash.
 */
export function resolveTurn(
  state: GameState,
  commandsByRobotId: Record<string, CommandQueue>,
): TurnResolution {
  const mode = getGameMode(state.config.modeId);
  const canonicalIds = canonicalizeSeatIds(Object.keys(state.robots));
  const registersPerTurn = state.config.registersPerTurn;

  const frames: StepFrame[] = [];
  const turnKoEvents: KoAwardEvent[] = [];
  let currentState = state;

  for (let stepIndex = 0; stepIndex < registersPerTurn; stepIndex += 1) {
    const stepCommands: Record<string, Command> = {};
    for (const id of canonicalIds) {
      stepCommands[id] = commandsByRobotId[id]?.[stepIndex] ?? 'WAIT';
    }

    const frame = resolveStep(currentState, stepCommands, stepIndex);
    frames.push(frame);
    currentState = frame.stateAfterStep;

    for (const id of canonicalIds) {
      const ev = frame.events[id];
      if (ev?.eliminated) {
        turnKoEvents.push({
          victimId: ev.robotId,
          killerId: ev.killerId,
          reason: ev.fellInPit ? 'PIT' : 'WALL_SLAM',
        });
      }
    }

    if (hasEarlyRoundElimination(currentState)) {
      break;
    }
  }

  if (mode.checkRoundEnd(currentState)) {
    const finalizedState = mode.finalizeRound(currentState, turnKoEvents);
    const matchEnded = finalizedState.matchPhase === 'MATCH_OVER';
    if (frames.length > 0) {
      const lastFrame = frames[frames.length - 1];
      const winCue: SoundCueId = matchEnded ? 'match-win' : 'round-win';
      if (!lastFrame.sfxCues.includes(winCue)) {
        lastFrame.sfxCues.push(winCue);
      }
    }
    return {
      initialState: state,
      frames,
      nextState: finalizedState,
      finalHash: hashGameState(finalizedState),
      roundEnded: true,
      matchEnded,
    };
  }

  const nextState: GameState = {
    ...currentState,
    turn: state.turn + 1,
  };

  return {
    initialState: state,
    frames,
    nextState,
    finalHash: hashGameState(nextState),
    roundEnded: false,
    matchEnded: false,
  };
}
