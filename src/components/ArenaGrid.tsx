import { SEAT_IDS, type SeatId } from '../engine/simulate';
import type { Direction, GameState, StepFrame } from '../engine/types';
import { getThemePack } from '../themes';

export interface ArenaGridProps {
  state: GameState;
  themeId?: string;
  activeStepFrame?: StepFrame | null;
  animatingStepIndex?: number | null;
  highlightRobotIds?: string[];
  callouts?: string[];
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
  themeId,
  activeStepFrame = null,
  animatingStepIndex = null,
  highlightRobotIds = [],
  callouts = [],
}: ArenaGridProps) {
  const theme = getThemePack(themeId);
  const gridSize = state.board?.gridSize ?? state.config.gridSize ?? 7;
  const coords = Array.from({ length: gridSize }, (_, i) => i);
  const aliveRobots = state.seatOrder
    .map((id) => state.robots[id])
    .filter(
      (robot): robot is NonNullable<typeof robot> =>
        Boolean(robot) && robot.alive,
    );

  const isAnimating =
    animatingStepIndex !== null && animatingStepIndex !== undefined;

  let statusLabel = 'Planning Phase';
  if (isAnimating) {
    statusLabel = `Step ${animatingStepIndex + 1} of ${state.config.registersPerTurn}`;
  } else if (state.matchPhase === 'LOBBY') {
    statusLabel = 'Lobby Preview';
  } else if (state.matchPhase === 'ROUND_OVER') {
    statusLabel = `Round ${state.round} Complete`;
  } else if (state.matchPhase === 'MATCH_OVER') {
    statusLabel = 'Match Complete';
  }

  const displayedCallouts =
    activeStepFrame && activeStepFrame.callouts.length > 0
      ? activeStepFrame.callouts
      : callouts;

  const isDenseGrid = gridSize >= 9;

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      {/* Phase / Step Playback Banner */}
      <div className="flex items-center justify-between w-full max-w-[540px] px-1">
        <div
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-bold uppercase tracking-wider border ${
            isAnimating
              ? 'bg-amber-500/15 border-amber-400/50 text-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.25)]'
              : state.matchPhase === 'LOBBY'
                ? 'bg-violet-500/15 border-violet-400/40 text-violet-300'
                : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isAnimating
                ? 'bg-amber-400 animate-ping'
                : state.matchPhase === 'LOBBY'
                  ? 'bg-violet-400'
                  : 'bg-cyan-400'
            }`}
          />
          {statusLabel}
        </div>
        <span className="text-xs font-mono text-slate-400">
          {state.matchPhase === 'LOBBY'
            ? `${state.board.name} · ${gridSize}×${gridSize}`
            : `R${state.round}/${state.config.totalRounds} · T${state.turn} · ${gridSize}×${gridSize}`}
        </span>
      </div>

      {/* Arena Board with Axis Labels */}
      <div
        data-testid="arena-grid"
        className={`w-full max-w-[540px] rounded-2xl p-3 sm:p-4 ${theme.classes.panelBg} border ${theme.classes.panelBorder} shadow-[0_0_32px_rgba(15,23,42,0.85)]`}
      >
        {/* Top X-axis coordinates */}
        <div className="grid grid-cols-[20px_1fr] gap-2 mb-1.5">
          <div />
          <div
            className="grid text-center"
            style={{
              gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
            }}
          >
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

        {/* Left Y-axis coordinates + Dynamic Tile Grid + Robot Layer */}
        <div className="grid grid-cols-[20px_1fr] gap-2">
          <div
            className="grid items-center text-center"
            style={{
              gridTemplateRows: `repeat(${gridSize}, minmax(0, 1fr))`,
            }}
          >
            {coords.map((y) => (
              <span
                key={`y-${y}`}
                className="text-[11px] font-mono font-semibold text-slate-500"
              >
                {y}
              </span>
            ))}
          </div>

          <div
            className={`relative aspect-square w-full rounded-xl overflow-hidden ${theme.classes.gridBg}`}
          >
            {/* Background Tiles */}
            <div
              className="grid w-full h-full"
              style={{
                gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${gridSize}, minmax(0, 1fr))`,
              }}
            >
              {coords.map((y) =>
                coords.map((x) => {
                  const tileType = state.board.tiles[y]?.[x] ?? 'FLOOR';
                  const isPit = tileType === 'PIT';
                  const isChecker = (x + y) % 2 === 1;

                  if (isPit) {
                    return (
                      <div
                        key={`tile-${x}-${y}`}
                        data-tile="PIT"
                        data-coord={`${x},${y}`}
                        className={`relative flex items-center justify-center ${theme.classes.pitTile}`}
                        title={`Pit (${x}, ${y})`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                          className={`w-3/5 h-3/5 ${theme.classes.pitGlyph}`}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2.25}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M12 3L21 19H3L12 3Z" />
                          <path d="M12 9V13" />
                          <circle cx="12" cy="16" r="0.75" fill="currentColor" />
                        </svg>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={`tile-${x}-${y}`}
                      data-tile="FLOOR"
                      data-coord={`${x},${y}`}
                      className={`${theme.classes.floorTile} ${
                        isChecker ? 'brightness-90' : ''
                      }`}
                    />
                  );
                }),
              )}
            </div>

            {/* Alive Robot Tokens Overlay */}
            <div className="absolute inset-0 pointer-events-none">
              {aliveRobots.map((robot) => {
                const event = activeStepFrame?.events[robot.id];
                const isBlocked = Boolean(event?.blocked);
                const isWallSlam = Boolean(event && event.wallSlamDamage > 0);
                const isShoved = Boolean(event?.pushedBy);
                const isHighlighted = highlightRobotIds.includes(robot.id);
                const seatBadge = getSeatBadge(robot.id);
                const rotationDeg = FACING_DEGREES[robot.facing];
                const iconDef = theme.botIcons[robot.iconId] ?? theme.botIcons.visor;

                let eventBadge: { text: string; className: string } | null = null;
                if (isWallSlam && event) {
                  eventBadge = {
                    text: `SLAM -${event.wallSlamDamage}`,
                    className: 'bg-rose-600 text-white',
                  };
                } else if (isShoved) {
                  eventBadge = {
                    text: 'SHOVED',
                    className: 'bg-amber-500 text-slate-950',
                  };
                } else if (isBlocked) {
                  eventBadge = {
                    text: 'BLOCKED',
                    className: 'bg-rose-600 text-white',
                  };
                }

                return (
                  <div
                    key={robot.id}
                    data-robot-id={robot.id}
                    data-pos={`${robot.pos.x},${robot.pos.y}`}
                    data-facing={robot.facing}
                    data-hp={robot.hp}
                    style={{
                      left: `${(robot.pos.x / gridSize) * 100}%`,
                      top: `${(robot.pos.y / gridSize) * 100}%`,
                      width: `${100 / gridSize}%`,
                      height: `${100 / gridSize}%`,
                    }}
                    className={`absolute ${isDenseGrid ? 'p-0.5' : 'p-1 sm:p-1.5'} transition-all duration-500 ease-in-out`}
                  >
                    <div
                      style={{ backgroundColor: robot.color }}
                      className={`relative w-full h-full rounded-xl flex flex-col items-center justify-center shadow-lg transition-all duration-300 ${
                        isBlocked || isWallSlam
                          ? 'ring-4 ring-rose-500 shadow-[0_0_20px_rgba(244,63,94,0.75)] animate-bump'
                          : isHighlighted
                            ? 'ring-2 ring-white shadow-[0_0_16px_rgba(255,255,255,0.45)]'
                            : 'ring-1 ring-white/30'
                      }`}
                    >
                      {/* Seat Badge */}
                      <span
                        className={`absolute top-0.5 left-0.5 font-black tracking-tight text-slate-950/90 bg-white/85 rounded px-1 leading-tight ${
                          isDenseGrid ? 'text-[7px]' : 'text-[9px] sm:text-[10px]'
                        }`}
                      >
                        {seatBadge}
                      </span>

                      {/* Directional Chevron */}
                      <div
                        style={{ transform: `rotate(${rotationDeg}deg)` }}
                        className="absolute inset-0 flex items-start justify-center pt-0.5 transition-transform duration-500 ease-in-out"
                      >
                        <svg
                          viewBox="0 0 16 10"
                          aria-label={`${robot.name} facing ${robot.facing}`}
                          className={`${
                            isDenseGrid ? 'w-2.5 h-2' : 'w-3.5 h-2.5 sm:w-4 sm:h-3'
                          } text-slate-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.7)]`}
                          fill="currentColor"
                        >
                          <path d="M8 0L15 8H11.5L8 4L4.5 8H1L8 0Z" />
                        </svg>
                      </div>

                      {/* Robot SVG Icon */}
                      <svg
                        viewBox={iconDef.viewBox}
                        aria-hidden="true"
                        className={`${
                          isDenseGrid
                            ? 'w-4 h-4'
                            : 'w-5 h-5 sm:w-7 sm:h-7'
                        } text-slate-950/95 drop-shadow-[0_1px_0_rgba(255,255,255,0.45)]`}
                        fill="currentColor"
                      >
                        {iconDef.paths.map((d, idx) => (
                          <path key={`${robot.iconId}-${idx}`} d={d} />
                        ))}
                      </svg>

                      {/* Compact HP Pips along bottom */}
                      <div
                        aria-label={`HP ${robot.hp} of ${robot.maxHp}`}
                        className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 flex items-center gap-0.5 rounded-full bg-slate-950/75 ${
                          isDenseGrid ? 'px-1 py-[1px]' : 'px-1.5 py-0.5'
                        }`}
                      >
                        {Array.from({ length: robot.maxHp }, (_, idx) => (
                          <span
                            key={`hp-${idx}`}
                            className={`rounded-full ${
                              isDenseGrid ? 'w-1 h-1' : 'w-1.5 h-1.5'
                            } ${
                              idx < robot.hp
                                ? 'bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.9)]'
                                : 'bg-slate-600/80'
                            }`}
                          />
                        ))}
                      </div>

                      {/* Step Event Badge */}
                      {eventBadge && (
                        <span
                          className={`absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded px-1 py-0.5 text-[8px] sm:text-[9px] font-black uppercase tracking-wider shadow z-10 ${eventBadge.className}`}
                        >
                          {eventBadge.text}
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

      {/* Battle Callouts Strip */}
      {displayedCallouts.length > 0 && (
        <div
          data-testid="battle-callouts"
          className="w-full max-w-[540px] rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 py-2 flex flex-wrap items-center gap-1.5 shadow-sm"
        >
          {displayedCallouts.map((callout, idx) => (
            <span
              key={`callout-${idx}`}
              className="rounded-md bg-slate-900/90 border border-amber-400/30 px-2 py-0.5 text-xs font-semibold text-amber-200"
            >
              {callout}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
