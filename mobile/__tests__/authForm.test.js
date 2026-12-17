import { isEmail, cleanInviteCode, cleanResetCode, resetFailure } from '../src/utils/authForm';

describe('auth form helpers', () => {
  test('isEmail accepts an address with surrounding spaces and refuses a bare name', () => {
    expect(isEmail('  vladimir@primer.rs ')).toBe(true);
    expect(isEmail('vladimir')).toBe(false);
    expect(isEmail('a@b')).toBe(false);
  });

  test('an invite code is upper case, six of the code alphabet, whatever was pasted', () => {
    expect(cleanInviteCode('4f7-k2q')).toBe('4F7K2Q');
    expect(cleanInviteCode(' ab c12 9 ')).toBe('ABC129');
    expect(cleanInviteCode('ABCDEFGH')).toBe('ABCDEF');
  });

  test('a reset code keeps only six digits', () => {
    expect(cleanResetCode('12 34-56')).toBe('123456');
    expect(cleanResetCode('1234567')).toBe('123456');
    expect(cleanResetCode('ab')).toBe('');
  });

  test('resetFailure reads the server answer into what the screen says', () => {
    expect(resetFailure({ code: 'wrong', triesLeft: 3 })).toEqual({ kind: 'wrong', triesLeft: 3 });
    expect(resetFailure({ code: 'expired' })).toEqual({ kind: 'expired', triesLeft: 0 });
    expect(resetFailure(undefined)).toEqual({ kind: 'network', triesLeft: null });
    expect(resetFailure({ error: 'Password must be at least 8 characters' })).toEqual({ kind: 'other', triesLeft: null });
  });
});
