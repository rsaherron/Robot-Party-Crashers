import { neonSynthSoundPack } from './neonSynth';
import type { SoundPack } from './types';

export type { SoundPack } from './types';
export { neonSynthSoundPack } from './neonSynth';

export const DEFAULT_SOUND_PACK_ID = 'neon-synth';

export const SOUND_PACKS: Record<string, SoundPack> = {
  [neonSynthSoundPack.id]: neonSynthSoundPack,
};

export const SOUND_PACK_LIST: SoundPack[] = Object.values(SOUND_PACKS);

export function getSoundPack(id?: string): SoundPack {
  if (id && SOUND_PACKS[id]) {
    return SOUND_PACKS[id];
  }
  return neonSynthSoundPack;
}
