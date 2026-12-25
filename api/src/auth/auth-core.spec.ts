import { hashPassword, verifyPassword } from './password.js';
import {
  audiencesFor,
  readSession,
  sessionTokenFrom,
  signSession,
  type Session,
} from './session.js';

const SECRET = 'test-secret-that-is-long-enough';
const user = { userId: 'u1', email: 'a@example.test', name: 'A', role: 'staff' as const };

describe('password', () => {
  it('verifies the right password and rejects the wrong one', async () => {
    const stored = await hashPassword('correct horse');

    expect(await verifyPassword('correct horse', stored)).toBe(true);
    expect(await verifyPassword('wrong', stored)).toBe(false);
  });

  it('salts each hash, so the same password gives different stored values', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });

  it('rejects a malformed stored value instead of throwing', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
  });
});

describe('session token', () => {
  it('round-trips a signed session', () => {
    const token = signSession(user, SECRET, 1_000);
    const session = readSession(token, SECRET, 2_000) as Session;

    expect(session).toMatchObject({ userId: 'u1', role: 'staff' });
  });

  it('rejects a token signed with another secret', () => {
    expect(readSession(signSession(user, SECRET), 'another-secret-entirely-different')).toBeNull();
  });

  it('rejects a token whose payload was changed', () => {
    const [body, sig] = signSession(user, SECRET).split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), role: 'admin' }),
    ).toString('base64url');

    expect(readSession(`${forged}.${sig}`, SECRET)).toBeNull();
  });

  it('rejects an expired token', () => {
    const token = signSession(user, SECRET, 0);

    expect(readSession(token, SECRET, 9 * 60 * 60 * 1000)).toBeNull();
  });

  it('reads the session cookie out of a Cookie header', () => {
    expect(sessionTokenFrom('theme=dark; session=abc.def; other=1')).toBe('abc.def');
    expect(sessionTokenFrom('theme=dark')).toBeUndefined();
  });
});

describe('audiencesFor', () => {
  const session = (role: Session['role']): Session => ({ ...user, role, expiresAt: 0 });

  it('gives staff and admins the staff sections too', () => {
    expect(audiencesFor(session('staff'))).toEqual(['public', 'staff']);
    expect(audiencesFor(session('admin'))).toEqual(['public', 'staff']);
  });

  it('gives customers and anonymous callers public sections only', () => {
    expect(audiencesFor(session('customer'))).toEqual(['public']);
    expect(audiencesFor(null)).toEqual(['public']);
  });
});
