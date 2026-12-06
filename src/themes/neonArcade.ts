import type { ThemePack } from './types';

export const neonArcadeTheme: ThemePack = {
  id: 'neon-arcade',
  name: 'Neon Party-Arcade',
  description: 'High-contrast dark slate arena lit with electric cyan, emerald, and hazard crimson.',
  classes: {
    appBg: 'bg-slate-950 text-slate-100',
    panelBg: 'bg-slate-900/90 backdrop-blur-md',
    panelBorder: 'border-cyan-500/35',
    gridBg:
      'bg-slate-950/95 border-2 border-cyan-500/45 shadow-[0_0_40px_-10px_rgba(34,211,238,0.35)]',
    floorTile: 'bg-slate-900/95 border border-slate-700/80 shadow-inner',
    pitTile:
      'bg-gradient-to-br from-rose-950 via-slate-950 to-amber-950/90 border-2 border-rose-500/85 shadow-[inset_0_0_16px_rgba(244,63,94,0.65)] ring-1 ring-amber-400/50',
    pitGlyph: 'text-rose-400 drop-shadow-[0_0_8px_rgba(244,63,94,0.85)]',
    accentText: 'text-cyan-400',
    primaryButton:
      'bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-bold shadow-[0_0_20px_rgba(34,211,238,0.4)] transition-all active:scale-95',
  },
  botIcons: {
    visor: {
      label: 'Visor',
      viewBox: '0 0 24 24',
      paths: [
        'M2 9 L6 6 H18 L22 9 L20 14 H14.5 L12.5 12 H11.5 L9.5 14 H4 Z',
        'M7 16 H17 L15 19 H9 Z',
      ],
    },
    horns: {
      label: 'Horns',
      viewBox: '0 0 24 24',
      paths: [
        'M4 3 L10 9 L7 13 L3 8 Z',
        'M20 3 L21 8 L17 13 L14 9 Z',
        'M7 12 L12 9 L17 12 L15 20 H9 Z',
      ],
    },
    cyclops: {
      label: 'Cyclops',
      viewBox: '0 0 24 24',
      paths: [
        'M4 9 L8 5 H16 L20 9 L17 10 H7 Z',
        'M10 9.5 H14 L15.5 12 L14 14.5 H10 L8.5 12 Z',
        'M4 15 L7 14 H17 L20 15 L16 19 H8 Z',
      ],
    },
    crown: {
      label: 'Crown',
      viewBox: '0 0 24 24',
      paths: [
        'M3 17 L4 7 L9 12 L12 5 L15 12 L20 7 L21 17 Z',
        'M4 19 H20 V21 H4 Z',
      ],
    },
    bolt: {
      label: 'Bolt',
      viewBox: '0 0 24 24',
      paths: ['M13 2 L4 14 H11 L10 22 L20 10 H13 Z'],
    },
    star: {
      label: 'Star',
      viewBox: '0 0 24 24',
      paths: [
        'M12 2 L14.5 8.8 L21.5 9.2 L16 13.6 L17.8 20.5 L12 16.6 L6.2 20.5 L8 13.6 L2.5 9.2 L9.5 8.8 Z',
      ],
    },
    claw: {
      label: 'Claw',
      viewBox: '0 0 24 24',
      paths: [
        'M9 3 L4 7 L4 14 L8 19 H10 L7 13 L7 8 L10 5 Z',
        'M15 3 L20 7 L20 14 L16 19 H14 L17 13 L17 8 L14 5 Z',
        'M8 20 H16 V22 H8 Z',
      ],
    },
    antenna: {
      label: 'Antenna',
      viewBox: '0 0 24 24',
      paths: [
        'M11 10.5 H13 L15 21 H9 Z',
        'M12 3 L15.5 6.5 L12 10 L8.5 6.5 Z',
        'M6.5 3.5 L8 5 C6.5 6.5 6.5 8.5 8 10 L6.5 11.5 C4 9 4 6 6.5 3.5 Z',
        'M17.5 3.5 C20 6 20 9 17.5 11.5 L16 10 C17.5 8.5 17.5 6.5 16 5 Z',
      ],
    },
  },
};
