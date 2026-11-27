import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LoginRateLimiter,
  hashPassword,
  needsFirstRunAdminSetup,
  sanitizeDatabaseState,
  sanitizeUser,
  signAuthToken,
  verifyAuthToken,
  verifyConstantTimeText,
  verifyPassword,
  type ServerUser,
} from './auth';
import { createSeedDatabase } from '../src/lib/seedData';

test('hashPassword uses unique random salts and verifyPassword validates accurately', () => {
  const h1 = hashPassword('Mizan#2026');
  const h2 = hashPassword('Mizan#2026');

  assert.notEqual(h1, h2);
  assert.ok(h1.startsWith('scrypt:'));
  assert.equal(verifyPassword('Mizan#2026', h1), true);
  assert.equal(verifyPassword('Mizan#2026', h2), true);
  assert.equal(verifyPassword('wrong-pass', h1), false);
  assert.equal(verifyPassword('', h1), false);
  assert.equal(verifyPassword('Mizan#2026', 'invalid-hash'), false);
});

test('verifyConstantTimeText performs exact match verification', () => {
  assert.equal(verifyConstantTimeText('Secret123', 'Secret123'), true);
  assert.equal(verifyConstantTimeText('Secret124', 'Secret123'), false);
  assert.equal(verifyConstantTimeText('Secret12', 'Secret123'), false);
  assert.equal(verifyConstantTimeText('', 'Secret123'), false);
});

test('signAuthToken and verifyAuthToken enforce signature, expiry, and revocation', () => {
  const secret = 'test-signing-secret-with-sufficient-entropy-1234';
  const revoked = new Set<string>();
  const now = 1_700_000_000;

  const token = signAuthToken(
    { id: 1, username: 'admin', role: 'مدير النظام' },
    { secret, ttlSeconds: 3600, nowSeconds: now },
  );

  const valid = verifyAuthToken(token, { secret, revokedJtis: revoked, nowSeconds: now + 100 });
  assert.ok(valid);
  assert.equal(valid?.uid, 1);
  assert.equal(valid?.username, 'admin');

  // Tampered token fails
  const tampered = `${token.slice(0, -4)}abcd`;
  assert.equal(verifyAuthToken(tampered, { secret, revokedJtis: revoked, nowSeconds: now + 100 }), null);

  // Expired token fails
  assert.equal(verifyAuthToken(token, { secret, revokedJtis: revoked, nowSeconds: now + 3601 }), null);

  // Revoked token fails
  revoked.add(valid!.jti);
  assert.equal(verifyAuthToken(token, { secret, revokedJtis: revoked, nowSeconds: now + 100 }), null);
});

test('sanitizeUser and sanitizeDatabaseState strip sensitive password fields', () => {
  const db = createSeedDatabase();
  const admin = db.users[0] as ServerUser;
  admin.passwordHash = hashPassword('StrongPass!1');
  admin.password = 'should-never-leak';

  const safeUser = sanitizeUser(admin);
  assert.equal('passwordHash' in safeUser, false);
  assert.equal('password' in safeUser, false);
  assert.equal(safeUser.hasPassword, true);

  const safeDb = sanitizeDatabaseState(db);
  assert.equal('passwordHash' in safeDb.users[0], false);
  assert.equal('password' in safeDb.users[0], false);
  assert.equal(safeDb.users[0].hasPassword, true);
});

test('needsFirstRunAdminSetup detects unclaimed admin account when env override is unset', () => {
  const prev = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  try {
    const db = createSeedDatabase();
    assert.equal(needsFirstRunAdminSetup(db.users as ServerUser[]), true);

    (db.users[0] as ServerUser).passwordHash = hashPassword('Claimed123!');
    assert.equal(needsFirstRunAdminSetup(db.users as ServerUser[]), false);
  } finally {
    if (prev !== undefined) process.env.ADMIN_PASSWORD = prev;
  }
});

test('LoginRateLimiter locks after max failures and resets on success', () => {
  const limiter = new LoginRateLimiter(3, 60_000, 30_000);
  const t0 = 1_000_000;

  assert.equal(limiter.check('127.0.0.1:admin', t0).allowed, true);
  limiter.recordFailure('127.0.0.1:admin', t0 + 10);
  limiter.recordFailure('127.0.0.1:admin', t0 + 20);
  assert.equal(limiter.check('127.0.0.1:admin', t0 + 30).allowed, true);

  limiter.recordFailure('127.0.0.1:admin', t0 + 40);
  const blocked = limiter.check('127.0.0.1:admin', t0 + 50);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);

  // After lockout expires
  assert.equal(limiter.check('127.0.0.1:admin', t0 + 35_000).allowed, true);

  // Success clears failures
  limiter.recordSuccess('127.0.0.1:admin');
  assert.equal(limiter.check('127.0.0.1:admin', t0 + 35_000).allowed, true);
});
