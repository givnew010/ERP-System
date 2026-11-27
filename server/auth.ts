import crypto from 'node:crypto';
import type { DatabaseState, User } from '../src/types/erp';

export interface ServerUser extends User {
  passwordHash?: string;
  password?: string;
}

export interface AuthTokenPayload {
  jti: string;
  uid: number;
  username: string;
  role: string;
  iat: number;
  exp: number;
}

const SCRYPT_PREFIX = 'scrypt';
const SCRYPT_KEY_LEN = 64;
const TOKEN_TTL_SECONDS = 8 * 60 * 60; // 8 hours

let cachedRuntimeSecret: string | null = null;

export function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (!cachedRuntimeSecret) {
    cachedRuntimeSecret = crypto.randomBytes(32).toString('hex');
  }
  return cachedRuntimeSecret;
}

export function getEnvAdminPassword(): string {
  return process.env.ADMIN_PASSWORD?.trim() || '';
}

export function isEnvAdminConfigured(): boolean {
  return getEnvAdminPassword().length > 0;
}

export function hashPassword(password: string): string {
  if (!password || password.length < 1) {
    throw new Error('Password cannot be empty');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LEN);
  return `${SCRYPT_PREFIX}:${salt}:${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash?: string): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== SCRYPT_PREFIX) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function verifyConstantTimeText(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const candidateDigest = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

export function signAuthToken(
  user: Pick<User, 'id' | 'username' | 'role'>,
  options?: { secret?: string; ttlSeconds?: number; nowSeconds?: number },
): string {
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? TOKEN_TTL_SECONDS;
  const secret = options?.secret ?? getSessionSecret();

  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadObj: AuthTokenPayload = {
    jti: crypto.randomUUID(),
    uid: user.id,
    username: user.username,
    role: user.role,
    iat: now,
    exp: now + ttl,
  };
  const payload = toBase64Url(JSON.stringify(payloadObj));
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

export function verifyAuthToken(
  token: string,
  options?: { secret?: string; revokedJtis?: Set<string>; nowSeconds?: number },
): AuthTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  if (!header || !payload || !signature) return null;

  const secret = options?.secret ?? getSessionSecret();
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${payload}`)
    .digest();

  let actualSig: Buffer;
  try {
    actualSig = fromBase64Url(signature);
  } catch {
    return null;
  }

  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return null;
  }

  try {
    const decoded = JSON.parse(fromBase64Url(payload).toString('utf8')) as AuthTokenPayload;
    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (!decoded || typeof decoded.uid !== 'number' || typeof decoded.jti !== 'string') {
      return null;
    }
    if (typeof decoded.exp !== 'number' || decoded.exp <= now) {
      return null;
    }
    if (options?.revokedJtis?.has(decoded.jti)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function sanitizeUser(user: ServerUser): User {
  const { passwordHash, password: _legacyPassword, ...safeUser } = user;
  return {
    ...safeUser,
    hasPassword: Boolean(passwordHash),
  };
}

export function sanitizeDatabaseState(db: DatabaseState): DatabaseState {
  return {
    ...db,
    users: (db.users as ServerUser[]).map(sanitizeUser),
  };
}

export function stripLegacyUserPasswords(users: ServerUser[]): ServerUser[] {
  return users.map((u) => {
    const { password: _legacyPassword, ...rest } = u;
    return {
      ...rest,
      hasPassword: Boolean(rest.passwordHash),
    };
  });
}

export function findPrimaryAdmin(users: ServerUser[]): ServerUser | undefined {
  return users.find((u) => u.username.toLowerCase() === 'admin') ?? users.find((u) => u.role === 'مدير النظام');
}

export function needsFirstRunAdminSetup(users: ServerUser[]): boolean {
  if (isEnvAdminConfigured()) return false;
  const admin = findPrimaryAdmin(users);
  if (!admin) return false;
  return !admin.passwordHash;
}

interface AttemptEntry {
  failures: number;
  windowStart: number;
  blockedUntil: number;
}

export class LoginRateLimiter {
  private readonly entries = new Map<string, AttemptEntry>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;

  constructor(maxAttempts = 5, windowMs = 5 * 60 * 1000, lockoutMs = 60 * 1000) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
    this.lockoutMs = lockoutMs;
  }

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    const entry = this.entries.get(key);
    if (!entry) return { allowed: true, retryAfterSeconds: 0 };
    if (entry.blockedUntil > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
      };
    }
    if (now - entry.windowStart > this.windowMs) {
      this.entries.delete(key);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  recordFailure(key: string, now = Date.now()): void {
    const entry = this.entries.get(key);
    if (!entry || now - entry.windowStart > this.windowMs) {
      this.entries.set(key, {
        failures: 1,
        windowStart: now,
        blockedUntil: 0,
      });
      return;
    }
    entry.failures += 1;
    if (entry.failures >= this.maxAttempts) {
      entry.blockedUntil = now + this.lockoutMs;
    }
  }

  recordSuccess(key: string): void {
    this.entries.delete(key);
  }
}
