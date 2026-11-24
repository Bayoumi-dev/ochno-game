import { describe, expect, it } from 'vitest';

import { JoinOptions, PROTOCOL_VERSION } from '../index';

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
