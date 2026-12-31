import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { loginAdmin, verifyAdminToken, getAdminAuthStatus, setupInitialAdmin, readJsonBody, SESSION_TTL_MS } from '../api/_lib/adminAuth.ts';
import { validateGame } from '../api/_lib/catalogValidation.ts';
import type { IncomingMessage } from 'node:http';
import type { ServerResponse } from 'node:http';
import gamesHandler from '../api/admin/games.ts';

const original = { ...process.env };
afterEach(() => {
  for (const name of ['ADMIN_USERS', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SESSION_SECRET']) {
    if (original[name] === undefined) delete process.env[name];
    else process.env[name] = original[name];
  }
});

function configure() {
  delete process.env.ADMIN_USERS;
  process.env.ADMIN_USERNAME = 'henrique';
  process.env.ADMIN_PASSWORD = 'test-password-12345';
  process.env.SESSION_SECRET = 'test-secret-012345678901234567890123456789';
}

test('login rejects wrong passwords; tokens reject tampering, expiry and secret changes', () => {
  configure();
  assert.equal(loginAdmin('henrique', 'wrong').status, 401);
  const result = loginAdmin('henrique', 'test-password-12345');
  assert.equal(result.status, 200);
  const token = String(result.body.token);
  assert.equal(verifyAdminToken(token)?.sub, 'henrique');
  assert.equal(verifyAdminToken(token + 'x'), null);
  const now = Date.now;
  try {
    Date.now = () => now() + SESSION_TTL_MS + 1000;
    assert.equal(verifyAdminToken(token), null);
  } finally { Date.now = now; }
  process.env.SESSION_SECRET = 'different-secret-012345678901234567890123456';
  assert.equal(verifyAdminToken(token), null);
});

test('multiple administrators can log in, removed accounts lose access, bad configuration fails closed', () => {
  configure();
  process.env.ADMIN_USERS = JSON.stringify([
    { username: 'henrique', password: 'password-one-123' },
    { username: 'editor', password: 'password-two-123' },
  ]);
  const login = loginAdmin('editor', 'password-two-123');
  assert.equal(login.status, 200);
  assert.equal(loginAdmin('henrique', 'password-one-123').status, 200);
  process.env.ADMIN_USERS = JSON.stringify([{ username: 'henrique', password: 'password-one-123' }]);
  assert.equal(verifyAdminToken(String(login.body.token)), null);
  process.env.ADMIN_USERS = 'invalid-json';
  assert.equal(loginAdmin('henrique', 'test-password-12345').status, 503);
  assert.ok(getAdminAuthStatus().error);
  assert.equal(setupInitialAdmin('attacker', 'password-123456').status, 403);
});

const game = {
  title: 'Teste', realName: 'Teste', platform: 'PS5', category: 'game',
  coverUrl: '/covers/astro_bot.jpg', driveUrl: 'https://example.com/download',
  isDeleted: false, likes: 1, downloads: 2,
};

test('catalog validator rejects unsafe URLs, invalid identifiers and malformed alternate links', () => {
  assert.equal(validateGame('test_game', game).realName, 'Teste');
  assert.equal(validateGame('test_game', { ...game, isDeleted: true }).isDeleted, true);
  assert.throws(() => validateGame('../test', game));
  assert.throws(() => validateGame('test', { ...game, driveUrl: 'javascript:alert(1)' }));
  assert.throws(() => validateGame('test', { ...game, coverUrl: '/covers/../secret' }));
  assert.throws(() => validateGame('test', { ...game, likes: -1 }));
  assert.throws(() => validateGame('test', { ...game, extraLinks: [null] }));
  assert.throws(() => validateGame('test', { ...game, extraLinks: [{ name: 'OK', url: 'https://example.com' }, { name: 'Bad', url: 'javascript:bad' }] }));
  assert.equal(validateGame('test', { ...game, injected: 'ignore' }).injected, undefined);
  assert.equal(validateGame('test', { ...game, priority: 100 }).priority, 100);
  assert.equal(validateGame('test', game).priority, 0);
  assert.throws(() => validateGame('test', { ...game, priority: -1 }));
  assert.throws(() => validateGame('test', { ...game, priority: 10000 }));
  assert.throws(() => validateGame('test', { ...game, priority: 1.5 }));
});

test('preparsed Vercel request bodies obey the same byte limit as streamed bodies', async () => {
  const request = { body: { value: 'x'.repeat(100) } } as IncomingMessage & { body?: unknown };
  const result = await readJsonBody(request, 20);
  assert.equal(result.ok, false);
  if (result.ok === false) assert.equal(result.status, 413);
});

test('catalog API refuses unauthenticated writes and validates authenticated payloads before database access', async () => {
  configure();
  const response = () => ({ statusCode: 0, setHeader() {}, end(_body: string) {} });
  const anonymous = response();
  await gamesHandler({ method: 'POST', headers: {}, body: { id: 'test', game } } as unknown as IncomingMessage, anonymous as unknown as ServerResponse);
  assert.equal(anonymous.statusCode, 401);
  const login = loginAdmin('henrique', 'test-password-12345');
  const invalid = response();
  await gamesHandler({ method: 'POST', headers: { authorization: `Bearer ${login.body.token}` }, body: { id: '../invalid', game } } as unknown as IncomingMessage, invalid as unknown as ServerResponse);
  assert.equal(invalid.statusCode, 400);
});
