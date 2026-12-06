import { useEffect, useState } from 'react';
import { BOT_PALETTE } from '../engine/simulate';
import type { Robot, RobotProfilePatch } from '../engine/types';
import { BOT_ICON_IDS, getThemePack } from '../themes';

export interface BotCustomizerProps {
  robot: Robot;
  themeId?: string;
  disabled?: boolean;
  onChange: (patch: RobotProfilePatch) => void;
}

export function BotCustomizer({
  robot,
  themeId,
  disabled = false,
  onChange,
}: BotCustomizerProps) {
  const theme = getThemePack(themeId);
  const [nameDraft, setNameDraft] = useState(robot.name);
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setNameDraft(robot.name);
    }
  }, [robot.name, isFocused]);

  const activeIcon = theme.botIcons[robot.iconId] ?? theme.botIcons.visor;

  const commitName = (raw: string) => {
    const trimmed = raw.trim().slice(0, 16);
    if (trimmed.length > 0 && trimmed !== robot.name) {
      onChange({ name: trimmed });
    }
  };

  return (
    <div
      data-testid="bot-customizer"
      className={`w-full rounded-2xl border p-4 shadow-xl flex flex-col gap-4 ${theme.classes.panelBg} ${theme.classes.panelBorder}`}
    >
      {/* Header Preview */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-3">
          <div
            style={{ backgroundColor: robot.color }}
            className="h-10 w-10 rounded-xl flex items-center justify-center ring-1 ring-white/30 shadow-md"
          >
            <svg
              viewBox={activeIcon.viewBox}
              aria-hidden="true"
              className="w-6 h-6 text-slate-950"
              fill="currentColor"
            >
              {activeIcon.paths.map((d, idx) => (
                <path key={`preview-${idx}`} d={d} />
              ))}
            </svg>
          </div>
          <div>
            <div className="text-sm font-extrabold text-slate-100">
              Customize Bot
            </div>
            <div className="text-xs font-mono text-slate-400">
              {robot.name} · {activeIcon.label}
            </div>
          </div>
        </div>
      </div>

      {/* Bot Name Input */}
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Bot Name
        </span>
        <input
          type="text"
          data-testid="bot-name-input"
          maxLength={16}
          disabled={disabled}
          value={nameDraft}
          placeholder="Enter bot name"
          onFocus={() => setIsFocused(true)}
          onChange={(e) => {
            const nextVal = e.target.value.slice(0, 16);
            setNameDraft(nextVal);
            if (nextVal.trim().length > 0) {
              onChange({ name: nextVal.trim() });
            }
          }}
          onBlur={() => {
            setIsFocused(false);
            if (nameDraft.trim().length > 0) {
              commitName(nameDraft);
              setNameDraft(nameDraft.trim());
            } else {
              setNameDraft(robot.name);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitName(nameDraft);
              e.currentTarget.blur();
            }
          }}
          className="w-full rounded-xl border border-slate-700 bg-slate-950/85 px-3 py-2.5 text-sm font-bold text-slate-100 placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none disabled:opacity-50"
        />
      </label>

      {/* 8 Color Swatches */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Paint Color
        </span>
        <div className="grid grid-cols-8 gap-2">
          {BOT_PALETTE.map((color, idx) => {
            const selected = robot.color.toLowerCase() === color.toLowerCase();
            return (
              <button
                key={color}
                type="button"
                disabled={disabled}
                data-testid={`bot-color-${idx}`}
                aria-label={`Select color ${color}`}
                aria-pressed={selected}
                onClick={() => onChange({ color })}
                style={{ backgroundColor: color }}
                className={`h-9 w-full rounded-lg transition touch-manipulation ${
                  selected
                    ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-105'
                    : 'opacity-85 hover:opacity-100 hover:scale-105'
                } ${disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
              />
            );
          })}
        </div>
      </div>

      {/* 8 Bot Icon Selectors */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Chassis Icon
        </span>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {BOT_ICON_IDS.map((iconId) => {
            const iconDef = theme.botIcons[iconId];
            const selected = robot.iconId === iconId;
            return (
              <button
                key={iconId}
                type="button"
                disabled={disabled}
                data-testid={`bot-icon-${iconId}`}
                aria-label={iconDef.label}
                aria-pressed={selected}
                title={iconDef.label}
                onClick={() => onChange({ iconId })}
                className={`h-11 rounded-xl border flex items-center justify-center transition touch-manipulation ${
                  selected
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/60'
                    : 'border-slate-700 bg-slate-950/75 text-slate-300 hover:border-slate-500'
                } ${disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
              >
                <svg
                  viewBox={iconDef.viewBox}
                  aria-hidden="true"
                  className="w-6 h-6"
                  fill="currentColor"
                >
                  {iconDef.paths.map((d, idx) => (
                    <path key={`${iconId}-${idx}`} d={d} />
                  ))}
                </svg>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
