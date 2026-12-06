import { SEAT_IDS, type SeatId } from '../engine/simulate';
import type { Direction, GameState, StepFrame } from '../engine/types';

export interface ArenaGridProps {
  state: GameState;
  activeStepFrame?: StepFrame | null;
  animatingStepIndex?: 0 | 1 | 2 | null;
  highlightRobotIds?: string[];
}

const FACING_DEGREES: Record<Direction, number> = {
  N: 0,
  E: 90,
  S: 180,
  W: 270,
};

function getSeatBadge(robotId: string): string {
  const index = SEAT_IDS.indexOf(robotId as SeatId);
  return index !== -1 ? `P${index + 1}` : robotId.toUpperCase();
}

export function ArenaGrid({
  state,
  activeStepFrame = null,
  animatingStepIndex = null,
  highlightRobotIds = [],
}: ArenaGridProps) {
  const gridSize = state.gridSize || 5;
  const coords = Array.from({ length: gridSize }, (_, i) => i);
  const robots = state.seatOrder
    .map((id) => state.robots[id])
    .filter((robot): robot is NonNullable<typeof robot> => Boolean(robot));

  const isAnimating =
    animatingStepIndex !== null && animatingStepIndex !== undefined;

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      {/* Phase / Step Playback Banner */}
      <div className="flex items-center justify-between w-full max-w-[480px] px-1">
        <div
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-bold uppercase tracking-wider border ${
            isAnimating
              ? 'bg-amber-500/15 border-amber-400/50 text-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.25)]'
              : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isAnimating ? 'bg-amber-400 animate-ping' : 'bg-cyan-400'
            }`}
          />
          {isAnimating
            ? `Step ${animatingStepIndex + 1} of 3`
            : 'Planning Phase'}
        </div>
        <span className="text-xs font-mono text-slate-400">
          Turn {state.turn} · {gridSize}×{gridSize} Grid
        </span>
      </div>

      {/* Arena Board with Axis Labels */}
      <div
        data-testid="arena-grid"
        className="w-full max-w-[480px] rounded-2xl bg-slate-900/90 border border-slate-700/80 p-3 sm:p-4 shadow-[0_0_32px_rgba(15,23,42,0.85)]"
      >
        {/* Top X-axis coordinates */}
        <div className="grid grid-cols-[20px_1fr] gap-2 mb-1.5">
          <div />
          <div className="grid grid-cols-5 text-center">
            {coords.map((x) => (
              <span
                key={`x-${x}`}
                className="text-[11px] font-mono font-semibold text-slate-500"
              >
                {x}
              </span>
            ))}
          </div>
        </div>

        {/* Left Y-axis coordinates + 5x5 Tile Grid + Robot Layer */}
        <div className="grid grid-cols-[20px_1fr] gap-2">
          <div className="grid grid-rows-5 items-center text-center">
            {coords.map((y) => (
              <span
                key={`y-${y}`}
                className="text-[11px] font-mono font-semibold text-slate-500"
              >
                {y}
              </span>
            ))}
          </div>

          <div className="relative aspect-square w-full rounded-xl bg-slate-950/90 border border-slate-800 overflow-hidden">
            {/* Background 5x5 Tiles */}
            <div className="grid grid-cols-5 grid-rows-5 w-full h-full">
              {coords.map((y) =>
                coords.map((x) => {
                  const isChecker = (x + y) % 2 === 1;
                  return (
                    <div
                      key={`tile-${x}-${y}`}
                      className={`border border-slate-800/70 ${
                        isChecker ? 'bg-slate-900/55' : 'bg-slate-950/70'
                      }`}
                    />
                  );
                }),
              )}
            </div>

            {/* Robot Tokens Overlay */}
            <div className="absolute inset-0 pointer-events-none">
              {robots.map((robot) => {
                const event = activeStepFrame?.events[robot.id];
                const isBlocked = Boolean(event?.blocked);
                const isHighlighted = highlightRobotIds.includes(robot.id);
                const seatBadge = getSeatBadge(robot.id);
                const rotationDeg = FACING_DEGREES[robot.facing];

                return (
                  <div
                    key={robot.id}
                    data-robot-id={robot.id}
                    data-pos={`${robot.pos.x},${robot.pos.y}`}
                    data-facing={robot.facing}
                    style={{
                      left: `${(robot.pos.x / gridSize) * 100}%`,
                      top: `${(robot.pos.y / gridSize) * 100}%`,
                      width: `${100 / gridSize}%`,
                      height: `${100 / gridSize}%`,
                    }}
                    className="absolute p-1.5 transition-all duration-500 ease-in-out"
                  >
                    <div
                      style={{ backgroundColor: robot.color }}
                      className={`relative w-full h-full rounded-xl flex items-center justify-center shadow-lg transition-all duration-300 ${
                        isBlocked
                          ? 'ring-4 ring-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.75)] animate-bump'
                          : isHighlighted
                            ? 'ring-2 ring-white shadow-[0_0_16px_rgba(255,255,255,0.45)]'
                            : 'ring-1 ring-white/25'
                      }`}
                    >
                      {/* Seat Badge */}
                      <span className="absolute top-0.5 left-1 text-[9px] sm:text-[10px] font-black tracking-tight text-slate-950/90 bg-white/80 rounded px-1 leading-tight">
                        {seatBadge}
                      </span>

                      {/* Directional Chevron */}
                      <svg
                        viewBox="0 0 24 24"
                        aria-label={`${robot.name} facing ${robot.facing}`}
                        style={{ transform: `rotate(${rotationDeg}deg)` }}
                        className="w-6 h-6 sm:w-8 sm:h-8 text-slate-950 transition-transform duration-500 ease-in-out drop-shadow-sm"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 19V5" />
                        <path d="M5 12l7-7 7 7" />
                      </svg>

                      {/* Blocked Indicator */}
                      {isBlocked && (
                        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded bg-rose-600 px-1 py-0.5 text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-white shadow">
                          BLOCKED
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
