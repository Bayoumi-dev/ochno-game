import { describe, expect, it } from 'vitest';

import {
  errorMessage,
  FIGHT_MAX_INPUT_FRAMES,
  FightInputMessage,
  isRoomCode,
  JoinOptions,
  LobbyMessages,
  normalizeRoomCode,
  parseClientMessage,
  PROTOCOL_VERSION,
} from '../index';

describe('JoinOptions', () => {
  it('accepts a valid join', () => {
    const parsed = JoinOptions.parse({ protocolVersion: PROTOCOL_VERSION, displayName: ' Maya ' });
    expect(parsed.displayName).toBe('Maya');
  });

  it('rejects an empty or overly long name', () => {
    expect(JoinOptions.safeParse({ protocolVersion: 1, displayName: '   ' }).success).toBe(false);
    expect(JoinOptions.safeParse({ protocolVersion: 1, displayName: 'x'.repeat(21) }).success).toBe(
      false,
    );
  });
});

describe('parseClientMessage', () => {
  it('turns a play into an engine action for the sender', () => {
    expect(parseClientMessage('play', { stateVersion: 3, cardId: 'tide-7-0' }, 'p1')).toEqual({
      ok: true,
      stateVersion: 3,
      action: { type: 'play', playerId: 'p1', cardId: 'tide-7-0' },
    });
    expect(
      parseClientMessage('play', { stateVersion: 3, cardId: 'wild-0', chosenSuit: 'volt' }, 'p1'),
    ).toMatchObject({ ok: true, action: { chosenSuit: 'volt' } });
  });

  it('ignores any playerId the client tries to send', () => {
    const parsed = parseClientMessage('draw', { stateVersion: 1, playerId: 'someone-else' }, 'p1');
    expect(parsed).toMatchObject({ ok: true, action: { type: 'draw', playerId: 'p1' } });
  });

  it('does not version Ochno calls and catches', () => {
    expect(parseClientMessage('callOchno', undefined, 'p1')).toEqual({
      ok: true,
      stateVersion: null,
      action: { type: 'callOchno', playerId: 'p1' },
    });
    expect(parseClientMessage('catchOchno', { targetId: 'p2' }, 'p1')).toMatchObject({
      ok: true,
      action: { type: 'catchOchno', playerId: 'p1', targetId: 'p2' },
    });
  });

  it('rejects unknown and malformed messages', () => {
    expect(parseClientMessage('nextRound', {}, 'p1')).toEqual({
      ok: false,
      error: 'unknownMessage',
    });
    expect(parseClientMessage('__proto__', {}, 'p1')).toEqual({
      ok: false,
      error: 'unknownMessage',
    });
    expect(parseClientMessage('play', { cardId: 'x' }, 'p1')).toEqual({
      ok: false,
      error: 'invalidMessage',
    });
    expect(
      parseClientMessage('play', { stateVersion: 1, cardId: 'x', chosenSuit: 'purple' }, 'p1'),
    ).toEqual({ ok: false, error: 'invalidMessage' });
    expect(parseClientMessage('draw', 'nonsense', 'p1')).toEqual({
      ok: false,
      error: 'invalidMessage',
    });
  });
});

describe('errorMessage', () => {
  it('gives every error a readable message', () => {
    expect(errorMessage('notYourTurn')).toEqual({
      code: 'notYourTurn',
      message: "It's not your turn.",
    });
  });
});

describe('room codes', () => {
  it('normalises what people type', () => {
    expect(normalizeRoomCode(' ab3-k9x ')).toBe('AB3K9X');
  });

  it('accepts only six unambiguous characters', () => {
    expect(isRoomCode('AB3K9X')).toBe(true);
    expect(isRoomCode('AB3K9')).toBe(false);
    expect(isRoomCode('AB3K0X')).toBe(false); // 0 is excluded
    expect(isRoomCode('ABIK9X')).toBe(false); // I is excluded
  });
});

describe('LobbyMessages', () => {
  it('validates the host start message', () => {
    const ok = LobbyMessages.start.safeParse({
      fillWithBots: true,
      botLevel: 'hard',
      rules: { stackDraws: false, drawUntilPlayable: true },
    });
    expect(ok.success).toBe(true);
    expect(LobbyMessages.start.safeParse({ fillWithBots: true }).success).toBe(false);
  });
});

describe('fight', () => {
  it('takes frames of input and drops nonsense', () => {
    const ok = (m: unknown) => FightInputMessage.safeParse(m).success;
    expect(ok({ n: 1, frames: [[100, -50, 0, -1]] })).toBe(true);
    expect(ok({ n: 1, frames: [] })).toBe(false);
    expect(ok({ n: 0, frames: [[0, 0, 0, 0]] })).toBe(false);
    expect(ok({ n: 1, frames: [[101, 0, 0, 0]] })).toBe(false);
    expect(ok({ n: 1, frames: [[0, 0, 0, 99]] })).toBe(false);
    expect(ok({ n: 1, frames: [[0.5, 0, 0, 0]] })).toBe(false);
    const many = Array.from({ length: FIGHT_MAX_INPUT_FRAMES + 1 }, () => [0, 0, 0, -1]);
    expect(ok({ n: 1, frames: many })).toBe(false);
  });

  it('takes the fighter choice in the join options', () => {
    const join = { protocolVersion: PROTOCOL_VERSION, displayName: 'Maya' };
    expect(JoinOptions.parse({ ...join, fighter: 'bubu' }).fighter).toBe('bubu');
    expect(JoinOptions.safeParse({ ...join, fighter: 'panda' }).success).toBe(false);
  });
});
