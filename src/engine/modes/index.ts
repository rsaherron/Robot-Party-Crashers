import type { GameState, KoAwardEvent, Robot, RoundSummary } from '../types';

export interface GameModeDefinition {
  id: string;
  name: string;
  description: string;
  koPoints: number;
  survivalPoints: number;
  checkRoundEnd: (state: GameState) => boolean;
  finalizeRound: (state: GameState, koAwardEvents: KoAwardEvent[]) => GameState;
}

export const DEFAULT_MODE_ID = 'party-brawl';

function countAliveRobots(state: GameState): number {
  let aliveCount = 0;
  for (const id of state.seatOrder) {
    if (state.robots[id]?.alive) {
      aliveCount += 1;
    }
  }
  return aliveCount;
}

function computeMatchWinnerIds(
  robots: Record<string, Robot>,
  seatOrder: string[],
): string[] {
  if (seatOrder.length === 0) {
    return [];
  }

  let maxScore = -Infinity;
  for (const id of seatOrder) {
    const robot = robots[id];
    if (robot && robot.score > maxScore) {
      maxScore = robot.score;
    }
  }

  const topScorers = seatOrder.filter((id) => robots[id]?.score === maxScore);
  let maxKos = -Infinity;
  for (const id of topScorers) {
    const robot = robots[id];
    if (robot && robot.totalKos > maxKos) {
      maxKos = robot.totalKos;
    }
  }

  return topScorers.filter((id) => robots[id]?.totalKos === maxKos);
}

function computeRoundWinnerIds(
  robots: Record<string, Robot>,
  seatOrder: string[],
  survivorIds: string[],
): string[] {
  if (survivorIds.length === 1) {
    return [...survivorIds];
  }

  const pool = survivorIds.length > 1 ? survivorIds : seatOrder;
  if (pool.length === 0) {
    return [];
  }

  let maxRoundKos = -Infinity;
  for (const id of pool) {
    const robot = robots[id];
    if (robot && robot.roundKos > maxRoundKos) {
      maxRoundKos = robot.roundKos;
    }
  }

  const topRoundKillers = pool.filter(
    (id) => robots[id]?.roundKos === maxRoundKos,
  );

  if (survivorIds.length === 0) {
    let maxScore = -Infinity;
    for (const id of topRoundKillers) {
      const robot = robots[id];
      if (robot && robot.score > maxScore) {
        maxScore = robot.score;
      }
    }
    return topRoundKillers.filter((id) => robots[id]?.score === maxScore);
  }

  return topRoundKillers;
}

const partyBrawlMode: GameModeDefinition = {
  id: 'party-brawl',
  name: 'Party Brawl',
  description:
    'Shove rivals into walls and pits for +2 KO points; +1 survival bonus to every bot standing when the round ends.',
  koPoints: 2,
  survivalPoints: 1,

  checkRoundEnd(state: GameState): boolean {
    const aliveCount = countAliveRobots(state);
    if (state.seatOrder.length >= 2 && aliveCount <= 1) {
      return true;
    }
    if (state.seatOrder.length === 1 && aliveCount === 0) {
      return true;
    }
    return state.turn >= state.config.maxTurnsPerRound;
  },

  finalizeRound(state: GameState, koAwardEvents: KoAwardEvent[]): GameState {
    const nextRobots: Record<string, Robot> = {};
    const survivorIds: string[] = [];
    const scoresAfterRound: Record<string, number> = {};

    for (const id of state.seatOrder) {
      const robot = state.robots[id];
      if (!robot) continue;

      const survivalBonus = robot.alive ? this.survivalPoints : 0;
      const nextScore = robot.score + survivalBonus;

      nextRobots[id] = {
        ...robot,
        pos: { x: robot.pos.x, y: robot.pos.y },
        score: nextScore,
      };

      if (robot.alive) {
        survivorIds.push(id);
      }
      scoresAfterRound[id] = nextScore;
    }

    const winnerIds = computeRoundWinnerIds(
      nextRobots,
      state.seatOrder,
      survivorIds,
    );

    const lastRoundSummary: RoundSummary = {
      roundNumber: state.round,
      winnerIds,
      survivorIds,
      koAwardEvents: koAwardEvents.map((ev) => ({ ...ev })),
      scoresAfterRound,
    };

    const isMatchOver = state.round >= state.config.totalRounds;
    const matchPhase = isMatchOver ? 'MATCH_OVER' : 'ROUND_OVER';
    const matchWinnerIds = isMatchOver
      ? computeMatchWinnerIds(nextRobots, state.seatOrder)
      : [];

    return {
      ...state,
      matchPhase,
      robots: nextRobots,
      lastRoundSummary,
      matchWinnerIds,
    };
  },
};

export const GAME_MODES: Record<string, GameModeDefinition> = {
  [DEFAULT_MODE_ID]: partyBrawlMode,
};

export const GAME_MODE_LIST: GameModeDefinition[] = [partyBrawlMode];

/**
 * Looks up a GameModeDefinition by ID, falling back to 'party-brawl'.
 */
export function getGameMode(modeId?: string): GameModeDefinition {
  if (modeId && Object.prototype.hasOwnProperty.call(GAME_MODES, modeId)) {
    return GAME_MODES[modeId];
  }
  return GAME_MODES[DEFAULT_MODE_ID];
}
