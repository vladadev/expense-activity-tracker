import { mergeRefreshed, settleAdded } from '../src/utils/itemMerge';

describe('mergeRefreshed', () => {
  it('keeps an item still on its way to the server', () => {
    const prev = [{ _id: 'a' }, { _id: 'temp-1', title: 'Mleko' }];
    expect(mergeRefreshed(prev, [{ _id: 'a' }], new Set(['temp-1']))).toEqual([{ _id: 'a' }, { _id: 'temp-1', title: 'Mleko' }]);
  });
  it('lets go of a stand-in whose save is not in flight (queued offline, sent later)', () => {
    expect(mergeRefreshed([{ _id: 'temp-2' }], [{ _id: 'b' }], new Set())).toEqual([{ _id: 'b' }]);
  });
  it('takes the server copy for everything else', () => {
    expect(mergeRefreshed([{ _id: 'a', title: 'old' }], [{ _id: 'a', title: 'new' }], new Set())).toEqual([{ _id: 'a', title: 'new' }]);
  });
});

describe('settleAdded', () => {
  it('replaces the stand-in with the saved item', () => {
    expect(settleAdded([{ _id: 'temp-1' }], 'temp-1', { _id: 'x' })).toEqual([{ _id: 'x' }]);
  });
  it('adds the saved item when a reload already dropped the stand-in', () => {
    expect(settleAdded([{ _id: 'a' }], 'temp-1', { _id: 'x' })).toEqual([{ _id: 'a' }, { _id: 'x' }]);
  });
  it('does not add it twice when the reload already brought it', () => {
    expect(settleAdded([{ _id: 'x' }], 'temp-1', { _id: 'x' })).toEqual([{ _id: 'x' }]);
  });
});
