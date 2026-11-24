import { DevToken } from '@ochno/protocol';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export type Identity = { userId: string; kind: 'supabase' | 'dev' };

export type AuthConfig = {
  /** e.g. https://abcd.supabase.co — enables Supabase access tokens. */
  supabaseUrl?: string;
  /** Legacy HS256 projects only; new Supabase projects sign with asymmetric keys (JWKS). */
  supabaseJwtSecret?: string;
  /** Accept "dev:<id>" tokens. Never in production. */
  allowDevTokens: boolean;
  /** Override the key set (tests). */
  keySet?: JWTVerifyGetKey;
};

export function authConfigFromEnv(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const production = env.NODE_ENV === 'production';
  return {
    supabaseUrl: env.SUPABASE_URL?.replace(/\/$/, '') || undefined,
    supabaseJwtSecret: env.SUPABASE_JWT_SECRET || undefined,
    allowDevTokens: !production && env.ALLOW_DEV_TOKENS !== 'false',
  };
}

export class AuthError extends Error {}

/**
 * Builds the function that turns a bearer token into a player identity.
 * Supabase access tokens (anonymous or Google) give the Supabase user id;
 * in development, "dev:<id>" tokens let the app run without a Supabase project.
 */
export function createVerifier(config: AuthConfig) {
  const issuer = config.supabaseUrl ? `${config.supabaseUrl}/auth/v1` : undefined;
  const keys: JWTVerifyGetKey | Uint8Array | undefined =
    config.keySet ??
    (config.supabaseJwtSecret
      ? new TextEncoder().encode(config.supabaseJwtSecret)
      : issuer
        ? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))
        : undefined);

  return async function verify(token: string | undefined): Promise<Identity> {
    if (!token) throw new AuthError('Missing token');

    if (token.startsWith('dev:')) {
      if (!config.allowDevTokens || !DevToken.safeParse(token).success) {
        throw new AuthError('Development tokens are not accepted');
      }
      return { userId: token, kind: 'dev' };
    }

    if (!keys || !issuer) throw new AuthError('Supabase auth is not configured');
    try {
      const { payload } = await jwtVerify(token, keys as JWTVerifyGetKey, {
        issuer,
        audience: 'authenticated',
      });
      if (!payload.sub) throw new AuthError('Token has no subject');
      return { userId: payload.sub, kind: 'supabase' };
    } catch (error) {
      throw error instanceof AuthError ? error : new AuthError('Invalid or expired token');
    }
  };
}

export type Verifier = ReturnType<typeof createVerifier>;
