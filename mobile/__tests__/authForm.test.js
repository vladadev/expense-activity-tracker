import { isEmail, cleanInviteCode, groupInviteCode, cleanResetCode, resetFailure } from '../src/utils/authForm';

describe('auth form helpers', () => {
  test('isEmail accepts an address with surrounding spaces and refuses a bare name', () => {
    expect(isEmail('  vladimir@primer.rs ')).toBe(true);
    expect(isEmail('vladimir')).toBe(false);
    expect(isEmail('a@b')).toBe(false);
  });

  test('an invite code is upper case, six of the code alphabet, whatever was pasted', () => {
    expect(cleanInviteCode('k7qx4-mtr8n')).toBe('K7QX4MTR8N');
    expect(cleanInviteCode(' k7q x4 m ')).toBe('K7QX4M');
    expect(cleanInviteCode('K7QX4MTR8NZZ')).toBe('K7QX4MTR8N');
    // Shown in two halves, also while it is being typed.
    expect(groupInviteCode('K7QX4MTR8N')).toBe('K7QX4 MTR8N');
    expect(groupInviteCode('K7QX4M')).toBe('K7QX4 M');
    expect(groupInviteCode('K7QX4')).toBe('K7QX4');
    expect(groupInviteCode('')).toBe('');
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
