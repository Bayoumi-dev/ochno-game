import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';

import { authConfigFromEnv, createVerifier } from '../src/auth';

const SUPABASE_URL = 'https://example.supabase.co';
const ISSUER = `${SUPABASE_URL}/auth/v1`;

describe('auth', () => {
  let sign: (
    claims: Record<string, unknown>,
    opts?: { issuer?: string; exp?: string },
  ) => Promise<string>;
  let keySet: ReturnType<typeof createLocalJWKSet>;

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair('ES256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256' };
    keySet = createLocalJWKSet({ keys: [jwk] });
    sign = (claims, opts = {}) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
        .setIssuer(opts.issuer ?? ISSUER)
        .setAudience('authenticated')
        .setIssuedAt()
        .setExpirationTime(opts.exp ?? '1h')
        .sign(privateKey);
  });

  it('accepts a Supabase access token and returns the user id', async () => {
    const verify = createVerifier({ supabaseUrl: SUPABASE_URL, allowDevTokens: false, keySet });
    const token = await sign({ sub: 'user-123', is_anonymous: true });
    await expect(verify(token)).resolves.toEqual({ userId: 'user-123', kind: 'supabase' });
  });

  it('rejects tokens from another issuer, expired or tampered tokens', async () => {
    const verify = createVerifier({ supabaseUrl: SUPABASE_URL, allowDevTokens: false, keySet });
    await expect(
      verify(await sign({ sub: 'u' }, { issuer: 'https://evil.example/auth/v1' })),
    ).rejects.toThrow();
    await expect(verify(await sign({ sub: 'u' }, { exp: '-1m' }))).rejects.toThrow();
    const token = await sign({ sub: 'u' });
    await expect(verify(token.slice(0, -4) + 'AAAA')).rejects.toThrow();
    await expect(verify(undefined)).rejects.toThrow(/Missing/);
  });

  it('accepts dev tokens only when allowed', async () => {
    const dev = createVerifier({ allowDevTokens: true });
    const id = '3f1c2a9e-6b4d-4e8f-9a7b-1c2d3e4f5a6b';
    await expect(dev(`dev:${id}`)).resolves.toEqual({ userId: id, kind: 'dev' });
    await expect(dev('dev:not-a-uuid')).rejects.toThrow();
    const prod = createVerifier({ allowDevTokens: false });
    await expect(prod(`dev:${id}`)).rejects.toThrow(/not accepted/);
  });

  it('allows dev tokens in production only when staging opts in', () => {
    expect(authConfigFromEnv({ NODE_ENV: 'production' }).allowDevTokens).toBe(false);
    // The development switch doesn't reach production.
    expect(
      authConfigFromEnv({ NODE_ENV: 'production', ALLOW_DEV_TOKENS: 'true' }).allowDevTokens,
    ).toBe(false);
    expect(
      authConfigFromEnv({ NODE_ENV: 'production', ALLOW_DEV_TOKENS_IN_PRODUCTION: 'true' })
        .allowDevTokens,
    ).toBe(true);
    expect(authConfigFromEnv({ NODE_ENV: 'development' }).allowDevTokens).toBe(true);
    expect(authConfigFromEnv({ ALLOW_DEV_TOKENS: 'false' }).allowDevTokens).toBe(false);
  });
});
