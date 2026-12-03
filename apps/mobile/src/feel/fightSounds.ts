import { requireOptionalNativeModule } from 'expo';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { Image } from 'react-native';

import { useSettings } from './settings';

/** Every fight sound, with its variations (made by scripts/make-fight-sounds.py). */
const BANK = {
  bell: [require('../../assets/sounds/fight/bell.wav')],
  blastBlock: [require('../../assets/sounds/fight/blastBlock.wav')],
  blastBubu: [require('../../assets/sounds/fight/blastBubu.wav')],
  blastDudu: [require('../../assets/sounds/fight/blastDudu.wav')],
  boost: [require('../../assets/sounds/fight/boost.wav')],
  bubuDodge: [require('../../assets/sounds/fight/bubuDodge.wav')],
  bubuGuard: [require('../../assets/sounds/fight/bubuGuard.wav')],
  bubuHurt: [require('../../assets/sounds/fight/bubuHurt.wav')],
  bubuJump: [require('../../assets/sounds/fight/bubuJump.wav')],
  bubuKick: [require('../../assets/sounds/fight/bubuKick.wav')],
  bubuKickSwing: [require('../../assets/sounds/fight/bubuKickSwing.wav')],
  bubuLose: [require('../../assets/sounds/fight/bubuLose.wav')],
  bubuPunch: [require('../../assets/sounds/fight/bubuPunch.wav')],
  bubuPunchSwing: [require('../../assets/sounds/fight/bubuPunchSwing.wav')],
  bubuWin: [require('../../assets/sounds/fight/bubuWin.wav')],
  burstBubu: [
    require('../../assets/sounds/fight/burstBubu1.wav'),
    require('../../assets/sounds/fight/burstBubu2.wav'),
  ],
  burstDudu: [
    require('../../assets/sounds/fight/burstDudu1.wav'),
    require('../../assets/sounds/fight/burstDudu2.wav'),
  ],
  chargeBubu: [require('../../assets/sounds/fight/chargeBubu.wav')],
  chargeDudu: [require('../../assets/sounds/fight/chargeDudu.wav')],
  clash: [require('../../assets/sounds/fight/clash.wav')],
  duduDodge: [require('../../assets/sounds/fight/duduDodge.wav')],
  duduGuard: [require('../../assets/sounds/fight/duduGuard.wav')],
  duduHurt: [require('../../assets/sounds/fight/duduHurt.wav')],
  duduJump: [require('../../assets/sounds/fight/duduJump.wav')],
  duduKick: [require('../../assets/sounds/fight/duduKick.wav')],
  duduKickSwing: [require('../../assets/sounds/fight/duduKickSwing.wav')],
  duduLose: [require('../../assets/sounds/fight/duduLose.wav')],
  duduPunch: [require('../../assets/sounds/fight/duduPunch.wav')],
  duduPunchSwing: [require('../../assets/sounds/fight/duduPunchSwing.wav')],
  duduWin: [require('../../assets/sounds/fight/duduWin.wav')],
  finisher: [require('../../assets/sounds/fight/finisher.wav')],
  finisherHit: [require('../../assets/sounds/fight/finisherHit.wav')],
  fizzle: [require('../../assets/sounds/fight/fizzle.wav')],
  guardBreak: [require('../../assets/sounds/fight/guardBreak.wav')],
  ko: [require('../../assets/sounds/fight/ko1.wav'), require('../../assets/sounds/fight/ko2.wav')],
  land: [
    require('../../assets/sounds/fight/land1.wav'),
    require('../../assets/sounds/fight/land2.wav'),
  ],
  parry: [
    require('../../assets/sounds/fight/parry1.wav'),
    require('../../assets/sounds/fight/parry2.wav'),
  ],
  ready: [require('../../assets/sounds/fight/ready.wav')],
  reflect: [require('../../assets/sounds/fight/reflect.wav')],
  step: [
    require('../../assets/sounds/fight/step1.wav'),
    require('../../assets/sounds/fight/step2.wav'),
    require('../../assets/sounds/fight/step3.wav'),
    require('../../assets/sounds/fight/step4.wav'),
  ],
  swingBig: [
    require('../../assets/sounds/fight/swingBig1.wav'),
    require('../../assets/sounds/fight/swingBig2.wav'),
  ],
  thud: [
    require('../../assets/sounds/fight/thud1.wav'),
    require('../../assets/sounds/fight/thud2.wav'),
    require('../../assets/sounds/fight/thud3.wav'),
  ],
} satisfies Record<string, number[]>;

export type FightSound = keyof typeof BANK;

/** Our own module (modules/game-audio): sounds start within a frame of being asked for. */
type GameAudio = {
  load(uris: string[]): Promise<number[]>;
  play(id: number, left: number, right: number, rate: number, priority: number): number;
  stop(stream: number): void;
};
const native = requireOptionalNativeModule<GameAudio>('GameAudio');

const loaded = new Map<number, number>();
/** Without our module (Expo Go, iOS): one ordinary player a sound. */
const players = new Map<FightSound, AudioPlayer>();
const last = new Map<FightSound, number>();
let loading: Promise<void> | null = null;

/** Gets every sound ready to play at once. Safe to call again. */
export function loadFightSounds(): Promise<void> {
  loading ??= load().catch((e: unknown) => {
    loading = null;
    console.log('[fight] sound unavailable', e);
  });
  return loading;
}

async function load() {
  if (native) {
    const sources = Object.values(BANK).flat();
    const ids = await native.load(sources.map((s) => Image.resolveAssetSource(s)?.uri ?? ''));
    sources.forEach((s, i) => loaded.set(s, ids[i] ?? 0));
  }
}

export type FightSoundOptions = {
  /** 0..1. */
  volume?: number;
  /** -1 is all the way left, 1 right. */
  pan?: number;
  rate?: number;
  /** How much pitch and loudness may wander, so nothing sounds the same twice. */
  vary?: number;
  priority?: number;
};

/** Plays a variation of a sound, never the same one twice running. Answers with its stream. */
export function playFightSound(
  name: FightSound,
  { volume = 1, pan = 0, rate = 1, vary = 0.05, priority = 1 }: FightSoundOptions = {},
): number {
  if (!useSettings.getState().sound) return 0;
  const list: number[] = BANK[name];
  let pick = Math.floor(Math.random() * list.length);
  if (list.length > 1 && pick === last.get(name)) pick = (pick + 1) % list.length;
  last.set(name, pick);
  try {
    if (native) {
      const id = loaded.get(list[pick]!);
      if (!id) return 0;
      const loud = volume * (1 - Math.random() * vary * 2);
      const left = loud * Math.min(1, 1 - pan);
      const right = loud * Math.min(1, 1 + pan);
      const speed = rate * (1 + (Math.random() * 2 - 1) * vary);
      return native.play(id, left, right, Math.max(0.5, Math.min(2, speed)), priority);
    }
    // Made as they come up: too many at once and Android runs out of decoders.
    let player = players.get(name);
    if (!player) {
      player = createAudioPlayer(list[0]!, { updateInterval: 60_000 });
      players.set(name, player);
    }
    player.volume = volume;
    void player.seekTo(0);
    player.play();
  } catch {
    // A missed sound is never worth an error.
  }
  return 0;
}

export function stopFightSound(stream: number): void {
  if (stream) native?.stop(stream);
}
