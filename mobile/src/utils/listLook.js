import { CATEGORY_PALETTE, categoryColor } from './categoryColor';
import { categoryIcon, monogram } from './categoryIcon';

// How a list is drawn on the Lists tab: its colour and its icon.
//
// Both can be picked and are then stored on the list, so the two phones agree.
// Until somebody picks, the colour follows how old the list is among the
// others and the icon is guessed from the name, the way expense categories get theirs.

// The fallback goes by the order the lists were MADE in, not the order they
// are shown in: carrying a list to the top must not repaint it and every list
// it passed. An ObjectId starts with its creation time, so sorting the ids as
// text is sorting by age; neighbours in that order still get different colours.
export function listColor(list, lists = []) {
  if (list?.color) return list.color;
  const byAge = lists.map((l) => String(l._id)).sort();
  const position = byAge.indexOf(String(list?._id));
  if (position !== -1) return CATEGORY_PALETTE[position % CATEGORY_PALETTE.length];
  return categoryColor(list?.name);
}

export function listGlyph(list) {
  return { icon: list?.icon || categoryIcon(list?.name), letters: monogram(list?.name) };
}
