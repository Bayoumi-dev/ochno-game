import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

import type { Feedback, HapticKind, SoundId } from './feedback';
import { useSettings } from './settings';

const SOURCES: Record<SoundId, number> = {
  play: require('../../assets/sounds/play.wav'),
  draw: require('../../assets/sounds/draw.wav'),
  deal: require('../../assets/sounds/deal.wav'),
  turn: require('../../assets/sounds/turn.wav'),
  ochno: require('../../assets/sounds/ochno.wav'),
  catch: require('../../assets/sounds/catch.wav'),
  win: require('../../assets/sounds/win.wav'),
  roundEnd: require('../../assets/sounds/roundEnd.wav'),
  emote: require('../../assets/sounds/emote.wav'),
  error: require('../../assets/sounds/error.wav'),
  tick: require('../../assets/sounds/tick.wav'),
  domino1: require('../../assets/sounds/domino1.wav'),
  domino2: require('../../assets/sounds/domino2.wav'),
  domino3: require('../../assets/sounds/domino3.wav'),
  dominoDraw: require('../../assets/sounds/dominoDraw.wav'),
  dominoPass: require('../../assets/sounds/dominoPass.wav'),
  dominoShuffle: require('../../assets/sounds/dominoShuffle.wav'),
};

const players = new Map<SoundId, AudioPlayer>();

/** Loads every sound up front, so the first card played isn't late. Call once at startup. */
export async function initSound(): Promise<void> {
  try {
    // Game sounds mix with the player's music and stay quiet when the phone is on silent.
    await setAudioModeAsync({ interruptionMode: 'mixWithOthers', playsInSilentMode: false });
    for (const [id, source] of Object.entries(SOURCES) as [SoundId, number][]) {
      // Short effects never need playback status updates.
      if (!players.has(id)) players.set(id, createAudioPlayer(source, { updateInterval: 60_000 }));
    }
  } catch (e) {
    console.log('[ochno] sound unavailable', e);
  }
}

export function playSound(id: SoundId): void {
  if (!useSettings.getState().sound) return;
  const player = players.get(id);
  if (!player) return;
  try {
    void player.seekTo(0);
    player.play();
  } catch {
    // A missed sound is never worth an error.
  }
}

export function vibrate(kind: HapticKind): void {
  if (!useSettings.getState().haptics) return;
  const run = (): Promise<void> => {
    switch (kind) {
      case 'selection':
        return Haptics.selectionAsync();
      case 'light':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      case 'medium':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      case 'heavy':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      case 'success':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      case 'error':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };
  void run().catch(() => undefined);
}

export function giveFeedback({ sounds, haptic }: Feedback): void {
  for (const s of sounds) playSound(s);
  if (haptic) vibrate(haptic);
}
