import { deleteSectionKeepingItems } from '../src/utils/listActions';

// Deleting a section keeps what was in it. The server deletes everything
// under a folder it deletes, so the items have to be moved out first — and
// the deletion must wait until every move has landed or is queued ahead of it.

const list = { _id: 'stan', name: 'Za stan', parent: null };
const section = { _id: 'kuh', name: 'Kuhinja', parent: 'stan' };
const items = [
  { _id: 'a', category: 'kuh', purchased: false },
  { _id: 'b', category: 'kuh', purchased: true },
  { _id: 'c', category: 'stan', purchased: false },
  { _id: 'd', category: 'kup', purchased: false },
];

function recorder(moveResult = () => Promise.resolve()) {
  const calls = [];
  return {
    calls,
    updateItem: jest.fn((id, patch) => {
      calls.push(['move', id, patch.category]);
      return moveResult(id);
    }),
    deleteCategory: jest.fn((id, scope) => {
      calls.push(['delete', id, scope]);
      return Promise.resolve();
    }),
  };
}

describe('deleteSectionKeepingItems', () => {
  it('moves every item of the section to the list before deleting the section', async () => {
    const r = recorder();
    await deleteSectionKeepingItems({ section, list, items, scope: 'wishlist', updateItem: r.updateItem, deleteCategory: r.deleteCategory });
    expect(r.calls).toEqual([
      ['move', 'a', 'stan'],
      ['move', 'b', 'stan'],
      ['delete', 'kuh', 'wishlist'],
    ]);
  });

  it('goes ahead when a move is queued for later', async () => {
    const r = recorder((id) => (id === 'a' ? Promise.reject({ queued: true }) : Promise.resolve()));
    await deleteSectionKeepingItems({ section, list, items, scope: 'wishlist', updateItem: r.updateItem, deleteCategory: r.deleteCategory });
    expect(r.deleteCategory).toHaveBeenCalledWith('kuh', 'wishlist');
  });

  it('stops before deleting when the server refuses a move', async () => {
    const refusal = { response: { status: 500 } };
    const r = recorder((id) => (id === 'b' ? Promise.reject(refusal) : Promise.resolve()));
    await expect(
      deleteSectionKeepingItems({ section, list, items, scope: 'wishlist', updateItem: r.updateItem, deleteCategory: r.deleteCategory })
    ).rejects.toBe(refusal);
    expect(r.deleteCategory).not.toHaveBeenCalled();
  });

  it('deletes an empty section straight away', async () => {
    const r = recorder();
    await deleteSectionKeepingItems({ section, list, items: [items[2]], scope: 'todo', updateItem: r.updateItem, deleteCategory: r.deleteCategory });
    expect(r.calls).toEqual([['delete', 'kuh', 'todo']]);
  });
});
