// A colour per expense category, the same one on every screen.
//
// The breakdowns used to colour categories by their rank in whatever was being
// shown, so "Food" was green on the month and orange on a day, and the largest
// category was always blue — the first person's colour, which made one
// person's fuel look like the other's.
//
// Now the colour follows the category's position in the household's own list,
// as personColor follows a member's position, and the palette leaves out the
// blue and the pink the first two people wear.

export const CATEGORY_PALETTE = [
  '#F59E0B', // amber
  '#10B981', // emerald
  '#EF4444', // red
  '#8B5CF6', // violet
  '#06B6D4', // cyan
  // Brown rather than orange, and no ochre: both sat beside amber, and on the
  // emulator "Gifts" and "Fuel" read as one colour.
  '#92400E', // brown
  '#65A30D', // lime
  '#0D9488', // teal
  '#64748B', // slate
];

function hashIndex(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % CATEGORY_PALETTE.length;
}

// `categories` is the household's category list, in its own order — the
// objects from CategoriesContext or plain names. A name not in it (a category
// since deleted, or a list not loaded yet) falls back to a hash: stable, if
// not guaranteed to differ from its neighbours.
export function categoryColor(name, categories = []) {
  const key = String(name || '').trim().toLowerCase();
  const names = categories.map((c) => String(typeof c === 'string' ? c : c?.name || '').trim().toLowerCase());
  const position = names.indexOf(key);
  if (position !== -1) return CATEGORY_PALETTE[position % CATEGORY_PALETTE.length];
  return CATEGORY_PALETTE[hashIndex(key)];
}
