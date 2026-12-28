import crypto, { type JsonWebKey } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt, { type Algorithm, type JwtPayload } from 'jsonwebtoken';
import { getEnvConfig } from '../config/env';

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  firstName: string;
  username: string;
  role?: string;
  roles?: string[];
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

const ASYMMETRIC_ALGORITHMS: Algorithm[] = [
  'RS256',
  'RS384',
  'RS512',
  'PS256',
  'PS384',
  'PS512',
  'ES256',
  'ES384',
  'ES512',
];

const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;
const JWKS_FETCH_TIMEOUT_MS = 5000;

interface JwksEntry extends JsonWebKey {
  kid?: string;
  use?: string;
  alg?: string;
}

interface JwksCache {
  uri: string;
  keys: JwksEntry[];
  fetchedAt: number;
}

let jwksCache: JwksCache | null = null;

export function clearJwksCache(): void {
  jwksCache = null;
}

async function fetchJwksKeys(uri: string, forceRefresh = false): Promise<JwksEntry[]> {
  if (
    !forceRefresh &&
    jwksCache &&
    jwksCache.uri === uri &&
    Date.now() - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS
  ) {
    return jwksCache.keys;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), JWKS_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(uri, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`JWKS endpoint returned HTTP ${res.status}`);
    }

    const body = (await res.json()) as { keys?: unknown };
    if (!body || !Array.isArray(body.keys)) {
      throw new Error('JWKS response missing keys array');
    }

    const keys = body.keys.filter(
      (entry): entry is JwksEntry => Boolean(entry && typeof entry === 'object')
    );

    jwksCache = {
      uri,
      keys,
      fetchedAt: Date.now(),
    };
    return keys;
  } finally {
    clearTimeout(timeout);
  }
}

async function resolveKeyFromJwks(
  uri: string,
  kid?: string
): Promise<crypto.KeyObject | null> {
  const findMatch = (keys: JwksEntry[]) => {
    const signingKeys = keys.filter((k) => !k.use || k.use === 'sig');
    if (kid) {
      return signingKeys.find((k) => k.kid === kid) || null;
    }
    return signingKeys.length === 1 ? signingKeys[0] : null;
  };

  let keys = await fetchJwksKeys(uri, false);
  let match = findMatch(keys);

  // Force one cache refresh on unknown kid to support key rotation
  if (!match && kid) {
    keys = await fetchJwksKeys(uri, true);
    match = findMatch(keys);
  }

  if (!match) return null;
  return crypto.createPublicKey({ key: match, format: 'jwk' });
}

function normalizeTokenClaims(decoded: JwtPayload | AuthUser): AuthUser | null {
  const rec = decoded as JwtPayload & Partial<AuthUser>;
  // Prefer immutable Central Auth `sub` claim over legacy `userId`
  const userId =
    (typeof rec.sub === 'string' && rec.sub.trim()) ||
    (typeof rec.userId === 'string' && rec.userId.trim()) ||
    '';

  if (!userId) return null;

  const email =
    (typeof rec.email === 'string' && rec.email.trim().toLowerCase()) ||
    (userId.includes('@') ? userId.toLowerCase() : '');
  const name =
    (typeof rec.fullName === 'string' && rec.fullName.trim()) ||
    (typeof rec.name === 'string' && rec.name.trim()) ||
    (email ? email.split('@')[0] : 'DevCraft Learner');
  const firstName =
    (typeof rec.firstName === 'string' && rec.firstName.trim()) ||
    name.split(/\s+/)[0] ||
    'Builder';
  const username =
    (typeof rec.username === 'string' && rec.username.trim()) ||
    (email ? email.split('@')[0] : userId);

  const roles = Array.isArray(rec.roles)
    ? rec.roles.filter((r): r is string => typeof r === 'string' && Boolean(r.trim()))
    : undefined;

  return {
    userId,
    email,
    name,
    firstName,
    username,
    role: typeof rec.role === 'string' ? rec.role : roles?.[0],
    roles,
  };
}

export function issueSessionToken(req: Request, res: Response): void {
  const { jwtSecret, jwtIssuer, jwtAudience, isProduction, jwtPublicKey, jwksUri } =
    getEnvConfig();

  if (isProduction || jwtPublicKey || jwksUri) {
    res.status(403).json({
      success: false,
      message: 'Local dev session issuance is disabled when Central Auth is configured.',
    });
    return;
  }

  const { email, name, username } = req.body as {
    email?: string;
    name?: string;
    username?: string;
  };

  const resolvedEmail = (email || 'kaushalya@devcraft.io').trim().toLowerCase();
  const resolvedName = (name || 'DevCraft Learner').trim();
  const firstName = resolvedName.split(/\s+/)[0] || 'Builder';
  const resolvedUsername = (username || resolvedEmail.split('@')[0] || 'learner').trim();

  const payload: AuthUser = {
    userId: resolvedEmail,
    email: resolvedEmail,
    name: resolvedName,
    firstName,
    username: resolvedUsername,
  };

  const token = jwt.sign(payload, jwtSecret, {
    expiresIn: '7d',
    issuer: jwtIssuer,
    audience: jwtAudience,
    subject: payload.userId,
  });
  res.json({ token, user: payload });
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid authorization token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const { jwtSecret, jwtIssuer, jwtAudience, jwtPublicKey, jwksUri, isProduction } =
    getEnvConfig();

  let decoded: string | JwtPayload;

  if (jwksUri) {
    const complete = jwt.decode(token, { complete: true });
    const header =
      complete && typeof complete === 'object' ? complete.header : undefined;

    if (!header?.alg || !ASYMMETRIC_ALGORITHMS.includes(header.alg as Algorithm)) {
      res.status(401).json({ error: 'Unsupported or invalid token algorithm' });
      return;
    }

    let publicKey: crypto.KeyObject | null;
    try {
      publicKey = await resolveKeyFromJwks(jwksUri, header.kid);
    } catch {
      res.status(503).json({ error: 'Authentication verification service unavailable' });
      return;
    }

    if (!publicKey) {
      res.status(401).json({ error: 'Unknown signing key' });
      return;
    }

    try {
      decoded = jwt.verify(token, publicKey, {
        algorithms: ASYMMETRIC_ALGORITHMS,
        issuer: jwtIssuer,
        audience: jwtAudience,
      });
    } catch {
      res.status(401).json({ error: 'Expired or invalid session token' });
      return;
    }
  } else if (jwtPublicKey) {
    try {
      decoded = jwt.verify(token, jwtPublicKey, {
        algorithms: ASYMMETRIC_ALGORITHMS,
        issuer: jwtIssuer,
        audience: jwtAudience,
      });
    } catch {
      res.status(401).json({ error: 'Expired or invalid session token' });
      return;
    }
  } else if (isProduction) {
    res.status(503).json({
      error: 'Central Auth JWKS_URI or JWT_PUBLIC_KEY must be configured in production',
    });
    return;
  } else {
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch {
      res.status(401).json({ error: 'Expired or invalid session token' });
      return;
    }
  }

  if (typeof decoded === 'string') {
    res.status(401).json({ error: 'Invalid session token payload' });
    return;
  }

  const user = normalizeTokenClaims(decoded);
  if (!user) {
    res.status(401).json({ error: 'Session token missing subject claim' });
    return;
  }

  req.user = user;
  next();
}
