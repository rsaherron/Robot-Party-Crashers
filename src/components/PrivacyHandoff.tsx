import type { Robot } from '../engine/types';

export interface PrivacyHandoffProps {
  robot: Robot;
  seatNumber: number;
  onConfirm: () => void;
}

export function PrivacyHandoff({
  robot,
  seatNumber,
  onConfirm,
}: PrivacyHandoffProps) {
  const seatBadge = `P${seatNumber}`;

  return (
    <div
      data-testid="privacy-handoff"
      className="w-full rounded-2xl border border-slate-700/80 bg-slate-950/95 p-6 sm:p-8 shadow-[0_0_40px_rgba(2,6,23,0.9)] flex flex-col items-center justify-center text-center gap-5 min-h-[340px]"
    >
      <div className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-mono uppercase tracking-widest text-slate-400">
        Pass &amp; Play Privacy Shield
      </div>

      <div className="flex flex-col items-center gap-3">
        <div
          style={{ backgroundColor: robot.color }}
          className="h-16 w-16 rounded-2xl flex items-center justify-center shadow-[0_0_24px_rgba(255,255,255,0.2)] ring-2 ring-white/40"
        >
          <span className="text-lg font-black text-slate-950 bg-white/85 rounded px-1.5 py-0.5">
            {seatBadge}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <h2 className="text-2xl font-black tracking-tight text-white">
            Hand device to {robot.name}
          </h2>
          <p className="text-sm text-slate-400 max-w-xs">
            Controls are hidden so other local players cannot peek at your
            programmed moves.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onConfirm}
        style={{ backgroundColor: robot.color }}
        className="w-full max-w-sm min-h-[58px] rounded-xl px-6 py-3.5 text-base font-black text-slate-950 shadow-lg hover:brightness-110 active:scale-[0.98] transition cursor-pointer touch-manipulation"
      >
        I&apos;m {robot.name} — Show My Controls
      </button>
    </div>
  );
}
