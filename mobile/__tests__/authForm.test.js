import { isEmail, cleanInviteCode, groupInviteCode, cleanResetCode, isBadCode } from '../src/utils/authForm';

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

  test('one answer for a code that cannot be used, from this server and the one before', () => {
    for (const code of ['BAD_CODE', 'wrong', 'expired']) expect(isBadCode({ response: { data: { code } } })).toBe(true);
    for (const err of [{ response: { data: { code: 'INVALID' } } }, { response: {} }, {}, undefined]) expect(isBadCode(err)).toBe(false);
  });
});
