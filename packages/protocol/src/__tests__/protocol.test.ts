import { describe, expect, it } from 'vitest';

import { errorMessage, JoinOptions, parseClientMessage, PROTOCOL_VERSION } from '../index';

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
