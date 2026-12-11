// Deleting a section keeps what was in it.
//
// The server deletes everything under a folder it deletes, so the items are
// moved to the list first and the section goes only once every move has
// either landed or been queued. The offline queue sends in order and stops at
// the first failure, so a queued move always reaches the server before the
// queued delete that follows it. A move the server refuses stops everything:
// better a section that is still there than items that are not.
export async function deleteSectionKeepingItems({ section, list, items, updateItem, deleteCategory, scope }) {
  const inside = items.filter((i) => String(i.category) === String(section._id));
  const results = await Promise.allSettled(inside.map((i) => updateItem(i._id, { category: list._id })));
  const refused = results.find((r) => r.status === 'rejected' && !r.reason?.queued);
  if (refused) throw refused.reason;
  await deleteCategory(section._id, scope);
}
