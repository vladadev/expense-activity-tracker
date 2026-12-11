// Deleting a section keeps what was in it.
//
// The server deletes everything under a folder it deletes, so the items are
// moved to the list first, and the section goes only once every move has
// LANDED. A move that is merely queued is not enough: the offline queue drops
// a write the server refuses and carries on with the next, so a queued delete
// could reach the server ahead of a move that never made it — and take the
// item with it. For the same reason nothing is started while an item in the
// section has no server id yet, or while other writes are still waiting.
// Then the caller is told `{ pending: true }`, and the section stays: better a
// section that is still there than items that are not.
export async function deleteSectionKeepingItems({ section, list, items, updateItem, deleteCategory, scope, queueBusy = false }) {
  const inside = items.filter((i) => String(i.category) === String(section._id));
  if (queueBusy || inside.some((i) => String(i._id).startsWith('temp-'))) throw { pending: true };
  const results = await Promise.allSettled(inside.map((i) => updateItem(i._id, { category: list._id })));
  const refused = results.find((r) => r.status === 'rejected' && !r.reason?.queued);
  if (refused) throw refused.reason;
  if (results.some((r) => r.status === 'rejected')) throw { pending: true };
  await deleteCategory(section._id, scope);
}
