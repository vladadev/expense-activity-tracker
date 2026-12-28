import fs from 'fs';
import path from 'path';
import { codesText, fileName, groupBackupCode, groupKey, offWhen, OFF_WAIT_MS, stateLine, typedCode } from '../src/utils/twoStep';
import { cleanInviteCode } from '../src/utils/authForm';
import { translations } from '../src/i18n/translations';

const words = (language) => (key, params = {}) => Object.entries(params).reduce((s, [k, v]) => s.replace(`{${k}}`, v), translations[language][key] || key);
const sr = words('sr');
const en = words('en');

test('the key and the codes are shown in groups, as they are read', () => {
  expect(groupKey('JBSWY3DPEHPK3PXPKRSXG5BAMFRGGZDF')).toBe('JBSW Y3DP EHPK 3PXP KRSX G5BA MFRG GZDF');
  expect(groupBackupCode('K7QX4')).toBe('K7QX4');
  expect(groupBackupCode('K7QX4MTR8N')).toBe('K7QX4-MTR8N');
  expect(groupBackupCode(cleanInviteCode(' k7qx4 - mtr8n '))).toBe('K7QX4-MTR8N');
});

test('one field takes a code of either kind, and nothing half typed', () => {
  expect(typedCode(' 482 931 ')).toBe('482931');
  expect(typedCode('k7qx4-mtr8n')).toBe('K7QX4MTR8N');
  for (const no of ['', '48293', '4829311', 'K7QX4', 'K7QX4MTR8NN']) expect(typedCode(no)).toBeNull();
});

test('the file says what it is, whose, from when, and holds every code', () => {
  const codes = ['K7QX4-MTR8N', 'B3FZW-9HCJ5'];
  const at = new Date(2026, 11, 28, 18, 40);
  expect(codesText({ codes, email: 'ana@primer.rs', t: sr, language: 'sr', now: at })).toBe(
    'POND KEEP · REZERVNI KODOVI\nNalog: ana@primer.rs\nNapravljeno: 28. 12. 2026.\n\nK7QX4-MTR8N\nB3FZW-9HCJ5\n\nSvaki kod važi jednom. Kad napraviš nove, ovi prestaju da važe.\n'
  );
  expect(codesText({ codes, email: 'ana@primer.rs', t: en, language: 'en', now: at })).toContain('Made: December 28, 2026\n');
});

describe('the name of the file', () => {
  test.each([
    ['as offered', 'pond-keep-rezervni-kodovi', 'pond-keep-rezervni-kodovi.txt'],
    ['their own, with our letters', ' moji kodovi čšž ', 'moji kodovi čšž.txt'],
    ['typed with the ending', 'kodovi.TXT', 'kodovi.txt'],
    ['with what a file name cannot have', 'a/b\\c:d*e?"f<g>h|i\n', 'abcdefghi.txt'],
    ['hidden by a dot', '..kodovi', 'kodovi.txt'],
    ['nothing left of it', ' /// ', 'pond-keep-rezervni-kodovi.txt'],
    ['far too long', 'x'.repeat(300), `${'x'.repeat(80)}.txt`],
  ])('%s', (_, typed, made) => expect(fileName(typed, sr)).toBe(made));
});

test('when it turns off, in the words of a sentence', () => {
  const now = new Date(2026, 11, 28, 12, 0); // a Monday
  const on = (d, h = 18, m = 40) => new Date(2026, 11, d, h, m).toISOString();
  expect(offWhen(on(31), sr, 'sr', { now })).toBe('u četvrtak');
  expect(offWhen(on(31), en, 'en', { now })).toBe('on Thursday');
  expect(offWhen(on(30), sr, 'sr', { now })).toBe('u sredu');
  expect(offWhen(on(31), sr, 'sr', { now, hour: true })).toBe('u četvrtak u 18:40');
  expect(offWhen(on(29), sr, 'sr', { now })).toBe('sutra');
  expect(offWhen(on(29), en, 'en', { now, hour: true })).toBe('tomorrow at 18:40');
  // On the day itself the hour is what matters.
  expect(offWhen(on(28), sr, 'sr', { now })).toBe('danas u 18:40');
});

test('the row in Settings says how it stands, and is not there when it cannot be used', () => {
  const now = new Date(2026, 11, 28, 12, 0);
  expect(stateLine({ offered: true, on: false }, sr, 'sr', now)).toBe('Isključena');
  expect(stateLine({ offered: true, on: true, offAt: null }, sr, 'sr', now)).toBe('Uključena');
  expect(stateLine({ offered: true, on: true, offAt: new Date(2026, 11, 31, 18, 40) }, sr, 'sr', now)).toBe('Isključuje se u četvrtak');
  expect(stateLine({ offered: false, on: false }, sr, 'sr', now)).toBeNull();
  expect(stateLine(null, sr, 'sr', now)).toBeNull();
});

test('the wait is the one the server keeps', () => {
  const server = fs.readFileSync(path.join(__dirname, '../../backend/src/utils/twoStep.js'), 'utf8');
  const [, sum] = /const WAIT_MS = ([\d* ]+);/.exec(server);
  expect(sum.split('*').reduce((a, b) => a * Number(b), 1)).toBe(OFF_WAIT_MS);
});
