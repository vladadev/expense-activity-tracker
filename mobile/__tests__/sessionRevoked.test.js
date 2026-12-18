import { isRevocation } from '../src/api/sessionRevoked';

const base = { status: 401, url: '/expenses', sentToken: 'A', currentToken: 'A', paused: false };

describe('isRevocation', () => {
  it('a refused token on an ordinary request ends the session', () => {
    expect(isRevocation(base)).toBe(true);
  });

  it('other statuses do not', () => {
    expect(isRevocation({ ...base, status: 403 })).toBe(false);
    expect(isRevocation({ ...base, status: 500 })).toBe(false);
    expect(isRevocation({ ...base, status: undefined })).toBe(false);
  });

  it('a 401 from a password or sign-in form is that form saying "wrong", not a revocation', () => {
    for (const url of ['/auth/login', '/auth/register', '/auth/change-password', '/auth/reset-password', '/auth/forgot-password', '/auth/logout']) {
      expect(isRevocation({ ...base, url })).toBe(false);
    }
  });

  it('/auth/me refusing the token is a revocation', () => {
    expect(isRevocation({ ...base, url: '/auth/me' })).toBe(true);
  });

  it('a request that went out with a token since replaced does not count', () => {
    expect(isRevocation({ ...base, sentToken: 'OLD', currentToken: 'NEW' })).toBe(false);
  });

  it('nothing counts while this phone is changing its own password', () => {
    expect(isRevocation({ ...base, paused: true })).toBe(false);
  });

  it('without a token there is no session to end', () => {
    expect(isRevocation({ ...base, sentToken: null, currentToken: null })).toBe(false);
  });
});
