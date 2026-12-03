import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';

import { useSettings } from './settings';

/* eslint-disable @typescript-eslint/no-require-imports */
/** Loops, and how loud each plays: the fight's stays under the punches. */
const TRACKS = {
  fightMenu: { source: require('../../assets/music/panda-ring-menu.ogg') as number, volume: 0.45 },
  fight: { source: require('../../assets/music/bamboo-brawl.ogg') as number, volume: 0.34 },
};
export type Track = keyof typeof TRACKS;

const FADE_MS = 450;
const STEP_MS = 30;

type Voice = { player: AudioPlayer; level: number };
const voices = new Map<Track, Voice>();
let wanted: Track | null = null;
/** 0..1: turned down while something covers the game. */
let quiet = 1;
let timer: ReturnType<typeof setInterval> | null = null;

function target(track: Track): number {
  if (track !== wanted || !useSettings.getState().music) return 0;
  return TRACKS[track].volume * quiet;
}

/** Moves every track towards how loud it should be, pausing those that have faded out. */
function step() {
  let settled = true;
  for (const [track, voice] of voices) {
    const goal = target(track);
    const most = (TRACKS[track].volume * STEP_MS) / FADE_MS;
    const change = Math.max(-most, Math.min(most, goal - voice.level));
    if (change === 0) continue;
    voice.level += change;
    voice.player.volume = voice.level;
    if (voice.level !== goal) settled = false;
    else if (goal === 0) voice.player.pause();
  }
  if (settled && timer) {
    clearInterval(timer);
    timer = null;
  }
}

function update() {
  try {
    if (wanted && useSettings.getState().music) {
      let voice = voices.get(wanted);
      if (!voice) {
        const player = createAudioPlayer(TRACKS[wanted].source, { updateInterval: 60_000 });
        player.loop = true;
        player.volume = 0;
        voice = { player, level: 0 };
        voices.set(wanted, voice);
      }
      // From the top each time it comes back; going on if it never faded out.
      if (voice.level === 0) void voice.player.seekTo(0);
      voice.player.play();
    }
    timer ??= setInterval(step, STEP_MS);
  } catch (e) {
    console.log('[music] unavailable', e);
  }
}

useSettings.subscribe((now, before) => {
  if (now.music !== before.music) update();
});
AppState.addEventListener('change', (state) => {
  // Coming back to the app, the music picks up where it was.
  if (state === 'active' && wanted) update();
});

/** Plays `track` while this screen is in front, fading from whatever played before. */
export function useMusic(track: Track | null, turnedDown = false) {
  useFocusEffect(
    useCallback(() => {
      if (!track) return;
      wanted = track;
      update();
      return () => {
        // The next screen may want the same track: then it just goes on.
        if (wanted === track) wanted = null;
        setTimeout(update, 60);
      };
    }, [track]),
  );
  useEffect(() => {
    quiet = turnedDown ? 0.4 : 1;
    if (track) update();
    return () => {
      quiet = 1;
    };
  }, [turnedDown, track]);
}
