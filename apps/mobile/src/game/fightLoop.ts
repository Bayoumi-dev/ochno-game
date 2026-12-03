import {
  FIGHT_RULES,
  FRAME_MS,
  MOVES,
  roundSeconds,
  type Fighter,
  type FighterState,
  type FightEvent,
  type FightPhase,
  type FightState,
} from '@ochno/fight';
import type { ExpoWebGLRenderingContext } from 'expo-gl';

import type { Cast } from '@/components/fight/sprites';
import { FightScene } from '@/fight3d/scene';

import type { FightClient } from './fightClient';
import type { FightControls } from './fightControls';
import { FightFeel } from './fightFeel';

export type HudFace = 'neutral' | 'happy' | 'laughing' | 'sad' | 'angry' | 'surprised' | 'sleepy';

export type HudSide = {
  id: string;
  name: string;
  fighter: Fighter;
  hp: number;
  meter: number;
  guard: number;
  wins: number;
  /** Hits in a row towards the blast; at `FIGHT_RULES.blastHits` it's ready. */
  streak: number;
  boost: boolean;
  face: HudFace;
  /** Hits in a row this fighter has landed. */
  combo: number;
};

/** What the screen shows around the fight. `sides[0]` is you. */
export type FightHudState = {
  phase: FightPhase;
  round: number;
  seconds: number | null;
  /** 3, 2, 1 before a round; 0 is "Fight!". */
  count: number | null;
  ko: boolean;
  sides: [HudSide, HudSide];
  winner: string | null;
  out: string | null;
};

export type Callout = { key: number; text: string; side: 0 | 1; tone: 'gold' | 'blue' | 'red' };

type Listener = {
  onHud: (hud: FightHudState) => void;
  onCallout: (callout: Callout) => void;
  onError: (error: unknown) => void;
};

/**
 * The fight's heartbeat: sixty times a second it feeds your input to the fight, and every
 * screen refresh it draws the moment in between, with sounds and buzzes.
 */
export class FightLoop {
  private client: FightClient | null = null;
  private scene: FightScene | null = null;
  private gl: ExpoWebGLRenderingContext | null = null;
  private handle = 0;
  private last = 0;
  private owed = 0;
  private hudKey = '';
  private hudWait = 0;
  private readonly sounds = new FightFeel();
  private calloutKey = 0;
  private paused = false;
  private shown: { prev: FightState; cur: FightState } | null = null;

  constructor(
    private readonly controls: FightControls,
    private readonly cast: Cast,
    private readonly listener: Listener,
  ) {}

  setClient(client: FightClient | null) {
    this.client = client;
    this.owed = 0;
    this.hudKey = '';
    this.sounds.reset();
  }

  /** While paused (offline, with the menu open) the fight stands still. */
  setPaused(paused: boolean) {
    this.paused = paused;
  }

  /** Starts drawing into a GL view. */
  attach(gl: ExpoWebGLRenderingContext) {
    this.detach();
    try {
      this.gl = gl;
      const scene = new FightScene(gl, gl.drawingBufferWidth, gl.drawingBufferHeight, this.cast);
      scene.onStep = (i, speed) => this.sounds.step(i, scene.me, speed);
      this.scene = scene;
    } catch (e) {
      this.listener.onError(e);
      return;
    }
    this.last = performance.now();
    this.handle = requestAnimationFrame(this.tick);
  }

  detach() {
    cancelAnimationFrame(this.handle);
    this.scene = null;
    this.gl = null;
  }

  private tick = (now: number) => {
    const { scene, gl, client } = this;
    if (!scene || !gl) return;
    this.handle = requestAnimationFrame(this.tick);
    const ms = Math.min(120, Math.max(0, now - this.last));
    this.last = now;
    if (!client) return;

    if (!this.paused) this.owed += ms;
    let shown = this.shown;
    while (this.owed >= FRAME_MS) {
      this.owed -= FRAME_MS;
      const f = client.frame(this.controls.next(scene.cameraYaw));
      if (!f) continue;
      shown = { prev: f.prev, cur: f.cur };
      const me = f.cur.fighters[0].id === client.me ? 0 : 1;
      scene.me = me;
      if (f.nudges) f.nudges.forEach((n, i) => scene.nudge(i, n.x, n.z));
      scene.handle(f.events, f.cur);
      this.sounds.frame(f.cur, me);
      for (const e of f.events) {
        this.sounds.event(e, f.cur, me);
        this.say(e, me);
      }
    }
    this.shown = shown;
    if (!shown) return;
    scene.render(shown.prev, shown.cur, this.owed / FRAME_MS, ms / 1000);
    gl.endFrameEXP();

    if (++this.hudWait >= 3) {
      this.hudWait = 0;
      this.updateHud(shown.cur, scene.me as 0 | 1);
    }
  };

  /** The words that pop up for what just happened. */
  private say(e: FightEvent, me: 0 | 1) {
    if (!('who' in e)) return;
    const side: 0 | 1 = e.who === me ? 0 : 1;
    const mine = side === 0;
    switch (e.type) {
      case 'attack':
        if (MOVES[e.move].armored) this.callout(mine ? 'FINISHER!' : 'DODGE IT!', side, 'red');
        else if (MOVES[e.move].shot) this.callout(mine ? 'BLAST!' : 'INCOMING!', side, 'red');
        return;
      case 'charged':
        this.callout('BLAST READY!', side, mine ? 'gold' : 'red');
        return;
      case 'parry':
        this.callout(MOVES[e.move].shot ? 'SENT BACK!' : 'PARRY!', side, 'gold');
        return;
      case 'guardBreak':
        this.callout('GUARD BROKEN', side, 'red');
        return;
      case 'evade':
        this.callout('DODGED!', side, 'blue');
        return;
      case 'boost':
        this.callout('SPEED UP!', side, 'blue');
        return;
      default:
        return;
    }
  }

  private callout(text: string, side: 0 | 1, tone: Callout['tone']) {
    this.listener.onCallout({ key: ++this.calloutKey, text, side, tone });
  }

  private updateHud(s: FightState, me: 0 | 1) {
    const mine = s.fighters[me];
    const other = s.fighters[me === 0 ? 1 : 0];
    const hud: FightHudState = {
      phase: s.phase,
      round: s.round,
      seconds: roundSeconds(s),
      count: s.phase === 'countdown' ? Math.ceil(s.phaseLeft / 50) : null,
      ko: mine.hp <= 0 || other.hp <= 0,
      sides: [hudSide(mine, other, s), hudSide(other, mine, s)],
      winner: s.winner,
      out: s.out,
    };
    const key = JSON.stringify(hud);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.listener.onHud(hud);
  }
}

function hudSide(f: FighterState, o: FighterState, s: FightState): HudSide {
  return {
    id: f.id,
    name: f.name,
    fighter: f.fighter,
    hp: f.hp,
    meter: Math.floor((f.meter / FIGHT_RULES.meterMax) * 50) / 50,
    guard: Math.round((f.guard / FIGHT_RULES.guardMax) * 20) / 20,
    wins: f.roundWins,
    streak: f.streak,
    boost: f.boost > 0,
    face: faceOf(f, o, s),
    combo: o.comboHits > 1 ? o.comboHits : 0,
  };
}

function faceOf(f: FighterState, o: FighterState, s: FightState): HudFace {
  if (s.phase === 'over') return s.winner === f.id ? 'laughing' : 'sleepy';
  if (f.hp <= 0) return 'sleepy';
  if (s.phase === 'roundOver') return f.hp > o.hp ? 'happy' : 'sad';
  if (f.action === 'hitstun' || f.action === 'launched' || f.action === 'down') return 'sad';
  if (f.action === 'stagger') return 'surprised';
  if (f.action === 'attack' || f.boost > 0) return 'angry';
  return f.hp <= 25 ? 'sad' : 'neutral';
}
