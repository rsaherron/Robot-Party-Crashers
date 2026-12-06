import type { MatchPhase } from '../engine/types';
import type { TransportMode } from '../net/protocol';

export interface ConnectionBadgeProps {
  mode: 'stage' | 'controller' | 'full';
  roomCode: string;
  transport: TransportMode;
  status: 'idle' | 'hosting' | 'connecting' | 'connected' | 'reconnecting';
  peerCount: number;
  matchPhase: MatchPhase;
  round: number;
  totalRounds: number;
  turn: number;
  stateHash: string;
  onReconnect?: () => void;
}

const STATUS_CONFIG: Record<
  ConnectionBadgeProps['status'],
  { label: string; dotClass: string; badgeClass: string }
> = {
  idle: {
    label: 'Idle',
    dotClass: 'bg-slate-400',
    badgeClass: 'border-slate-700 bg-slate-900/80 text-slate-300',
  },
  hosting: {
    label: 'Hosting',
    dotClass: 'bg-cyan-400 animate-pulse',
    badgeClass: 'border-cyan-500/40 bg-cyan-950/50 text-cyan-200',
  },
  connecting: {
    label: 'Connecting',
    dotClass: 'bg-amber-400 animate-pulse',
    badgeClass: 'border-amber-500/40 bg-amber-950/50 text-amber-200',
  },
  connected: {
    label: 'Connected',
    dotClass: 'bg-emerald-400',
    badgeClass: 'border-emerald-500/40 bg-emerald-950/50 text-emerald-200',
  },
  reconnecting: {
    label: 'Reconnecting',
    dotClass: 'bg-rose-400 animate-ping',
    badgeClass: 'border-rose-500/40 bg-rose-950/50 text-rose-200',
  },
};

export function ConnectionBadge({
  mode,
  roomCode,
  transport,
  status,
  peerCount,
  matchPhase,
  round,
  totalRounds,
  turn,
  stateHash,
  onReconnect,
}: ConnectionBadgeProps) {
  const cfg = STATUS_CONFIG[status];
  const transportLabel = transport.toUpperCase();
  const shortHash = stateHash.slice(0, 8);
  const progressLabel =
    matchPhase === 'LOBBY'
      ? `Lobby · #${shortHash}`
      : `R${round}/${totalRounds} · T${turn} · #${shortHash}`;

  return (
    <div
      data-testid="connection-badge"
      data-mode={mode}
      className={`inline-flex flex-wrap items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm ${cfg.badgeClass}`}
    >
      {/* Status Dot + Label */}
      <span className="inline-flex items-center gap-1.5 font-bold">
        <span className={`h-2 w-2 rounded-full ${cfg.dotClass}`} />
        <span>{cfg.label}</span>
      </span>

      <span className="text-slate-500">·</span>

      {/* Room + Transport + Peer Count */}
      <span className="font-mono text-[11px] text-slate-200">{roomCode}</span>

      <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-slate-300">
        {transportLabel}
      </span>

      <span className="text-[11px] text-slate-300">
        {peerCount} {peerCount === 1 ? 'peer' : 'peers'}
      </span>

      <span className="text-slate-500">·</span>

      {/* Phase/Round/Turn + Hash */}
      <span className="font-mono text-[11px] text-slate-300">
        {progressLabel}
      </span>

      {/* Reconnect button for non-host clients */}
      {status !== 'hosting' && onReconnect && (
        <button
          type="button"
          onClick={onReconnect}
          className="ml-1 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white transition cursor-pointer touch-manipulation"
        >
          Reconnect
        </button>
      )}
    </div>
  );
}
