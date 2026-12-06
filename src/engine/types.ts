export const DEFAULT_GRID_SIZE = 7;
export const DEFAULT_REGISTERS_PER_TURN = 3;
export const DEFAULT_TOTAL_ROUNDS = 3;
export const DEFAULT_MAX_TURNS_PER_ROUND = 6;
export const DEFAULT_MAX_HP = 3;
export const DEFAULT_TURN_TIMER_SECONDS = 25;
export const MAX_SEATS = 8;

export const GRID_SIZE = DEFAULT_GRID_SIZE;
export const REGISTERS_PER_TURN = DEFAULT_REGISTERS_PER_TURN;

export type Direction = 'N' | 'E' | 'S' | 'W';

export type Command = 'FORWARD' | 'TURN_LEFT' | 'TURN_RIGHT' | 'WAIT';

export type CommandQueue = Command[];

export type TileType = 'FLOOR' | 'PIT';

export type MatchPhase = 'LOBBY' | 'PLAYING' | 'ROUND_OVER' | 'MATCH_OVER';

export type BotIconId =
  | 'visor'
  | 'horns'
  | 'cyclops'
  | 'crown'
  | 'bolt'
  | 'star'
  | 'claw'
  | 'antenna';

export type SoundCueId =
  | 'move'
  | 'turn'
  | 'shove'
  | 'wall-slam'
  | 'pit-fall'
  | 'ko'
  | 'blocked'
  | 'lock-in'
  | 'round-win'
  | 'match-win'
  | 'tick';

export interface GridPos {
  x: number;
  y: number;
}

export interface SpawnPoint {
  pos: GridPos;
  facing: Direction;
}

export interface ArenaBoard {
  arenaId: string;
  name: string;
  gridSize: number;
  tiles: TileType[][];
  spawnPoints: SpawnPoint[];
}

export interface MatchConfig {
  modeId: string;
  arenaId: string;
  gridSize: number;
  totalRounds: number;
  registersPerTurn: number;
  maxTurnsPerRound: number;
  maxHp: number;
  turnTimerSeconds: number;
  matchSeed: number;
}

export interface RobotProfilePatch {
  name?: string;
  color?: string;
  iconId?: BotIconId;
}

export interface Robot {
  id: string;
  name: string;
  color: string;
  iconId: BotIconId;
  pos: GridPos;
  facing: Direction;
  hp: number;
  maxHp: number;
  alive: boolean;
  score: number;
  roundKos: number;
  totalKos: number;
  lastAttackerId: string | null;
}

export interface KoAwardEvent {
  victimId: string;
  killerId: string | null;
  reason: 'PIT' | 'WALL_SLAM';
}

export interface RoundSummary {
  roundNumber: number;
  winnerIds: string[];
  survivorIds: string[];
  koAwardEvents: KoAwardEvent[];
  scoresAfterRound: Record<string, number>;
}

export interface GameState {
  matchPhase: MatchPhase;
  round: number;
  turn: number;
  config: MatchConfig;
  board: ArenaBoard;
  robots: Record<string, Robot>;
  seatOrder: string[];
  lastRoundSummary: RoundSummary | null;
  matchWinnerIds: string[];
}

export interface TurnPayload {
  round: number;
  turn: number;
  commandsByRobotId: Record<string, CommandQueue>;
  expectedHash: string;
}

export type BlockReason =
  | 'OUT_OF_BOUNDS'
  | 'OCCUPIED'
  | 'CONTESTED'
  | 'HEAD_ON'
  | 'WALL_SLAM';

export interface StepRobotEvent {
  robotId: string;
  command: Command;
  from: GridPos;
  to: GridPos;
  fromFacing: Direction;
  toFacing: Direction;
  blocked: boolean;
  blockReason?: BlockReason;
  pushedBy: string | null;
  pushedRobotIds: string[];
  wallSlamDamage: number;
  fellInPit: boolean;
  eliminated: boolean;
  killerId: string | null;
  hpAfter: number;
}

export interface StepFrame {
  stepIndex: number;
  events: Record<string, StepRobotEvent>;
  callouts: string[];
  sfxCues: SoundCueId[];
  stateAfterStep: GameState;
}

export interface TurnResolution {
  initialState: GameState;
  frames: StepFrame[];
  nextState: GameState;
  finalHash: string;
  roundEnded: boolean;
  matchEnded: boolean;
}
