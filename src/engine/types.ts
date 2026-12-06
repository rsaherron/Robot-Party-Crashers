export const GRID_SIZE = 5;
export const REGISTERS_PER_TURN = 3;
export const MAX_SEATS = 4;

export type Direction = 'N' | 'E' | 'S' | 'W';

export type Command = 'FORWARD' | 'TURN_LEFT' | 'TURN_RIGHT' | 'WAIT';

export type CommandQueue = [Command, Command, Command];

export interface GridPos {
  x: number;
  y: number;
}

export interface Robot {
  id: string;
  name: string;
  color: string;
  pos: GridPos;
  facing: Direction;
}

export interface GameState {
  turn: number;
  gridSize: number;
  robots: Record<string, Robot>;
  seatOrder: string[];
}

export interface TurnPayload {
  turn: number;
  commandsByRobotId: Record<string, CommandQueue>;
  expectedHash: string;
}

export type BlockReason =
  | 'OUT_OF_BOUNDS'
  | 'OCCUPIED'
  | 'CONTESTED'
  | 'HEAD_ON';

export interface StepRobotEvent {
  robotId: string;
  command: Command;
  from: GridPos;
  to: GridPos;
  fromFacing: Direction;
  toFacing: Direction;
  blocked: boolean;
  blockReason?: BlockReason;
}

export interface StepFrame {
  stepIndex: 0 | 1 | 2;
  events: Record<string, StepRobotEvent>;
  stateAfterStep: GameState;
}

export interface TurnResolution {
  initialState: GameState;
  frames: [StepFrame, StepFrame, StepFrame];
  nextState: GameState;
  finalHash: string;
}
