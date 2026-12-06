import { describe, expect, it } from 'vitest';
import {
  SEAT_IDS,
  SPAWN_PRESETS,
  addRobotToState,
  createInitialState,
  hashGameState,
  previewFacing,
  removeRobotFromState,
  resolveStep,
  resolveTurn,
  rotateDirection,
} from './simulate';
import {
  GRID_SIZE,
  type Command,
  type CommandQueue,
  type Direction,
  type GameState,
} from './types';

function makeState(
  robots: Array<{ id: string; x: number; y: number; facing: Direction }>,
  turn = 1,
  seatOrderOverride?: string[],
): GameState {
  const map: GameState['robots'] = {};
  const defaultOrder: string[] = [];

  for (const r of robots) {
    const preset = SPAWN_PRESETS[r.id] ?? {
      name: r.id,
      color: '#ffffff',
      pos: { x: r.x, y: r.y },
      facing: r.facing,
    };
    map[r.id] = {
      id: r.id,
      name: preset.name,
      color: preset.color,
      pos: { x: r.x, y: r.y },
      facing: r.facing,
    };
    defaultOrder.push(r.id);
  }

  return {
    turn,
    gridSize: GRID_SIZE,
    robots: map,
    seatOrder: seatOrderOverride ?? defaultOrder,
  };
}

describe('simulate engine', () => {
  describe('state initialization and seat management', () => {
    it('creates initial state at turn 1 with canonical seatOrder', () => {
      const state = createInitialState(['bot-4', 'bot-1', 'bot-3', 'bot-1', 'unknown']);
      expect(state.turn).toBe(1);
      expect(state.gridSize).toBe(GRID_SIZE);
      expect(state.seatOrder).toEqual(['bot-1', 'bot-3', 'bot-4']);
      expect(state.robots['bot-1'].pos).toEqual(SPAWN_PRESETS['bot-1'].pos);
      expect(state.robots['bot-1'].facing).toBe('E');
      expect(state.robots['bot-3'].pos).toEqual(SPAWN_PRESETS['bot-3'].pos);
      expect(state.robots['bot-3'].facing).toBe('W');
      expect(state.robots['bot-4'].pos).toEqual(SPAWN_PRESETS['bot-4'].pos);
      expect(state.robots['bot-4'].facing).toBe('N');
      expect(SEAT_IDS).toEqual(['bot-1', 'bot-2', 'bot-3', 'bot-4']);
    });

    it('addRobotToState ignores duplicates and unknown seatIds', () => {
      const base = createInitialState(['bot-1']);
      expect(addRobotToState(base, 'bot-1')).toBe(base);
      expect(addRobotToState(base, 'bot-99')).toBe(base);
    });

    it('addRobotToState falls back to row-major unoccupied tile when corner preset is occupied', () => {
      // Occupy bot-2's corner (4,0) and also (0,0), (1,0) so row-major picks (2,0)
      const state = makeState([
        { id: 'bot-1', x: 0, y: 0, facing: 'E' },
        { id: 'bot-3', x: 1, y: 0, facing: 'S' },
        { id: 'bot-4', x: 4, y: 0, facing: 'N' },
      ]);

      const next = addRobotToState(state, 'bot-2');
      expect(next.seatOrder).toEqual(['bot-1', 'bot-2', 'bot-3', 'bot-4']);
      expect(next.robots['bot-2'].pos).toEqual({ x: 2, y: 0 });
      expect(next.robots['bot-2'].facing).toBe(SPAWN_PRESETS['bot-2'].facing);
    });

    it('addRobotToState scans next row when top row is full', () => {
      const occupiedTopRow = makeState([
        { id: 'bot-1', x: 0, y: 0, facing: 'E' },
        { id: 'r2', x: 1, y: 0, facing: 'E' },
        { id: 'r3', x: 2, y: 0, facing: 'E' },
        { id: 'r4', x: 3, y: 0, facing: 'E' },
        { id: 'bot-3', x: 4, y: 0, facing: 'W' },
      ]);

      // bot-2 preset is (4,0) which is occupied; row 0 is full, so (0,1) should be chosen
      const next = addRobotToState(occupiedTopRow, 'bot-2');
      expect(next.robots['bot-2'].pos).toEqual({ x: 0, y: 1 });
    });

    it('removeRobotFromState removes existing robot and preserves immutability', () => {
      const state = createInitialState(['bot-1', 'bot-2']);
      const removed = removeRobotFromState(state, 'bot-1');
      expect(removed.seatOrder).toEqual(['bot-2']);
      expect(removed.robots['bot-1']).toBeUndefined();
      expect(state.robots['bot-1']).toBeDefined();
      expect(removeRobotFromState(removed, 'bot-1')).toBe(removed);
    });
  });

  describe('directions, rotations, and previewFacing', () => {
    it('rotates through all 4 directions for TURN_LEFT and TURN_RIGHT', () => {
      expect(rotateDirection('N', 'TURN_RIGHT')).toBe('E');
      expect(rotateDirection('E', 'TURN_RIGHT')).toBe('S');
      expect(rotateDirection('S', 'TURN_RIGHT')).toBe('W');
      expect(rotateDirection('W', 'TURN_RIGHT')).toBe('N');

      expect(rotateDirection('N', 'TURN_LEFT')).toBe('W');
      expect(rotateDirection('W', 'TURN_LEFT')).toBe('S');
      expect(rotateDirection('S', 'TURN_LEFT')).toBe('E');
      expect(rotateDirection('E', 'TURN_LEFT')).toBe('N');
    });

    it('previewFacing computes final orientation ignoring FORWARD and WAIT', () => {
      expect(previewFacing('N', ['FORWARD', 'TURN_RIGHT', 'WAIT'])).toBe('E');
      expect(previewFacing('E', ['TURN_LEFT', 'TURN_LEFT', 'FORWARD'])).toBe('W');
      expect(previewFacing('S', ['WAIT', 'FORWARD', 'WAIT'])).toBe('S');
      expect(previewFacing('W', ['TURN_RIGHT', 'TURN_LEFT', 'TURN_LEFT'])).toBe('S');
    });
  });

  describe('all 4 commands & all 4 directions', () => {
    it('executes FORWARD in N, E, S, W without collision and handles TURN_LEFT, TURN_RIGHT, WAIT', () => {
      const state = makeState([
        { id: 'bot-1', x: 1, y: 2, facing: 'N' },
        { id: 'bot-2', x: 2, y: 1, facing: 'E' },
        { id: 'bot-3', x: 3, y: 2, facing: 'S' },
        { id: 'bot-4', x: 2, y: 3, facing: 'W' },
      ]);

      const step0 = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'FORWARD',
          'bot-3': 'FORWARD',
          'bot-4': 'FORWARD',
        },
        0,
      );

      expect(step0.stateAfterStep.robots['bot-1'].pos).toEqual({ x: 1, y: 1 });
      expect(step0.stateAfterStep.robots['bot-2'].pos).toEqual({ x: 3, y: 1 });
      expect(step0.stateAfterStep.robots['bot-3'].pos).toEqual({ x: 3, y: 3 });
      expect(step0.stateAfterStep.robots['bot-4'].pos).toEqual({ x: 1, y: 3 });
      for (const id of SEAT_IDS) {
        expect(step0.events[id].blocked).toBe(false);
        expect(step0.events[id].blockReason).toBeUndefined();
      }

      const step1 = resolveStep(
        step0.stateAfterStep,
        {
          'bot-1': 'TURN_LEFT',
          'bot-2': 'TURN_RIGHT',
          'bot-3': 'WAIT',
          'bot-4': 'TURN_LEFT',
        },
        1,
      );

      expect(step1.stateAfterStep.robots['bot-1']).toMatchObject({
        pos: { x: 1, y: 1 },
        facing: 'W',
      });
      expect(step1.stateAfterStep.robots['bot-2']).toMatchObject({
        pos: { x: 3, y: 1 },
        facing: 'S',
      });
      expect(step1.stateAfterStep.robots['bot-3']).toMatchObject({
        pos: { x: 3, y: 3 },
        facing: 'S',
      });
      expect(step1.stateAfterStep.robots['bot-4']).toMatchObject({
        pos: { x: 1, y: 3 },
        facing: 'S',
      });
      expect(step1.stateAfterStep.turn).toBe(state.turn);
    });
  });

  describe('collision rules', () => {
    it('blocks OUT_OF_BOUNDS on N, E, S, and W edges', () => {
      const state = makeState([
        { id: 'bot-1', x: 2, y: 0, facing: 'N' },
        { id: 'bot-2', x: 4, y: 2, facing: 'E' },
        { id: 'bot-3', x: 2, y: 4, facing: 'S' },
        { id: 'bot-4', x: 0, y: 2, facing: 'W' },
      ]);

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'FORWARD',
          'bot-3': 'FORWARD',
          'bot-4': 'FORWARD',
        },
        0,
      );

      expect(frame.events['bot-1']).toMatchObject({
        from: { x: 2, y: 0 },
        to: { x: 2, y: 0 },
        blocked: true,
        blockReason: 'OUT_OF_BOUNDS',
      });
      expect(frame.events['bot-2']).toMatchObject({
        from: { x: 4, y: 2 },
        to: { x: 4, y: 2 },
        blocked: true,
        blockReason: 'OUT_OF_BOUNDS',
      });
      expect(frame.events['bot-3']).toMatchObject({
        from: { x: 2, y: 4 },
        to: { x: 2, y: 4 },
        blocked: true,
        blockReason: 'OUT_OF_BOUNDS',
      });
      expect(frame.events['bot-4']).toMatchObject({
        from: { x: 0, y: 2 },
        to: { x: 0, y: 2 },
        blocked: true,
        blockReason: 'OUT_OF_BOUNDS',
      });
    });

    it('blocks moving robot with OCCUPIED when targeting a stationary robot', () => {
      const state = makeState([
        { id: 'bot-1', x: 1, y: 2, facing: 'E' },
        { id: 'bot-2', x: 2, y: 2, facing: 'N' },
        { id: 'bot-3', x: 2, y: 3, facing: 'N' },
      ]);

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'WAIT',
          'bot-3': 'TURN_RIGHT',
        },
        0,
      );

      expect(frame.events['bot-1']).toMatchObject({
        from: { x: 1, y: 2 },
        to: { x: 1, y: 2 },
        blocked: true,
        blockReason: 'OCCUPIED',
      });
      expect(frame.events['bot-2'].blocked).toBe(false);
      expect(frame.events['bot-3'].toFacing).toBe('E');
    });

    it('blocks multiple robots targeting the same empty tile with CONTESTED', () => {
      const state = makeState([
        { id: 'bot-1', x: 1, y: 2, facing: 'E' },
        { id: 'bot-2', x: 3, y: 2, facing: 'W' },
        { id: 'bot-3', x: 2, y: 1, facing: 'S' },
      ]);

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'FORWARD',
          'bot-3': 'FORWARD',
        },
        0,
      );

      for (const id of ['bot-1', 'bot-2', 'bot-3']) {
        expect(frame.events[id].blocked).toBe(true);
        expect(frame.events[id].blockReason).toBe('CONTESTED');
        expect(frame.stateAfterStep.robots[id].pos).toEqual(state.robots[id].pos);
      }
    });

    it('blocks two robots attempting a head-on swap with HEAD_ON', () => {
      const state = makeState([
        { id: 'bot-1', x: 1, y: 2, facing: 'E' },
        { id: 'bot-2', x: 2, y: 2, facing: 'W' },
      ]);

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'FORWARD',
        },
        0,
      );

      expect(frame.events['bot-1']).toMatchObject({
        from: { x: 1, y: 2 },
        to: { x: 1, y: 2 },
        blocked: true,
        blockReason: 'HEAD_ON',
      });
      expect(frame.events['bot-2']).toMatchObject({
        from: { x: 2, y: 2 },
        to: { x: 2, y: 2 },
        blocked: true,
        blockReason: 'HEAD_ON',
      });
    });

    it('advances a follow-the-leader train cleanly in the same step', () => {
      const state = makeState([
        { id: 'bot-1', x: 1, y: 2, facing: 'E' },
        { id: 'bot-2', x: 2, y: 2, facing: 'E' },
        { id: 'bot-3', x: 3, y: 2, facing: 'E' },
      ]);

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'FORWARD',
          'bot-3': 'FORWARD',
        },
        0,
      );

      expect(frame.stateAfterStep.robots['bot-1'].pos).toEqual({ x: 2, y: 2 });
      expect(frame.stateAfterStep.robots['bot-2'].pos).toEqual({ x: 3, y: 2 });
      expect(frame.stateAfterStep.robots['bot-3'].pos).toEqual({ x: 4, y: 2 });
      expect(frame.events['bot-1'].blocked).toBe(false);
      expect(frame.events['bot-2'].blocked).toBe(false);
      expect(frame.events['bot-3'].blocked).toBe(false);
    });

    it('cascades blocking down a train when the lead robot is blocked by a wall', () => {
      // Put trailing robots first in seatOrder to verify fixed-point propagation
      const state = makeState(
        [
          { id: 'bot-1', x: 2, y: 0, facing: 'E' },
          { id: 'bot-2', x: 3, y: 0, facing: 'E' },
          { id: 'bot-3', x: 4, y: 0, facing: 'E' },
        ],
        1,
        ['bot-1', 'bot-2', 'bot-3'],
      );

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'FORWARD',
          'bot-3': 'FORWARD',
        },
        0,
      );

      expect(frame.events['bot-3']).toMatchObject({
        blocked: true,
        blockReason: 'OUT_OF_BOUNDS',
        to: { x: 4, y: 0 },
      });
      expect(frame.events['bot-2']).toMatchObject({
        blocked: true,
        blockReason: 'OCCUPIED',
        to: { x: 3, y: 0 },
      });
      expect(frame.events['bot-1']).toMatchObject({
        blocked: true,
        blockReason: 'OCCUPIED',
        to: { x: 2, y: 0 },
      });
    });

    it('allows a 4-robot cycle to rotate simultaneously without collision', () => {
      const state = makeState([
        { id: 'bot-1', x: 1, y: 1, facing: 'E' },
        { id: 'bot-2', x: 2, y: 1, facing: 'S' },
        { id: 'bot-3', x: 2, y: 2, facing: 'W' },
        { id: 'bot-4', x: 1, y: 2, facing: 'N' },
      ]);

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'FORWARD',
          'bot-3': 'FORWARD',
          'bot-4': 'FORWARD',
        },
        0,
      );

      expect(frame.stateAfterStep.robots['bot-1'].pos).toEqual({ x: 2, y: 1 });
      expect(frame.stateAfterStep.robots['bot-2'].pos).toEqual({ x: 2, y: 2 });
      expect(frame.stateAfterStep.robots['bot-3'].pos).toEqual({ x: 1, y: 2 });
      expect(frame.stateAfterStep.robots['bot-4'].pos).toEqual({ x: 1, y: 1 });
    });
  });

  describe('input-order independence and determinism', () => {
    it('produces identical output and hash regardless of shuffled seatOrder or commandsByRobotId key order', () => {
      const stateA = makeState(
        [
          { id: 'bot-1', x: 1, y: 1, facing: 'E' },
          { id: 'bot-2', x: 3, y: 1, facing: 'W' },
          { id: 'bot-3', x: 2, y: 2, facing: 'N' },
          { id: 'bot-4', x: 0, y: 0, facing: 'S' },
        ],
        2,
        ['bot-1', 'bot-2', 'bot-3', 'bot-4'],
      );

      const stateB = makeState(
        [
          { id: 'bot-4', x: 0, y: 0, facing: 'S' },
          { id: 'bot-2', x: 3, y: 1, facing: 'W' },
          { id: 'bot-1', x: 1, y: 1, facing: 'E' },
          { id: 'bot-3', x: 2, y: 2, facing: 'N' },
        ],
        2,
        ['bot-4', 'bot-3', 'bot-2', 'bot-1'],
      );

      const cmdsA: Record<string, CommandQueue> = {
        'bot-1': ['FORWARD', 'TURN_RIGHT', 'FORWARD'],
        'bot-2': ['FORWARD', 'TURN_LEFT', 'WAIT'],
        'bot-3': ['FORWARD', 'FORWARD', 'TURN_RIGHT'],
        'bot-4': ['FORWARD', 'FORWARD', 'TURN_LEFT'],
      };

      const cmdsB: Record<string, CommandQueue> = {
        'bot-4': ['FORWARD', 'FORWARD', 'TURN_LEFT'],
        'bot-3': ['FORWARD', 'FORWARD', 'TURN_RIGHT'],
        'bot-1': ['FORWARD', 'TURN_RIGHT', 'FORWARD'],
        'bot-2': ['FORWARD', 'TURN_LEFT', 'WAIT'],
      };

      expect(hashGameState(stateA)).toBe(hashGameState(stateB));

      const resA = resolveTurn(stateA, cmdsA);
      const resB = resolveTurn(stateB, cmdsB);

      expect(resA.finalHash).toBe(resB.finalHash);
      expect(resA.nextState).toEqual(resB.nextState);
      expect(resA.frames).toEqual(resB.frames);
      expect(resA.nextState.seatOrder).toEqual(['bot-1', 'bot-2', 'bot-3', 'bot-4']);
    });

    it('defaults missing commands to WAIT and increments turn on resolveTurn', () => {
      const state = createInitialState(['bot-1', 'bot-2']);
      const resolution = resolveTurn(state, {
        'bot-1': ['FORWARD', 'FORWARD', 'TURN_RIGHT'],
      });

      expect(resolution.frames[0].stateAfterStep.turn).toBe(1);
      expect(resolution.frames[1].stateAfterStep.turn).toBe(1);
      expect(resolution.frames[2].stateAfterStep.turn).toBe(1);
      expect(resolution.nextState.turn).toBe(2);
      expect(resolution.nextState.robots['bot-1']).toMatchObject({
        pos: { x: 2, y: 0 },
        facing: 'S',
      });
      expect(resolution.nextState.robots['bot-2']).toMatchObject({
        pos: SPAWN_PRESETS['bot-2'].pos,
        facing: SPAWN_PRESETS['bot-2'].facing,
      });
      expect(resolution.finalHash).toMatch(/^[0-9A-F]{8}$/);
      expect(resolution.finalHash).toBe(hashGameState(resolution.nextState));
    });

    it('maintains identical coordinates and hashes across 3 turns on separate cloned clients', () => {
      let clientA: GameState = structuredClone(
        createInitialState(['bot-1', 'bot-2', 'bot-3', 'bot-4']),
      );
      let clientB: GameState = structuredClone(
        createInitialState(['bot-4', 'bot-2', 'bot-1', 'bot-3']),
      );

      expect(hashGameState(clientA)).toBe(hashGameState(clientB));

      const turnScripts: Array<Record<string, CommandQueue>> = [
        {
          'bot-1': ['FORWARD', 'FORWARD', 'TURN_RIGHT'],
          'bot-2': ['FORWARD', 'TURN_RIGHT', 'FORWARD'],
          'bot-3': ['FORWARD', 'FORWARD', 'FORWARD'],
          'bot-4': ['TURN_RIGHT', 'FORWARD', 'FORWARD'],
        },
        {
          'bot-1': ['FORWARD', 'FORWARD', 'TURN_LEFT'],
          'bot-2': ['FORWARD', 'FORWARD', 'WAIT'],
          'bot-3': ['TURN_RIGHT', 'FORWARD', 'FORWARD'],
          'bot-4': ['FORWARD', 'TURN_LEFT', 'FORWARD'],
        },
        {
          'bot-1': ['FORWARD', 'WAIT', 'TURN_RIGHT'],
          'bot-2': ['TURN_LEFT', 'FORWARD', 'FORWARD'],
          'bot-3': ['FORWARD', 'TURN_LEFT', 'FORWARD'],
          'bot-4': ['FORWARD', 'FORWARD', 'TURN_RIGHT'],
        },
      ];

      for (let i = 0; i < turnScripts.length; i += 1) {
        const commandsA = structuredClone(turnScripts[i]);
        const commandsB: Record<string, CommandQueue> = {
          'bot-4': [...turnScripts[i]['bot-4']] as CommandQueue,
          'bot-3': [...turnScripts[i]['bot-3']] as CommandQueue,
          'bot-2': [...turnScripts[i]['bot-2']] as CommandQueue,
          'bot-1': [...turnScripts[i]['bot-1']] as CommandQueue,
        };

        const resA = resolveTurn(clientA, commandsA);
        const resB = resolveTurn(clientB, commandsB);

        expect(resA.finalHash).toBe(resB.finalHash);
        expect(resA.nextState).toEqual(resB.nextState);
        expect(resA.nextState.turn).toBe(i + 2);

        clientA = resA.nextState;
        clientB = resB.nextState;
      }

      // Verify state hash changes when any field changes
      const modified: GameState = {
        ...clientA,
        robots: {
          ...clientA.robots,
          'bot-1': {
            ...clientA.robots['bot-1'],
            facing: rotateDirection(clientA.robots['bot-1'].facing, 'TURN_RIGHT'),
          },
        },
      };
      expect(hashGameState(modified)).not.toBe(hashGameState(clientA));

      // Verify Command type satisfaction
      const allCommands: Command[] = ['FORWARD', 'TURN_LEFT', 'TURN_RIGHT', 'WAIT'];
      expect(allCommands).toHaveLength(4);
    });
  });
});
