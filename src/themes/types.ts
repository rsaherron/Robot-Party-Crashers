import type { BotIconId } from '../engine/types';

export interface BotIconDef {
  label: string;
  viewBox: string;
  paths: string[];
}

export interface ThemePack {
  id: string;
  name: string;
  description: string;
  classes: {
    appBg: string;
    panelBg: string;
    panelBorder: string;
    gridBg: string;
    floorTile: string;
    pitTile: string;
    pitGlyph: string;
    accentText: string;
    primaryButton: string;
  };
  botIcons: Record<BotIconId, BotIconDef>;
}
