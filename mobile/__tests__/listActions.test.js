import { deleteSectionKeepingItems } from '../src/utils/listActions';

// Deleting a section keeps what was in it. The server deletes everything
// under a folder it deletes, so the items have to be moved out first — and
// the deletion must wait until every move has landed.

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

  // The offline queue drops a write the server refuses and goes on to the next
  // one, so a queued delete could reach the server ahead of a move that never
  // landed — and take the item with it. The section waits for the connection.
  it('waits instead of deleting when a move is only queued', async () => {
    const r = recorder((id) => (id === 'a' ? Promise.reject({ queued: true }) : Promise.resolve()));
    await expect(
      deleteSectionKeepingItems({ section, list, items, scope: 'wishlist', updateItem: r.updateItem, deleteCategory: r.deleteCategory })
    ).rejects.toEqual({ pending: true });
    expect(r.deleteCategory).not.toHaveBeenCalled();
  });

  it('waits while something in it has not reached the server yet', async () => {
    const r = recorder();
    const withNew = [...items, { _id: 'temp-7', category: 'kuh', purchased: false }];
    await expect(
      deleteSectionKeepingItems({ section, list, items: withNew, scope: 'wishlist', updateItem: r.updateItem, deleteCategory: r.deleteCategory })
    ).rejects.toEqual({ pending: true });
    expect(r.calls).toEqual([]);
  });

  it('waits while other writes are still waiting to be sent', async () => {
    const r = recorder();
    await expect(
      deleteSectionKeepingItems({
        section,
        list,
        items,
        scope: 'wishlist',
        queueBusy: true,
        updateItem: r.updateItem,
        deleteCategory: r.deleteCategory,
      })
    ).rejects.toEqual({ pending: true });
    expect(r.calls).toEqual([]);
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
