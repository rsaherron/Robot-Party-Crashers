import { describe, expect, it } from 'vitest';
import {
  ARENA_LIST,
  ARENA_TEMPLATES,
  DEFAULT_ARENA_ID,
  buildArenaBoard,
  getArenaTemplate,
} from './arenas';
import { DEFAULT_MODE_ID, GAME_MODES, GAME_MODE_LIST, getGameMode } from './modes';
import { createRng, deriveSeed } from './rng';
import {
  BOT_PALETTE,
  BOT_PRESETS,
  SEAT_IDS,
  addRobotToState,
  createDefaultMatchConfig,
  createInitialState,
  hashGameState,
  previewFacing,
  removeRobotFromState,
  resolveStep,
  resolveTurn,
  returnToLobby,
  rotateDirection,
  startMatch,
  startNextRound,
  updateMatchConfig,
  updateRobotProfile,
} from './simulate';
import type { CommandQueue, Direction, GameState, GridPos } from './types';

function makePlayingState(
  robots: Array<{
    id: string;
    x: number;
    y: number;
    facing: Direction;
    hp?: number;
    alive?: boolean;
    score?: number;
    roundKos?: number;
    totalKos?: number;
    lastAttackerId?: string | null;
  }>,
  options?: {
    arenaId?: string;
    round?: number;
    turn?: number;
    totalRounds?: number;
    registersPerTurn?: number;
    maxTurnsPerRound?: number;
    maxHp?: number;
    matchSeed?: number;
    seatOrderOverride?: string[];
  },
): GameState {
  const base = createInitialState([], {
    arenaId: options?.arenaId ?? 'pocket-5x5',
    totalRounds: options?.totalRounds ?? 3,
    registersPerTurn: options?.registersPerTurn ?? 3,
    maxTurnsPerRound: options?.maxTurnsPerRound ?? 6,
    maxHp: options?.maxHp ?? 3,
    matchSeed: options?.matchSeed ?? 1337,
  });

  const robotMap: GameState['robots'] = {};
  const defaultOrder: string[] = [];

  for (const r of robots) {
    const preset = BOT_PRESETS[r.id] ?? {
      name: r.id,
      color: '#ffffff',
      iconId: 'visor' as const,
    };
    const maxHp = base.config.maxHp;
    const alive = r.alive ?? true;
    robotMap[r.id] = {
      id: r.id,
      name: preset.name,
      color: preset.color,
      iconId: preset.iconId,
      pos: { x: r.x, y: r.y },
      facing: r.facing,
      hp: alive ? (r.hp ?? maxHp) : 0,
      maxHp,
      alive,
      score: r.score ?? 0,
      roundKos: r.roundKos ?? 0,
      totalKos: r.totalKos ?? 0,
      lastAttackerId: r.lastAttackerId ?? null,
    };
    defaultOrder.push(r.id);
  }

  return {
    ...base,
    matchPhase: 'PLAYING',
    round: options?.round ?? 1,
    turn: options?.turn ?? 1,
    robots: robotMap,
    seatOrder: options?.seatOrderOverride ?? defaultOrder,
  };
}

describe('Party Brawl deterministic engine', () => {
  describe('seeded RNG & deriveSeed determinism', () => {
    it('deriveSeed produces reproducible 32-bit unsigned integers and diverges on round/salt changes', () => {
      const s1 = deriveSeed(1337, 1, 999);
      const s2 = deriveSeed(1337, 1, 999);
      const s3 = deriveSeed(1337, 2, 999);
      const s4 = deriveSeed(1337, 1, 1000);

      expect(s1).toBe(s2);
      expect(Number.isInteger(s1)).toBe(true);
      expect(s1).toBeGreaterThanOrEqual(0);
      expect(s1).toBeLessThan(0x1_0000_0000);
      expect(s1).not.toBe(s3);
      expect(s1).not.toBe(s4);
    });

    it('createRng produces identical int sequences and shuffles for identical seeds', () => {
      const rngA = createRng(424242);
      const rngB = createRng(424242);

      const seqA = Array.from({ length: 10 }, () => rngA.nextInt(100));
      const seqB = Array.from({ length: 10 }, () => rngB.nextInt(100));
      expect(seqA).toEqual(seqB);

      const items = [0, 1, 2, 3, 4, 5, 6, 7];
      expect(rngA.shuffle(items)).toEqual(rngB.shuffle(items));
    });

    it('createRng.nextInt handles edge bounds safely', () => {
      const rng = createRng(99);
      expect(rng.nextInt(0)).toBe(0);
      expect(rng.nextInt(-5)).toBe(0);
      for (let i = 0; i < 20; i += 1) {
        const val = rng.nextInt(7);
        expect(val).toBeGreaterThanOrEqual(0);
        expect(val).toBeLessThan(7);
      }
    });
  });

  describe('arena registry and board builder', () => {
    it('registers all 4 arenas in ARENA_TEMPLATES and ARENA_LIST', () => {
      expect(ARENA_LIST.map((a) => a.id)).toEqual([
        'pocket-5x5',
        'compact-7x7',
        'standard-9x9',
        'mega-11x11',
      ]);
      expect(Object.keys(ARENA_TEMPLATES)).toHaveLength(4);
      expect(getArenaTemplate('unknown-id').id).toBe(DEFAULT_ARENA_ID);
      expect(getArenaTemplate().id).toBe('compact-7x7');
    });

    it('validates all 4 arena boards have in-bounds tiles, 8 unique floor spawns, and inward facing', () => {
      const deltas: Record<Direction, GridPos> = {
        N: { x: 0, y: -1 },
        E: { x: 1, y: 0 },
        S: { x: 0, y: 1 },
        W: { x: -1, y: 0 },
      };

      for (const template of ARENA_LIST) {
        const board = buildArenaBoard(template.id);
        expect(board.gridSize).toBe(template.gridSize);
        expect(board.tiles).toHaveLength(template.gridSize);
        expect(board.spawnPoints).toHaveLength(8);

        const seen = new Set<string>();
        for (const sp of board.spawnPoints) {
          expect(sp.pos.x).toBeGreaterThanOrEqual(0);
          expect(sp.pos.x).toBeLessThan(board.gridSize);
          expect(sp.pos.y).toBeGreaterThanOrEqual(0);
          expect(sp.pos.y).toBeLessThan(board.gridSize);

          const isPerimeter =
            sp.pos.x === 0 ||
            sp.pos.x === board.gridSize - 1 ||
            sp.pos.y === 0 ||
            sp.pos.y === board.gridSize - 1;
          expect(isPerimeter).toBe(true);

          // Facing inward: stepping 1 tile forward from spawn stays inside the board
          const stepAhead = {
            x: sp.pos.x + deltas[sp.facing].x,
            y: sp.pos.y + deltas[sp.facing].y,
          };
          expect(stepAhead.x).toBeGreaterThanOrEqual(0);
          expect(stepAhead.x).toBeLessThan(board.gridSize);
          expect(stepAhead.y).toBeGreaterThanOrEqual(0);
          expect(stepAhead.y).toBeLessThan(board.gridSize);

          // Spawn is strictly on FLOOR (never PIT) and unique
          expect(board.tiles[sp.pos.y][sp.pos.x]).toBe('FLOOR');
          const key = `${sp.pos.x},${sp.pos.y}`;
          expect(seen.has(key)).toBe(false);
          seen.add(key);
        }

        // Pits match template
        for (const pit of template.pitCoords) {
          expect(board.tiles[pit.y][pit.x]).toBe('PIT');
        }
      }
    });
  });

  describe('game mode registry and bot presets', () => {
    it('registers party-brawl mode and falls back safely in getGameMode', () => {
      expect(DEFAULT_MODE_ID).toBe('party-brawl');
      expect(GAME_MODE_LIST).toHaveLength(1);
      expect(GAME_MODES['party-brawl'].koPoints).toBe(2);
      expect(GAME_MODES['party-brawl'].survivalPoints).toBe(1);
      expect(getGameMode('nonexistent').id).toBe('party-brawl');
    });

    it('defines 8 unique seats, palette colors, names, and iconIds', () => {
      expect(SEAT_IDS).toHaveLength(8);
      expect(BOT_PALETTE).toHaveLength(8);
      expect(new Set(BOT_PALETTE).size).toBe(8);

      const names = new Set<string>();
      const icons = new Set<string>();
      for (const seatId of SEAT_IDS) {
        const preset = BOT_PRESETS[seatId];
        expect(preset).toBeDefined();
        names.add(preset.name);
        icons.add(preset.iconId);
      }
      expect(names.size).toBe(8);
      expect(icons.size).toBe(8);
    });
  });

  describe('lobby initialization, seat management, profiles, and config updates', () => {
    it('createInitialState starts in LOBBY round 1 turn 1 with default 7x7 Party Pit config', () => {
      const cfg = createDefaultMatchConfig();
      expect(cfg.arenaId).toBe('compact-7x7');
      expect(cfg.gridSize).toBe(7);
      expect(cfg.totalRounds).toBe(3);
      expect(cfg.registersPerTurn).toBe(3);

      const state = createInitialState(['bot-4', 'bot-1', 'bot-8', 'bot-1', 'unknown']);
      expect(state.matchPhase).toBe('LOBBY');
      expect(state.round).toBe(1);
      expect(state.turn).toBe(1);
      expect(state.seatOrder).toEqual(['bot-1', 'bot-4', 'bot-8']);
      expect(state.robots['bot-1'].alive).toBe(true);
      expect(state.robots['bot-1'].hp).toBe(3);
      expect(state.robots['bot-8'].name).toBe('Cyan');
    });

    it('addRobotToState spawns late-joiners during PLAYING as dead spectators and ignores duplicates/unknowns', () => {
      const lobby = createInitialState(['bot-1', 'bot-2']);
      expect(addRobotToState(lobby, 'bot-1')).toBe(lobby);
      expect(addRobotToState(lobby, 'bot-99')).toBe(lobby);

      const playing = startMatch(lobby, 777);
      const withLateJoiner = addRobotToState(playing, 'bot-3', {
        name: 'Late Bot',
        iconId: 'star',
      });

      expect(withLateJoiner.robots['bot-3'].alive).toBe(false);
      expect(withLateJoiner.robots['bot-3'].hp).toBe(0);
      expect(withLateJoiner.robots['bot-3'].name).toBe('Late Bot');
      expect(withLateJoiner.robots['bot-3'].iconId).toBe('star');

      const nextRound = startNextRound(withLateJoiner);
      expect(nextRound.robots['bot-3'].alive).toBe(true);
      expect(nextRound.robots['bot-3'].hp).toBe(nextRound.config.maxHp);
    });

    it('removeRobotFromState removes robot immutably', () => {
      const state = createInitialState(['bot-1', 'bot-2']);
      const removed = removeRobotFromState(state, 'bot-1');
      expect(removed.seatOrder).toEqual(['bot-2']);
      expect(removed.robots['bot-1']).toBeUndefined();
      expect(state.robots['bot-1']).toBeDefined();
      expect(removeRobotFromState(removed, 'bot-1')).toBe(removed);
    });

    it('updateRobotProfile trims and clamps name 1..16 chars and validates color/iconId', () => {
      const state = createInitialState(['bot-1']);
      const updated = updateRobotProfile(state, 'bot-1', {
        name: '   SuperMegaLongRobotName123   ',
        color: '#abcdef',
        iconId: 'crown',
      });
      expect(updated.robots['bot-1'].name).toBe('SuperMegaLongRob');
      expect(updated.robots['bot-1'].name.length).toBe(16);
      expect(updated.robots['bot-1'].color).toBe('#abcdef');
      expect(updated.robots['bot-1'].iconId).toBe('crown');

      const rejectedInvalid = updateRobotProfile(updated, 'bot-1', {
        name: '   ',
        color: 'not-a-hex',
      });
      expect(rejectedInvalid.robots['bot-1'].name).toBe('SuperMegaLongRob');
      expect(rejectedInvalid.robots['bot-1'].color).toBe('#abcdef');
    });

    it('updateMatchConfig clamps values, syncs gridSize, rebuilds board, and repositions lobby bots', () => {
      const state = createInitialState(['bot-1', 'bot-2', 'bot-3', 'bot-4'], {
        arenaId: 'mega-11x11',
      });
      const updated = updateMatchConfig(state, {
        arenaId: 'pocket-5x5',
        totalRounds: 99,
        registersPerTurn: 1,
        maxTurnsPerRound: 99,
        maxHp: 10,
        turnTimerSeconds: -10,
      });

      expect(updated.config.arenaId).toBe('pocket-5x5');
      expect(updated.config.gridSize).toBe(5);
      expect(updated.board.gridSize).toBe(5);
      expect(updated.config.totalRounds).toBe(5);
      expect(updated.config.registersPerTurn).toBe(3);
      expect(updated.config.maxTurnsPerRound).toBe(12);
      expect(updated.config.maxHp).toBe(5);
      expect(updated.config.turnTimerSeconds).toBe(0);

      for (const id of updated.seatOrder) {
        const bot = updated.robots[id];
        expect(bot.pos.x).toBeGreaterThanOrEqual(0);
        expect(bot.pos.x).toBeLessThan(5);
        expect(bot.pos.y).toBeGreaterThanOrEqual(0);
        expect(bot.pos.y).toBeLessThan(5);
        expect(bot.hp).toBe(5);
        expect(bot.maxHp).toBe(5);
      }
    });
  });

  describe('movement & rotations across 3, 4, and 5 register configs', () => {
    it('rotateDirection and previewFacing compute exact cardinal orientations', () => {
      expect(rotateDirection('N', 'TURN_RIGHT')).toBe('E');
      expect(rotateDirection('E', 'TURN_RIGHT')).toBe('S');
      expect(rotateDirection('S', 'TURN_RIGHT')).toBe('W');
      expect(rotateDirection('W', 'TURN_RIGHT')).toBe('N');
      expect(rotateDirection('N', 'TURN_LEFT')).toBe('W');
      expect(previewFacing('N', ['FORWARD', 'TURN_RIGHT', 'WAIT'])).toBe('E');
      expect(previewFacing('W', ['TURN_LEFT', 'TURN_LEFT', 'FORWARD'])).toBe('E');
    });

    it('resolves movement across 3, 4, and 5 register configs', () => {
      for (const regCount of [3, 4, 5]) {
        const state = makePlayingState(
          [
            { id: 'bot-1', x: 0, y: 0, facing: 'E' },
            { id: 'bot-2', x: 10, y: 10, facing: 'W' },
          ],
          { arenaId: 'mega-11x11', registersPerTurn: regCount },
        );

        const queue = Array.from({ length: regCount }, () => 'FORWARD' as const);
        const res = resolveTurn(state, { 'bot-1': queue });
        expect(res.frames).toHaveLength(regCount);
        expect(res.nextState.robots['bot-1'].pos).toEqual({ x: regCount, y: 0 });
        expect(res.nextState.robots['bot-2'].pos).toEqual({ x: 10, y: 10 });
      }
    });

    it('advances follow-the-leader trains and 4-bot cycles cleanly without shoves', () => {
      const cycleState = makePlayingState([
        { id: 'bot-1', x: 1, y: 1, facing: 'E' },
        { id: 'bot-2', x: 2, y: 1, facing: 'S' },
        { id: 'bot-3', x: 2, y: 2, facing: 'W' },
        { id: 'bot-4', x: 1, y: 2, facing: 'N' },
      ], { arenaId: 'compact-7x7' });

      const frame = resolveStep(
        cycleState,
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
      for (const id of ['bot-1', 'bot-2', 'bot-3', 'bot-4']) {
        expect(frame.events[id].pushedBy).toBeNull();
        expect(frame.events[id].pushedRobotIds).toEqual([]);
      }
    });
  });

  describe('non-damaging bounces (wall walk, head-on, contested empty tile)', () => {
    it('voluntary wall walk stops with OUT_OF_BOUNDS, 0 damage, and blocked sfx', () => {
      const state = makePlayingState([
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

      expect(frame.sfxCues).toContain('blocked');
      for (const id of ['bot-1', 'bot-2', 'bot-3', 'bot-4']) {
        expect(frame.events[id].blocked).toBe(true);
        expect(frame.events[id].blockReason).toBe('OUT_OF_BOUNDS');
        expect(frame.events[id].wallSlamDamage).toBe(0);
        expect(frame.stateAfterStep.robots[id].hp).toBe(3);
      }
    });

    it('head-on swap bounces both bots with HEAD_ON and 0 damage', () => {
      const state = makePlayingState([
        { id: 'bot-1', x: 1, y: 1, facing: 'E' },
        { id: 'bot-2', x: 2, y: 1, facing: 'W' },
      ]);

      const frame = resolveStep(
        state,
        { 'bot-1': 'FORWARD', 'bot-2': 'FORWARD' },
        0,
      );

      expect(frame.events['bot-1'].blockReason).toBe('HEAD_ON');
      expect(frame.events['bot-2'].blockReason).toBe('HEAD_ON');
      expect(frame.stateAfterStep.robots['bot-1'].pos).toEqual({ x: 1, y: 1 });
      expect(frame.stateAfterStep.robots['bot-2'].pos).toEqual({ x: 2, y: 1 });
      expect(frame.stateAfterStep.robots['bot-1'].hp).toBe(3);
      expect(frame.stateAfterStep.robots['bot-2'].hp).toBe(3);
      expect(frame.sfxCues).toContain('blocked');
    });

    it('contested empty tile bounces all movers with CONTESTED and 0 damage', () => {
      const state = makePlayingState([
        { id: 'bot-1', x: 0, y: 1, facing: 'E' },
        { id: 'bot-2', x: 2, y: 1, facing: 'W' },
        { id: 'bot-3', x: 1, y: 0, facing: 'S' },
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
        expect(frame.stateAfterStep.robots[id].hp).toBe(3);
      }
      expect(frame.sfxCues).toContain('blocked');
    });
  });

  describe('chain-shoves and contested push tie-breaking', () => {
    it('single shove pushes stationary bot 1 tile and attributes lastAttackerId', () => {
      const state = makePlayingState([
        { id: 'bot-1', x: 1, y: 1, facing: 'E' },
        { id: 'bot-2', x: 2, y: 1, facing: 'N' },
      ]);

      const frame = resolveStep(
        state,
        { 'bot-1': 'FORWARD', 'bot-2': 'TURN_LEFT' },
        0,
      );

      expect(frame.stateAfterStep.robots['bot-1'].pos).toEqual({ x: 2, y: 1 });
      expect(frame.stateAfterStep.robots['bot-2'].pos).toEqual({ x: 3, y: 1 });
      expect(frame.stateAfterStep.robots['bot-2'].facing).toBe('W');
      expect(frame.stateAfterStep.robots['bot-2'].lastAttackerId).toBe('bot-1');
      expect(frame.events['bot-1'].pushedRobotIds).toEqual(['bot-2']);
      expect(frame.events['bot-2'].pushedBy).toBe('bot-1');
      expect(frame.sfxCues).toContain('shove');
      expect(frame.sfxCues).toContain('turn');
    });

    it('3-bot chain shove pushes entire line 1 tile and tags lastAttackerId on all pushed bots', () => {
      const state = makePlayingState([
        { id: 'bot-1', x: 0, y: 1, facing: 'E' },
        { id: 'bot-2', x: 1, y: 1, facing: 'S' },
        { id: 'bot-3', x: 2, y: 1, facing: 'N' },
        { id: 'bot-4', x: 3, y: 1, facing: 'W' },
      ]);

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'WAIT',
          'bot-3': 'WAIT',
          'bot-4': 'WAIT',
        },
        0,
      );

      expect(frame.stateAfterStep.robots['bot-1'].pos).toEqual({ x: 1, y: 1 });
      expect(frame.stateAfterStep.robots['bot-2'].pos).toEqual({ x: 2, y: 1 });
      expect(frame.stateAfterStep.robots['bot-3'].pos).toEqual({ x: 3, y: 1 });
      expect(frame.stateAfterStep.robots['bot-4'].pos).toEqual({ x: 4, y: 1 });
      expect(frame.events['bot-1'].pushedRobotIds).toEqual([
        'bot-2',
        'bot-3',
        'bot-4',
      ]);
      for (const victim of ['bot-2', 'bot-3', 'bot-4']) {
        expect(frame.events[victim].pushedBy).toBe('bot-1');
        expect(frame.stateAfterStep.robots[victim].lastAttackerId).toBe('bot-1');
      }
    });

    it('resolves overlapping/contested push chains deterministically via seeded tie-break', () => {
      const makeContestedPushState = (order: string[]) =>
        makePlayingState(
          [
            { id: 'bot-1', x: 0, y: 1, facing: 'E' },
            { id: 'bot-2', x: 1, y: 0, facing: 'S' },
            { id: 'bot-3', x: 1, y: 1, facing: 'N' },
          ],
          { matchSeed: 2026, round: 1, turn: 2, seatOrderOverride: order },
        );

      const cmds = {
        'bot-1': 'FORWARD' as const,
        'bot-2': 'FORWARD' as const,
        'bot-3': 'WAIT' as const,
      };

      const frameA = resolveStep(makeContestedPushState(['bot-1', 'bot-2', 'bot-3']), cmds, 0);
      const frameB = resolveStep(makeContestedPushState(['bot-3', 'bot-2', 'bot-1']), cmds, 0);

      expect(hashGameState(frameA.stateAfterStep)).toBe(
        hashGameState(frameB.stateAfterStep),
      );
      expect(frameA.events['bot-3'].pushedBy).not.toBeNull();
      expect(frameA.stateAfterStep.robots['bot-3'].lastAttackerId).toBe(
        frameA.events['bot-3'].pushedBy,
      );
      // No two alive bots overlap the same tile
      const positions = new Set(
        Object.values(frameA.stateAfterStep.robots).map((r) => `${r.pos.x},${r.pos.y}`),
      );
      expect(positions.size).toBe(3);
    });
  });

  describe('wall slam damage and wall slam KO', () => {
    it('wall slam deals 1 HP damage to pinned bot, sets WALL_SLAM on pusher, and emits wall-slam sfx', () => {
      const state = makePlayingState([
        { id: 'bot-1', x: 3, y: 1, facing: 'E' },
        { id: 'bot-2', x: 4, y: 1, facing: 'W', hp: 3 },
      ]);

      const frame = resolveStep(
        state,
        { 'bot-1': 'FORWARD', 'bot-2': 'WAIT' },
        0,
      );

      expect(frame.events['bot-1'].blocked).toBe(true);
      expect(frame.events['bot-1'].blockReason).toBe('WALL_SLAM');
      expect(frame.events['bot-2'].wallSlamDamage).toBe(1);
      expect(frame.stateAfterStep.robots['bot-1'].pos).toEqual({ x: 3, y: 1 });
      expect(frame.stateAfterStep.robots['bot-2'].pos).toEqual({ x: 4, y: 1 });
      expect(frame.stateAfterStep.robots['bot-2'].hp).toBe(2);
      expect(frame.stateAfterStep.robots['bot-2'].alive).toBe(true);
      expect(frame.stateAfterStep.robots['bot-2'].lastAttackerId).toBe('bot-1');
      expect(frame.sfxCues).toContain('wall-slam');
    });

    it('wall slam reducing pinned bot HP to 0 eliminates it and awards +2 pts & +1 KO to pusher', () => {
      const state = makePlayingState([
        { id: 'bot-1', x: 2, y: 1, facing: 'E' },
        { id: 'bot-2', x: 3, y: 1, facing: 'N' },
        { id: 'bot-3', x: 4, y: 1, facing: 'S', hp: 1 },
      ]);

      const frame = resolveStep(
        state,
        { 'bot-1': 'FORWARD', 'bot-2': 'WAIT', 'bot-3': 'WAIT' },
        0,
      );

      expect(frame.events['bot-1'].blockReason).toBe('WALL_SLAM');
      expect(frame.events['bot-3'].wallSlamDamage).toBe(1);
      expect(frame.events['bot-3'].eliminated).toBe(true);
      expect(frame.events['bot-3'].killerId).toBe('bot-1');
      expect(frame.stateAfterStep.robots['bot-3'].alive).toBe(false);
      expect(frame.stateAfterStep.robots['bot-3'].hp).toBe(0);
      expect(frame.stateAfterStep.robots['bot-1'].score).toBe(2);
      expect(frame.stateAfterStep.robots['bot-1'].roundKos).toBe(1);
      expect(frame.stateAfterStep.robots['bot-1'].totalKos).toBe(1);
      expect(frame.sfxCues).toContain('wall-slam');
      expect(frame.sfxCues).toContain('ko');
    });

    it('trailing mover behind a wall-slamming pusher does not deal double wall-slam damage', () => {
      const state = makePlayingState([
        { id: 'bot-1', x: 2, y: 1, facing: 'E' },
        { id: 'bot-2', x: 3, y: 1, facing: 'E' },
        { id: 'bot-3', x: 4, y: 1, facing: 'W', hp: 3 },
      ]);

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'FORWARD',
          'bot-3': 'WAIT',
        },
        0,
      );

      expect(frame.stateAfterStep.robots['bot-3'].hp).toBe(2);
      expect(frame.events['bot-2'].blockReason).toBe('WALL_SLAM');
      expect(frame.events['bot-1'].blocked).toBe(true);
    });
  });

  describe('pit hazards and KO attribution', () => {
    it('walking into a pit with no attacker is a self-destruct with 0 killer points', () => {
      const state = makePlayingState([
        { id: 'bot-1', x: 1, y: 2, facing: 'E' },
        { id: 'bot-2', x: 0, y: 0, facing: 'E' },
      ]);

      const frame = resolveStep(
        state,
        { 'bot-1': 'FORWARD', 'bot-2': 'WAIT' },
        0,
      );

      expect(frame.events['bot-1'].fellInPit).toBe(true);
      expect(frame.events['bot-1'].eliminated).toBe(true);
      expect(frame.events['bot-1'].killerId).toBeNull();
      expect(frame.stateAfterStep.robots['bot-1'].alive).toBe(false);
      expect(frame.stateAfterStep.robots['bot-1'].hp).toBe(0);
      expect(frame.stateAfterStep.robots['bot-2'].score).toBe(0);
      expect(frame.sfxCues).toContain('pit-fall');
      expect(frame.sfxCues).toContain('ko');
    });

    it('shoving a rival into a pit awards +2 pts and +1 KO to the pusher', () => {
      // Pocket 5x5 has pit at (2, 2)
      const state = makePlayingState([
        { id: 'bot-1', x: 0, y: 2, facing: 'E' },
        { id: 'bot-2', x: 1, y: 2, facing: 'N' },
        { id: 'bot-3', x: 4, y: 4, facing: 'N' },
      ]);

      const frame = resolveStep(
        state,
        { 'bot-1': 'FORWARD', 'bot-2': 'WAIT', 'bot-3': 'WAIT' },
        0,
      );

      expect(frame.events['bot-2'].pushedBy).toBe('bot-1');
      expect(frame.events['bot-2'].fellInPit).toBe(true);
      expect(frame.events['bot-2'].eliminated).toBe(true);
      expect(frame.events['bot-2'].killerId).toBe('bot-1');
      expect(frame.stateAfterStep.robots['bot-2'].alive).toBe(false);
      expect(frame.stateAfterStep.robots['bot-1'].score).toBe(2);
      expect(frame.stateAfterStep.robots['bot-1'].roundKos).toBe(1);
      expect(frame.stateAfterStep.robots['bot-1'].totalKos).toBe(1);
      expect(frame.sfxCues).toContain('shove');
      expect(frame.sfxCues).toContain('pit-fall');
      expect(frame.sfxCues).toContain('ko');
    });
  });

  describe('dead robots', () => {
    it('dead robots never move, rotate, block tiles, or get shoved', () => {
      const state = makePlayingState([
        { id: 'bot-1', x: 0, y: 1, facing: 'E' },
        { id: 'bot-2', x: 1, y: 1, facing: 'N', alive: false },
        { id: 'bot-3', x: 4, y: 4, facing: 'W' },
      ]);

      const frame = resolveStep(
        state,
        {
          'bot-1': 'FORWARD',
          'bot-2': 'FORWARD',
          'bot-3': 'WAIT',
        },
        0,
      );

      expect(frame.stateAfterStep.robots['bot-1'].pos).toEqual({ x: 1, y: 1 });
      expect(frame.events['bot-1'].blocked).toBe(false);
      expect(frame.events['bot-1'].pushedRobotIds).toEqual([]);
      expect(frame.stateAfterStep.robots['bot-2'].pos).toEqual({ x: 1, y: 1 });
      expect(frame.stateAfterStep.robots['bot-2'].alive).toBe(false);
      expect(frame.events['bot-2'].pushedBy).toBeNull();
    });
  });

  describe('round end, best-of-3 match progression, and multi-client determinism', () => {
    it('mid-turn elimination ends round cleanly and awards +1 survival bonus to survivor', () => {
      // Pit at (2,2). Bot-1 shoves Bot-2 into pit on step 0 of a 3-register turn!
      const state = makePlayingState([
        { id: 'bot-1', x: 0, y: 2, facing: 'E' },
        { id: 'bot-2', x: 1, y: 2, facing: 'N' },
      ]);

      const res = resolveTurn(state, {
        'bot-1': ['FORWARD', 'FORWARD', 'FORWARD'],
        'bot-2': ['WAIT', 'WAIT', 'WAIT'],
      });

      expect(res.roundEnded).toBe(true);
      expect(res.matchEnded).toBe(false);
      // Stopped right after step 0 instead of executing steps 1 & 2
      expect(res.frames).toHaveLength(1);
      expect(res.nextState.matchPhase).toBe('ROUND_OVER');
      // Bot-1 gets +2 KO + 1 survival = 3 pts
      expect(res.nextState.robots['bot-1'].score).toBe(3);
      expect(res.nextState.robots['bot-2'].score).toBe(0);
      expect(res.nextState.lastRoundSummary).toEqual({
        roundNumber: 1,
        winnerIds: ['bot-1'],
        survivorIds: ['bot-1'],
        koAwardEvents: [{ victimId: 'bot-2', killerId: 'bot-1', reason: 'PIT' }],
        scoresAfterRound: { 'bot-1': 3, 'bot-2': 0 },
      });
    });

    it('turn limit (maxTurnsPerRound) waits for all steps on final turn and awards +1 survival bonus', () => {
      const state = makePlayingState(
        [
          { id: 'bot-1', x: 0, y: 0, facing: 'E' },
          { id: 'bot-2', x: 4, y: 4, facing: 'W' },
        ],
        { turn: 6, maxTurnsPerRound: 6, registersPerTurn: 3 },
      );

      const res = resolveTurn(state, {
        'bot-1': ['FORWARD', 'FORWARD', 'FORWARD'],
        'bot-2': ['FORWARD', 'WAIT', 'WAIT'],
      });

      expect(res.frames).toHaveLength(3);
      expect(res.roundEnded).toBe(true);
      expect(res.nextState.matchPhase).toBe('ROUND_OVER');
      expect(res.nextState.robots['bot-1'].pos).toEqual({ x: 3, y: 0 });
      expect(res.nextState.robots['bot-2'].pos).toEqual({ x: 3, y: 4 });
      expect(res.nextState.robots['bot-1'].score).toBe(1);
      expect(res.nextState.robots['bot-2'].score).toBe(1);
      expect(res.nextState.lastRoundSummary?.survivorIds).toEqual(['bot-1', 'bot-2']);
      expect(res.nextState.lastRoundSummary?.winnerIds).toEqual(['bot-1', 'bot-2']);
    });

    it('Best-of-3 match progression preserves scores, tie-breaks matchWinnerIds by totalKos, and returnToLobby resets', () => {
      let state = createInitialState(['bot-1', 'bot-2'], {
        arenaId: 'pocket-5x5',
        totalRounds: 3,
        maxTurnsPerRound: 3,
      });
      state = updateRobotProfile(state, 'bot-1', { name: 'Crasher' });
      state = startMatch(state, 555);
      expect(state.matchPhase).toBe('PLAYING');
      expect(state.round).toBe(1);

      // Simulate Round 1 ending with bot-1 having 1 KO (2 pts) + survival (1 pt) = 3 pts, bot-2 = 0
      state = {
        ...state,
        turn: 3,
        robots: {
          ...state.robots,
          'bot-1': { ...state.robots['bot-1'], pos: { x: 0, y: 0 }, facing: 'E', score: 2, roundKos: 1, totalKos: 1 },
          'bot-2': { ...state.robots['bot-2'], pos: { x: 4, y: 4 }, facing: 'W', alive: false, hp: 0, score: 0 },
        },
      };
      const r1End = resolveTurn(state, {
        'bot-1': ['WAIT', 'WAIT', 'WAIT'],
        'bot-2': ['WAIT', 'WAIT', 'WAIT'],
      });
      expect(r1End.nextState.matchPhase).toBe('ROUND_OVER');
      expect(r1End.nextState.robots['bot-1'].score).toBe(3);

      // Start Round 2 -> preserves score & totalKos, resets roundKos & HP & respawns fresh
      let r2 = startNextRound(r1End.nextState);
      expect(r2.matchPhase).toBe('PLAYING');
      expect(r2.round).toBe(2);
      expect(r2.turn).toBe(1);
      expect(r2.robots['bot-1'].score).toBe(3);
      expect(r2.robots['bot-1'].roundKos).toBe(0);
      expect(r2.robots['bot-1'].totalKos).toBe(1);
      expect(r2.robots['bot-2'].alive).toBe(true);
      expect(r2.robots['bot-2'].hp).toBe(3);

      // Force tied score 4-4 at end of Round 3, with bot-2 having more totalKos (2 vs 1)
      r2 = {
        ...r2,
        round: 3,
        turn: 3,
        robots: {
          ...r2.robots,
          'bot-1': { ...r2.robots['bot-1'], pos: { x: 0, y: 0 }, facing: 'E', score: 3, totalKos: 1, alive: true, hp: 3 },
          'bot-2': { ...r2.robots['bot-2'], pos: { x: 4, y: 4 }, facing: 'W', score: 3, totalKos: 2, alive: true, hp: 3 },
        },
      };
      const r3End = resolveTurn(r2, {
        'bot-1': ['WAIT', 'WAIT', 'WAIT'],
        'bot-2': ['WAIT', 'WAIT', 'WAIT'],
      });
      expect(r3End.roundEnded).toBe(true);
      expect(r3End.matchEnded).toBe(true);
      expect(r3End.nextState.matchPhase).toBe('MATCH_OVER');
      // Both reached score 4, tie-broken by totalKos (bot-2 has 2 vs bot-1's 1)
      expect(r3End.nextState.matchWinnerIds).toEqual(['bot-2']);

      // Return to lobby preserves custom profile and resets scores/round/turn
      const lobby = returnToLobby(r3End.nextState);
      expect(lobby.matchPhase).toBe('LOBBY');
      expect(lobby.round).toBe(1);
      expect(lobby.turn).toBe(1);
      expect(lobby.robots['bot-1'].name).toBe('Crasher');
      expect(lobby.robots['bot-1'].score).toBe(0);
      expect(lobby.robots['bot-1'].totalKos).toBe(0);
      expect(lobby.matchWinnerIds).toEqual([]);
    });

    it('multi-client determinism produces identical finalHash across independent clients regardless of key order', () => {
      const clientAInit = startMatch(
        createInitialState(['bot-1', 'bot-2', 'bot-3', 'bot-4'], {
          arenaId: 'compact-7x7',
          registersPerTurn: 4,
        }),
        9001,
      );
      const clientBInit = startMatch(
        createInitialState(['bot-4', 'bot-3', 'bot-2', 'bot-1'], {
          arenaId: 'compact-7x7',
          registersPerTurn: 4,
        }),
        9001,
      );

      expect(hashGameState(clientAInit)).toBe(hashGameState(clientBInit));

      let stateA = structuredClone(clientAInit);
      let stateB = structuredClone(clientBInit);

      const turns: Array<Record<string, CommandQueue>> = [
        {
          'bot-1': ['FORWARD', 'FORWARD', 'TURN_RIGHT', 'FORWARD'],
          'bot-2': ['FORWARD', 'TURN_LEFT', 'FORWARD', 'WAIT'],
          'bot-3': ['TURN_RIGHT', 'FORWARD', 'FORWARD', 'FORWARD'],
          'bot-4': ['FORWARD', 'FORWARD', 'TURN_LEFT', 'FORWARD'],
        },
        {
          'bot-1': ['FORWARD', 'TURN_LEFT', 'FORWARD', 'FORWARD'],
          'bot-2': ['FORWARD', 'FORWARD', 'TURN_RIGHT', 'FORWARD'],
          'bot-3': ['FORWARD', 'WAIT', 'TURN_LEFT', 'FORWARD'],
          'bot-4': ['TURN_RIGHT', 'FORWARD', 'FORWARD', 'WAIT'],
        },
      ];

      for (const script of turns) {
        const reversedScript: Record<string, CommandQueue> = {
          'bot-4': [...script['bot-4']],
          'bot-3': [...script['bot-3']],
          'bot-2': [...script['bot-2']],
          'bot-1': [...script['bot-1']],
        };

        const resA = resolveTurn(stateA, script);
        const resB = resolveTurn(stateB, reversedScript);

        expect(resA.finalHash).toBe(resB.finalHash);
        expect(resA.finalHash).toMatch(/^[0-9A-F]{8}$/);
        expect(resA.nextState).toEqual(resB.nextState);

        stateA = resA.nextState;
        stateB = resB.nextState;
      }
    });
  });
});
