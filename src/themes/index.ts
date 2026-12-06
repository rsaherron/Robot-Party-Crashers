import type { BotIconId } from '../engine/types';
import { neonArcadeTheme } from './neonArcade';
import type { ThemePack } from './types';

export type { BotIconDef, ThemePack } from './types';
export { neonArcadeTheme } from './neonArcade';

export const DEFAULT_THEME_ID = 'neon-arcade';

export const BOT_ICON_IDS: readonly BotIconId[] = [
  'visor',
  'horns',
  'cyclops',
  'crown',
  'bolt',
  'star',
  'claw',
  'antenna',
];

export const THEME_PACKS: Record<string, ThemePack> = {
  [neonArcadeTheme.id]: neonArcadeTheme,
};

export const THEME_LIST: ThemePack[] = Object.values(THEME_PACKS);

export function getThemePack(themeId?: string): ThemePack {
  if (themeId && THEME_PACKS[themeId]) {
    return THEME_PACKS[themeId];
  }
  return neonArcadeTheme;
}
