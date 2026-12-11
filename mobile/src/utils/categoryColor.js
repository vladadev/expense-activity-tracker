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

// The same colour in the three strengths a picker needs: `base` fills a chosen
// tile, `ink` draws on the pale `tint` of one that is not chosen. On a light
// page the ink is a darker shade, because amber and lime on their own tints are
// too faint to read; at night the tint is the colour itself, dimmed, and the
// ink is a lighter shade of it.
const SHADES = {
  '#F59E0B': { ink: '#B45309', tint: '#FEF3C7', night: '#FBBF24' },
  '#10B981': { ink: '#047857', tint: '#D1FAE5', night: '#34D399' },
  '#EF4444': { ink: '#B91C1C', tint: '#FEE2E2', night: '#F87171' },
  '#8B5CF6': { ink: '#6D28D9', tint: '#EDE9FE', night: '#A78BFA' },
  '#06B6D4': { ink: '#0E7490', tint: '#CFFAFE', night: '#22D3EE' },
  '#92400E': { ink: '#92400E', tint: '#F5E6D8', night: '#E0A872' },
  '#65A30D': { ink: '#4D7C0F', tint: '#ECFCCB', night: '#A3E635' },
  '#0D9488': { ink: '#0F766E', tint: '#CCFBF1', night: '#2DD4BF' },
  '#64748B': { ink: '#475569', tint: '#E2E8F0', night: '#94A3B8' },
};

export function categoryShades(name, categories = [], isDark = false) {
  return shadesFor(categoryColor(name, categories), isDark);
}

// The same three strengths for a colour already chosen — a list's own.
export function shadesFor(base, isDark = false) {
  const shade = SHADES[base] || { ink: base, tint: `${base}22`, night: base };
  return isDark ? { base, ink: shade.night, tint: `${base}33` } : { base, ink: shade.ink, tint: shade.tint };
}
