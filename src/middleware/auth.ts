import type { NextFunction, Request, Response } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { getEnvConfig } from '../config/env';

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  firstName: string;
  username: string;
  role?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

function normalizeTokenClaims(decoded: JwtPayload | AuthUser): AuthUser | null {
  const rec = decoded as JwtPayload & Partial<AuthUser>;
  const userId =
    (typeof rec.userId === 'string' && rec.userId.trim()) ||
    (typeof rec.sub === 'string' && rec.sub.trim()) ||
    '';

  if (!userId) return null;

  const email =
    (typeof rec.email === 'string' && rec.email.trim().toLowerCase()) ||
    (userId.includes('@') ? userId.toLowerCase() : '');
  const name =
    (typeof rec.name === 'string' && rec.name.trim()) ||
    (typeof rec.fullName === 'string' && rec.fullName.trim()) ||
    (email ? email.split('@')[0] : 'DevCraft Learner');
  const firstName =
    (typeof rec.firstName === 'string' && rec.firstName.trim()) ||
    name.split(/\s+/)[0] ||
    'Builder';
  const username =
    (typeof rec.username === 'string' && rec.username.trim()) ||
    (email ? email.split('@')[0] : userId);

  return {
    userId,
    email,
    name,
    firstName,
    username,
    role: typeof rec.role === 'string' ? rec.role : undefined,
  };
}

export function issueSessionToken(req: Request, res: Response): void {
  const { jwtSecret, jwtIssuer, jwtAudience, isProduction, jwtPublicKey } = getEnvConfig();

  if (isProduction && jwtPublicKey) {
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

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid authorization token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const { jwtSecret, jwtIssuer, jwtAudience, jwtPublicKey } = getEnvConfig();

  try {
    const decoded = jwtPublicKey
      ? jwt.verify(token, jwtPublicKey, {
          algorithms: ['RS256', 'ES256', 'RS384', 'ES384', 'RS512', 'ES512'],
          issuer: jwtIssuer,
          audience: jwtAudience,
        })
      : jwt.verify(token, jwtSecret);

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
  } catch {
    res.status(401).json({ error: 'Expired or invalid session token' });
  }
}
