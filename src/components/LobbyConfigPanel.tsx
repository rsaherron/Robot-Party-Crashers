import { ARENA_LIST } from '../engine/arenas';
import type { MatchConfig } from '../engine/types';

export interface LobbyConfigPanelProps {
  config: MatchConfig;
  playerCount: number;
  onUpdateConfig: (partial: Partial<MatchConfig>) => void;
  onStartMatch: () => void;
}

const ROUNDS_OPTIONS = [1, 3, 5] as const;
const REGISTERS_OPTIONS = [3, 4, 5] as const;
const TIMER_OPTIONS = [0, 15, 25, 40] as const;

export function LobbyConfigPanel({
  config,
  playerCount,
  onUpdateConfig,
  onStartMatch,
}: LobbyConfigPanelProps) {
  const canStart = playerCount > 0;

  return (
    <section
      data-testid="lobby-config"
      className="w-full rounded-2xl border border-cyan-500/35 bg-slate-900/90 backdrop-blur-md p-4 sm:p-5 shadow-xl flex flex-col gap-5"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-extrabold tracking-tight text-slate-100">
            Match Setup
          </h2>
          <p className="text-xs text-slate-400">
            Configure arena size, rounds, and pacing before starting.
          </p>
        </div>
        <span className="rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 text-xs font-mono font-bold text-cyan-300">
          {playerCount} {playerCount === 1 ? 'player' : 'players'}
        </span>
      </div>

      {/* Arena Selector */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Arena
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ARENA_LIST.map((arena) => {
            const active = config.arenaId === arena.id;
            return (
              <button
                key={arena.id}
                type="button"
                data-testid={`arena-option-${arena.id}`}
                aria-pressed={active}
                onClick={() => onUpdateConfig({ arenaId: arena.id })}
                className={`rounded-xl border p-3 text-left transition cursor-pointer touch-manipulation ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/15 text-slate-100 shadow-[0_0_16px_rgba(34,211,238,0.2)]'
                    : 'border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="text-sm font-bold">
                  {arena.gridSize}×{arena.gridSize} {arena.name}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                  {arena.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Rounds + Registers + Hurry-Up Timer */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Rounds Selector */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Rounds
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {ROUNDS_OPTIONS.map((n) => {
              const active = config.totalRounds === n;
              return (
                <button
                  key={n}
                  type="button"
                  data-testid={`rounds-option-${n}`}
                  aria-pressed={active}
                  onClick={() => onUpdateConfig({ totalRounds: n })}
                  className={`rounded-lg border py-2 text-xs font-bold transition cursor-pointer touch-manipulation ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>

        {/* Registers Per Turn Selector */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Registers / Turn
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {REGISTERS_OPTIONS.map((n) => {
              const active = config.registersPerTurn === n;
              return (
                <button
                  key={n}
                  type="button"
                  data-testid={`registers-option-${n}`}
                  aria-pressed={active}
                  onClick={() => onUpdateConfig({ registersPerTurn: n })}
                  className={`rounded-lg border py-2 text-xs font-bold transition cursor-pointer touch-manipulation ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>

        {/* Hurry-Up Timer Selector */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Hurry-Up Timer
          </span>
          <div className="grid grid-cols-4 gap-1.5">
            {TIMER_OPTIONS.map((sec) => {
              const active = config.turnTimerSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  data-testid={`timer-option-${sec}`}
                  aria-pressed={active}
                  onClick={() => onUpdateConfig({ turnTimerSeconds: sec })}
                  className={`rounded-lg border py-2 text-xs font-bold transition cursor-pointer touch-manipulation ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {sec === 0 ? 'Off' : `${sec}s`}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Start Match CTA */}
      <div className="flex flex-col gap-2 pt-1">
        <button
          type="button"
          data-testid="start-match-btn"
          disabled={!canStart}
          onClick={onStartMatch}
          className={`w-full min-h-[52px] rounded-xl px-5 py-3 text-base font-black uppercase tracking-wider transition touch-manipulation ${
            canStart
              ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.4)] cursor-pointer active:scale-[0.99]'
              : 'border border-slate-700 bg-slate-800/80 text-slate-500 cursor-not-allowed'
          }`}
        >
          Start Match
        </button>

        {!canStart && (
          <p className="text-center text-xs font-medium text-amber-300/90">
            Waiting for at least 1 player to join...
          </p>
        )}
      </div>
    </section>
  );
}
