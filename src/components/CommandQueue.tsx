import { useEffect, useState } from 'react';
import { DEFAULT_REGISTERS_PER_TURN, type Command } from '../engine/types';
import type { TurnPhase } from '../net/protocol';

export interface CommandQueueProps {
  commands: Command[];
  registerCount?: number;
  lockedIn: boolean;
  phase: TurnPhase;
  turnTimerEndsAt?: number | null;
  robotName?: string;
  robotColor?: string;
  onAppend: (cmd: Command) => void;
  onRemoveAt: (index: number) => void;
  onClear: () => void;
  onLockIn: () => void;
  onUnlock: () => void;
}

interface CommandMeta {
  command: Command;
  label: string;
  shortLabel: string;
  icon: string;
  accentClass: string;
}

const COMMAND_PALETTE: CommandMeta[] = [
  {
    command: 'FORWARD',
    label: 'FORWARD',
    shortLabel: 'Forward',
    icon: '↑',
    accentClass:
      'border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 active:scale-[0.98]',
  },
  {
    command: 'TURN_LEFT',
    label: 'TURN LEFT',
    shortLabel: 'Turn Left',
    icon: '↺',
    accentClass:
      'border-violet-500/40 bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 active:scale-[0.98]',
  },
  {
    command: 'TURN_RIGHT',
    label: 'TURN RIGHT',
    shortLabel: 'Turn Right',
    icon: '↻',
    accentClass:
      'border-fuchsia-500/40 bg-fuchsia-500/15 hover:bg-fuchsia-500/25 text-fuchsia-200 active:scale-[0.98]',
  },
  {
    command: 'WAIT',
    label: 'WAIT',
    shortLabel: 'Wait',
    icon: '⏸',
    accentClass:
      'border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 active:scale-[0.98]',
  },
];

const COMMAND_BY_TYPE: Record<Command, CommandMeta> = {
  FORWARD: COMMAND_PALETTE[0],
  TURN_LEFT: COMMAND_PALETTE[1],
  TURN_RIGHT: COMMAND_PALETTE[2],
  WAIT: COMMAND_PALETTE[3],
};

function computeRemainingSeconds(endsAt: number | null | undefined): number | null {
  if (endsAt === null || endsAt === undefined) {
    return null;
  }
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

export function CommandQueue({
  commands,
  registerCount = DEFAULT_REGISTERS_PER_TURN,
  lockedIn,
  phase,
  turnTimerEndsAt = null,
  robotName,
  robotColor,
  onAppend,
  onRemoveAt,
  onClear,
  onLockIn,
  onUnlock,
}: CommandQueueProps) {
  const slotCount = Math.max(3, Math.min(5, Math.trunc(registerCount)));
  const isResolving = phase === 'RESOLVING';
  const canEdit = phase === 'PLANNING' && !lockedIn;
  const isQueueFull = commands.length >= slotCount;
  const canLockIn = canEdit && commands.length === slotCount;

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() =>
    phase === 'PLANNING' ? computeRemainingSeconds(turnTimerEndsAt) : null,
  );

  useEffect(() => {
    if (turnTimerEndsAt === null || turnTimerEndsAt === undefined || phase !== 'PLANNING') {
      setRemainingSeconds(null);
      return;
    }

    const updateTimer = () => {
      setRemainingSeconds(computeRemainingSeconds(turnTimerEndsAt));
    };

    updateTimer();
    const intervalId = window.setInterval(updateTimer, 250);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [turnTimerEndsAt, phase]);

  const showTimer =
    turnTimerEndsAt !== null &&
    turnTimerEndsAt !== undefined &&
    phase === 'PLANNING' &&
    remainingSeconds !== null;

  const isUrgent = remainingSeconds !== null && remainingSeconds <= 8;
  const isCritical = remainingSeconds !== null && remainingSeconds <= 3;

  return (
    <div className="w-full rounded-2xl border border-slate-700/80 bg-slate-900/90 p-4 shadow-xl flex flex-col gap-4">
      {/* Header with optional Robot Name and Live Hurry-Up Timer */}
      {(robotName || showTimer) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          {robotName ? (
            <div className="flex items-center gap-2.5">
              {robotColor && (
                <span
                  style={{ backgroundColor: robotColor }}
                  className="inline-block h-3.5 w-3.5 rounded-sm ring-1 ring-white/30"
                />
              )}
              <span className="text-sm font-bold text-slate-100">
                {robotName} Program
              </span>
            </div>
          ) : (
            <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
              Command Registers
            </span>
          )}

          <div className="flex items-center gap-2">
            {showTimer && (
              <span
                data-testid="turn-timer"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-mono font-bold transition ${
                  isCritical
                    ? 'border-rose-500/80 bg-rose-500/20 text-rose-200 animate-pulse'
                    : isUrgent
                      ? 'border-amber-500/80 bg-amber-500/20 text-amber-200 animate-pulse'
                      : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                }`}
              >
                <span>⏱</span>
                <span>{remainingSeconds}s</span>
              </span>
            )}
            <span className="text-xs font-mono text-slate-400">
              {commands.length}/{slotCount} queued
            </span>
          </div>
        </div>
      )}

      {/* 3–5 Numbered Register Slots */}
      <div
        className="grid gap-2"
        style={{
          gridTemplateColumns: `repeat(${slotCount}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: slotCount }, (_, idx) => {
          const queuedCmd = commands[idx];
          const meta = queuedCmd ? COMMAND_BY_TYPE[queuedCmd] : null;
          const slotRemovable = Boolean(meta) && canEdit;

          return (
            <button
              key={`slot-${idx}`}
              type="button"
              disabled={!slotRemovable}
              onClick={() => {
                if (slotRemovable) {
                  onRemoveAt(idx);
                }
              }}
              aria-label={
                meta
                  ? `Step ${idx + 1}: ${meta.shortLabel}${slotRemovable ? ' (tap to remove)' : ''}`
                  : `Step ${idx + 1}: Empty`
              }
              className={`min-h-[76px] rounded-xl border p-2 flex flex-col items-center justify-center gap-1 transition touch-manipulation ${
                meta
                  ? slotRemovable
                    ? 'border-cyan-400/50 bg-slate-800/90 hover:border-rose-400/70 hover:bg-rose-950/30 cursor-pointer'
                    : 'border-slate-700 bg-slate-800/70 cursor-default'
                  : 'border-dashed border-slate-700 bg-slate-950/60 cursor-default'
              }`}
            >
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Step {idx + 1}
              </span>
              {meta ? (
                <>
                  <span className="text-2xl leading-none font-bold text-white">
                    {meta.icon}
                  </span>
                  <span className="text-[10px] sm:text-[11px] font-bold tracking-wide text-slate-200 truncate max-w-full">
                    {meta.shortLabel}
                  </span>
                </>
              ) : (
                <span className="text-xs font-medium text-slate-600">—</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Locked-In / Resolving Banner OR Command Buttons */}
      {lockedIn && phase === 'PLANNING' ? (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
            <span>Locked In ✓ — Waiting for players</span>
          </div>
          <button
            type="button"
            onClick={onUnlock}
            className="w-full sm:w-auto rounded-lg border border-emerald-400/50 bg-slate-900/80 px-4 py-2 text-xs font-bold uppercase tracking-wider text-emerald-200 hover:bg-slate-800 transition cursor-pointer touch-manipulation"
          >
            Unlock / Edit
          </button>
        </div>
      ) : isResolving ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 p-3.5 text-center text-sm font-bold text-amber-300">
          Turn Resolving — Watch the Arena!
        </div>
      ) : (
        <>
          {/* 4 Thumb-Friendly Command Buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            {COMMAND_PALETTE.map((item) => {
              const disabled = !canEdit || isQueueFull;
              return (
                <button
                  key={item.command}
                  type="button"
                  data-command={item.command}
                  disabled={disabled}
                  onClick={() => onAppend(item.command)}
                  className={`min-h-[60px] rounded-xl border px-3 py-3 flex items-center justify-center gap-2 font-bold text-sm tracking-wide transition touch-manipulation ${
                    disabled
                      ? 'border-slate-800 bg-slate-950/60 text-slate-600 cursor-not-allowed'
                      : `${item.accentClass} cursor-pointer`
                  }`}
                >
                  <span className="text-xl leading-none">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Clear + Lock In Row */}
          <div className="grid grid-cols-[1fr_2fr] gap-2.5 pt-1">
            <button
              type="button"
              disabled={!canEdit || commands.length === 0}
              onClick={onClear}
              className={`min-h-[52px] rounded-xl border px-4 py-3 text-sm font-bold uppercase tracking-wider transition touch-manipulation ${
                !canEdit || commands.length === 0
                  ? 'border-slate-800 bg-slate-950/60 text-slate-600 cursor-not-allowed'
                  : 'border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer'
              }`}
            >
              Clear
            </button>

            <button
              type="button"
              disabled={!canLockIn}
              onClick={onLockIn}
              className={`min-h-[52px] rounded-xl px-5 py-3 text-sm font-black uppercase tracking-wider transition touch-manipulation ${
                canLockIn
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.45)] cursor-pointer active:scale-[0.99]'
                  : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
              }`}
            >
              Lock In ({commands.length}/{slotCount})
            </button>
          </div>
        </>
      )}
    </div>
  );
}
