// Shared game state, flags (design doc §8.1) and persisted settings.

export type Phase =
  | 'TITLE'
  | 'TRAIN_1'
  | 'TRAIN_2'
  | 'EXTERIOR'
  | 'BUILDING'
  | 'ESCAPE'
  | 'ENDING';

export type ClueId = 'ticket' | 'register' | 'photo_back';
export type OptionalId = 'news' | 'cassette' | 'note';
export type Quality = 'low' | 'medium' | 'high';

export interface Flags {
  SANA_TRUST: boolean;
  MEERA_TRUST: boolean;
  WATCHMAN_ANSWERED: boolean;
  CLUES: Set<ClueId>;
  OPTIONALS: Set<OptionalId>;
  clockSolved: boolean;
  sealedUnlocked: boolean;
  knockTriggered: boolean;
  corridorLooped: boolean;
  hasBell: boolean;
  chairMoved: boolean;
  drawerOpened: boolean;
  clothLifted: boolean;
  doorOpened: boolean;
}

export const flags: Flags = {
  SANA_TRUST: false,
  MEERA_TRUST: false,
  WATCHMAN_ANSWERED: false,
  CLUES: new Set(),
  OPTIONALS: new Set(),
  clockSolved: false,
  sealedUnlocked: false,
  knockTriggered: false,
  corridorLooped: false,
  hasBell: false,
  chairMoved: false,
  drawerOpened: false,
  clothLifted: false,
  doorOpened: false,
};

export function resetFlags(): void {
  flags.SANA_TRUST = false;
  flags.MEERA_TRUST = false;
  flags.WATCHMAN_ANSWERED = false;
  flags.CLUES.clear();
  flags.OPTIONALS.clear();
  flags.clockSolved = false;
  flags.sealedUnlocked = false;
  flags.knockTriggered = false;
  flags.corridorLooped = false;
  flags.hasBell = false;
  flags.chairMoved = false;
  flags.drawerOpened = false;
  flags.clothLifted = false;
  flags.doorOpened = false;
}

export function snapshotFlags(): unknown {
  return {
    ...flags,
    CLUES: [...flags.CLUES],
    OPTIONALS: [...flags.OPTIONALS],
  };
}

export function restoreFlags(s: any): void {
  resetFlags();
  if (!s) return;
  for (const k of Object.keys(flags) as (keyof Flags)[]) {
    if (k === 'CLUES' || k === 'OPTIONALS') continue;
    if (typeof s[k] === 'boolean') (flags as any)[k] = s[k];
  }
  (s.CLUES ?? []).forEach((c: ClueId) => flags.CLUES.add(c));
  (s.OPTIONALS ?? []).forEach((c: OptionalId) => flags.OPTIONALS.add(c));
}

export interface Settings {
  volume: number;
  sensitivity: number;
  subtitles: boolean;
  subtitleSize: number;
  reducedFlashing: boolean;
  cameraShake: boolean;
  tts: boolean;
  quality: Quality;
}

const SETTINGS_KEY = 'lastlocal.settings.v1';

export const settings: Settings = {
  volume: 0.75,
  sensitivity: 1,
  subtitles: true,
  subtitleSize: 1,
  reducedFlashing: false,
  cameraShake: true,
  tts: false,
  quality: 'medium',
};

export function loadSettings(): void {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) Object.assign(settings, JSON.parse(raw));
  } catch {
    /* storage unavailable */
  }
}

export function saveSettings(): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* ignore */
  }
}

// ---- Progress persistence (checkpoints + endings seen) ----

export type Checkpoint = 'exterior' | 'building' | 'escape';
export type EndingId = 'GOOD' | 'BAD' | 'SECRET';

interface Save {
  checkpoint?: { id: Checkpoint; flags: unknown };
  endings: EndingId[];
}

const SAVE_KEY = 'lastlocal.save.v1';

export function readSave(): Save {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return { endings: [], ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { endings: [] };
}

function writeSave(s: Save): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function saveCheckpoint(id: Checkpoint): void {
  const s = readSave();
  s.checkpoint = { id, flags: snapshotFlags() };
  writeSave(s);
}

export function clearCheckpoint(): void {
  const s = readSave();
  delete s.checkpoint;
  writeSave(s);
}

export function recordEnding(id: EndingId): void {
  const s = readSave();
  if (!s.endings.includes(id)) s.endings.push(id);
  delete s.checkpoint;
  writeSave(s);
}

// Hint timer for the records-room puzzle (§7.3)
export const progress = {
  idleSeconds: 0,
  hintLevel: 0,
};
