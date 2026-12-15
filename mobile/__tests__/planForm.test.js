import { reminderFor, reminderPresetOf, relativeDay, shiftDay, TIME_PRESETS, defaultReminderPreset, reminderShort, defaultReminder } from '../src/utils/planForm';
import { categoryIcon } from '../src/utils/categoryIcon';

const local = (s) => new Date(s); // "YYYY-MM-DDTHH:MM:SS" is read as local time

describe('reminderFor', () => {
  it('rings when a timed plan starts, an hour before, or the day before at the same time', () => {
    expect(reminderFor('2026-12-13', '18:30', 'start')).toEqual(local('2026-12-13T18:30:00'));
    expect(reminderFor('2026-12-13', '18:30', 'hour')).toEqual(local('2026-12-13T17:30:00'));
    expect(reminderFor('2026-12-13', '18:30', 'day')).toEqual(local('2026-12-12T18:30:00'));
  });

  it('treats an all-day plan as starting at nine in the morning', () => {
    expect(reminderFor('2026-12-13', null, 'start')).toEqual(local('2026-12-13T09:00:00'));
    expect(reminderFor('2026-12-13', null, 'day')).toEqual(local('2026-12-12T09:00:00'));
  });

  it('crosses a month and a year going back a day', () => {
    expect(reminderFor('2027-01-01', '08:00', 'day')).toEqual(local('2026-12-31T08:00:00'));
    expect(reminderFor('2026-12-13', '00:30', 'hour')).toEqual(local('2026-12-12T23:30:00'));
  });
});

describe('reminderPresetOf', () => {
  it('recognises a saved reminder as the preset that makes it', () => {
    expect(reminderPresetOf('2026-12-13', '18:30', local('2026-12-12T18:30:00'))).toBe('day');
    expect(reminderPresetOf('2026-12-13', null, local('2026-12-13T09:00:00'))).toBe('start');
  });

  it('calls anything else custom', () => {
    expect(reminderPresetOf('2026-12-13', '18:30', local('2026-12-10T07:15:00'))).toBe('custom');
  });
});

describe('relativeDay', () => {
  const today = '2026-12-11';
  it('names today, tomorrow and yesterday, and counts the rest', () => {
    expect(relativeDay('2026-12-11', today)).toEqual({ key: 'today', count: 0 });
    expect(relativeDay('2026-12-12', today)).toEqual({ key: 'tomorrow', count: 1 });
    expect(relativeDay('2026-12-10', today)).toEqual({ key: 'yesterday', count: -1 });
    expect(relativeDay('2026-12-13', today)).toEqual({ key: 'inDays', count: 2 });
    expect(relativeDay('2027-01-01', today)).toEqual({ key: 'inDays', count: 21 });
    expect(relativeDay('2026-12-01', today)).toEqual({ key: 'daysAgo', count: 10 });
  });
});

describe('shiftDay', () => {
  it('moves a day across month and year ends', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('TIME_PRESETS', () => {
  it('offers the morning and the evening as times', () => {
    expect(TIME_PRESETS).toEqual({ morning: '09:00', evening: '19:00' });
  });
});

describe('plan kinds get drawings too', () => {
  it('reads the default plan kinds', () => {
    expect(categoryIcon('Plan')).toBe('calendar');
    expect(categoryIcon('Podsetnik')).toBe('bell');
    expect(categoryIcon('Rođendan')).toBe('gift');
    expect(categoryIcon('Proslava')).toBe('gift');
    expect(categoryIcon('Zubar')).toBe('pill');
  });

  it('does not take a word that only starts like plan', () => {
    expect(categoryIcon('Planinarenje')).not.toBe('calendar');
  });
});

describe('defaultReminderPreset', () => {
  it('reminds an all-day plan when its day starts, and a timed plan an hour before', () => {
    expect(defaultReminderPreset(null)).toBe('start');
    expect(defaultReminderPreset('18:30')).toBe('hour');
  });
});

describe('reminderShort', () => {
  it('gives only the time when it rings on the plan\'s own day', () => {
    expect(reminderShort(local('2026-12-13T08:00:00'), '2026-12-13', 'sr')).toBe('08:00');
  });

  it('puts the short weekday first when it rings on another day', () => {
    expect(reminderShort(local('2026-12-11T09:00:00'), '2026-12-12', 'sr')).toBe('pet 09:00');
    expect(reminderShort(local('2026-12-11T09:00:00'), '2026-12-12', 'en')).toBe('Fri 09:00');
  });

  it('counts the day by the calendar, not by 24 hours', () => {
    expect(reminderShort(local('2026-12-12T23:30:00'), '2026-12-13', 'sr')).toBe('sub 23:30');
  });
});

describe('defaultReminder', () => {
  it('rings a new plan by default while that moment is still ahead', () => {
    expect(defaultReminder('2026-12-16', null, local('2026-12-15T20:00:00'))).toEqual({ preset: 'start', enabled: true });
    expect(defaultReminder('2026-12-15', '19:00', local('2026-12-15T10:00:00'))).toEqual({ preset: 'hour', enabled: true });
  });

  it('stays off when that moment has already passed, so nobody is pinged at once', () => {
    expect(defaultReminder('2026-12-15', null, local('2026-12-15T20:00:00'))).toEqual({ preset: 'start', enabled: false });
    expect(defaultReminder('2026-12-15', '19:00', local('2026-12-15T18:30:00'))).toEqual({ preset: 'hour', enabled: false });
    expect(defaultReminder('2026-12-10', null, local('2026-12-15T08:00:00'))).toEqual({ preset: 'start', enabled: false });
  });
});
