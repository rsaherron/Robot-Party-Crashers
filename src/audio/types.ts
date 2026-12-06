import type { SoundCueId } from '../engine/types';

export interface SoundPack {
  id: string;
  name: string;
  unlock: () => void;
  play: (cue: SoundCueId) => void;
  playBatch: (cues: readonly SoundCueId[]) => void;
}
