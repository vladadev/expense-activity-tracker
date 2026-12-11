import { CATEGORY_PALETTE, categoryColor } from './categoryColor';
import { categoryIcon, monogram } from './categoryIcon';

// How a list is drawn on the Lists tab: its colour and its icon.
//
// Both can be picked and are then stored on the list, so the two phones agree.
// Until somebody picks, the colour follows the list's place among the others
// and the icon is guessed from the name, the way expense categories get theirs.

export function listColor(list, lists = []) {
  if (list?.color) return list.color;
  const position = lists.findIndex((l) => String(l._id) === String(list?._id));
  if (position !== -1) return CATEGORY_PALETTE[position % CATEGORY_PALETTE.length];
  return categoryColor(list?.name);
}

export function listGlyph(list) {
  return { icon: list?.icon || categoryIcon(list?.name), letters: monogram(list?.name) };
}
