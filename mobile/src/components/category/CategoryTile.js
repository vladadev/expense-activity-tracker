import React from 'react';
import { View, Text } from 'react-native';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { categoryShades } from '../../utils/categoryColor';
import { categoryIcon, monogram } from '../../utils/categoryIcon';
import { font } from '../../theme/scale';

// The square a category is recognised by: its drawing on its own colour.
// Drawn here rather than taken from an icon font, because the set is ours —
// the same strokes as the canvas — and the icon fonts the app has would add
// a second drawing style beside the tab bar's.

const PARTS = {
  fuel: ['M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15', 'M3 20h12', 'M4 10h10', 'M14 8l3 2v7a1.5 1.5 0 0 0 3 0V9l-3-3'],
  palette: ['M12 3a9 9 0 0 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.2 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z', ['c', 7.5, 11, 1], ['c', 10, 7, 1], ['c', 14.5, 7, 1]],
  basket: ['M3 10h18l-2 10H5L3 10Z', 'M7 10l4-6', 'M17 10l-4-6', 'M9 14v3', 'M15 14v3'],
  shirt: ['M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3Z'],
  dots: [['f', 6, 12, 1.2], ['f', 12, 12, 1.2], ['f', 18, 12, 1.2]],
  gift: ['M4 11h16v9H4z', 'M3 7h18v4H3z', 'M12 7v13', 'M12 7c-1.5-3-5-3-5-1s3 1 5 1c2 0 5 1 5-1s-3.5-2-5 1'],
  case: [['r', 3, 7, 18, 13, 2], 'M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2', 'M3 12h18'],
  receipt: ['M6 3h12v18l-3-2-3 2-3-2-3 2V3Z', 'M9 8h6', 'M9 12h6', 'M9 16h3'],
  home: ['M4 11 12 4l8 7', 'M6 9.5V20h12V9.5', 'M10 20v-5h4v5'],
  phone: [['r', 7, 3, 10, 18, 2], 'M11 18h2'],
  pill: ['M8.5 4.5a4 4 0 0 1 5.7 5.7l-4 4a4 4 0 0 1-5.7-5.7l4-4Z', 'M6.5 6.5l5.7 5.7', 'M15 13h5', 'M17.5 10.5v5'],
  wrench: ['M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-2.5 2.5-2.5Z'],
  card: [['r', 3, 6, 18, 12, 2], 'M3 10h18', 'M7 15h3'],
  baby: [['c', 12, 8, 4], 'M5 21a7 7 0 0 1 14 0'],
  cup: ['M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V8Z', 'M16 10h1.5a2.5 2.5 0 0 1 0 5H16', 'M9 3v2', 'M12 3v2'],
  paw: [['c', 7, 10, 1.6], ['c', 11, 6.5, 1.6], ['c', 15.5, 7.5, 1.6], ['c', 18, 11.5, 1.6], 'M8.5 18c0-3 2-5.5 4-5.5s4 2.5 4 5c0 1.5-1 2.5-2.5 2.5-1 0-1-.5-2-.5s-1.5.5-2.5.5c-1 0-1-1-1-2Z'],
  key: [['c', 8, 14, 4], 'm11 11 8-8', 'm16 6 2 2'],
  wifi: ['M4 9a12 12 0 0 1 16 0', 'M7 12.5a7.5 7.5 0 0 1 10 0', 'M10 16a3 3 0 0 1 4 0', ['f', 12, 19, 0.8]],
  fork: ['M7 3v8', 'M5 3v4a2 2 0 0 0 4 0V3', 'M7 11v10', 'M17 3c-2 0-3 2-3 5s1 4 3 4v9'],
  ticket: ['M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7Z', 'M14 7v10'],
  dumbbell: ['M6 7v10', 'M18 7v10', 'M3 10v4', 'M21 10v4', 'M6 12h12'],
  book: ['M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Z', 'M5 17a3 3 0 0 1 3-3h10'],
  shield: ['M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z'],
  scissors: [['c', 6, 6, 2.5], ['c', 6, 18, 2.5], 'M8 7.5 20 17', 'M8 16.5 20 7'],
  repeat: ['M4 11V9a3 3 0 0 1 3-3h12', 'm16 3 3 3-3 3', 'M20 13v2a3 3 0 0 1-3 3H5', 'm8 21-3-3 3-3'],
  leaf: ['M5 19c0-8 5-14 15-14 0 10-6 15-14 15', 'M5 19 13 11'],
  car: ['M5 16v3', 'M19 16v3', 'M3 16h18v-4l-2.5-5h-13L3 12v4Z', 'M3 12h18'],
  cap: ['m2 9 10-5 10 5-10 5L2 9Z', 'M6 11v5c3 2 9 2 12 0v-5'],
  cart: [['c', 9, 20, 1.3], ['c', 17, 20, 1.3], 'M3 4h2l2.5 11h11L21 8H6.2'],
  grid: [['r', 4, 4, 6, 6, 1.5], ['r', 14, 4, 6, 6, 1.5], ['r', 4, 14, 6, 6, 1.5], ['r', 14, 14, 6, 6, 1.5]],
  check: ['m5 12.5 4.5 4.5L19 7.5'],
  crown: ['m4 8 4 4 4-6 4 6 4-4-1.5 10h-13Z'],
  removePerson: [['c', 10, 8.5, 3.8], 'M3 20c.8-3.8 3.5-6 7-6 1.5 0 2.9.4 4 1.1', 'm16.5 16.5 4 4', 'm20.5 16.5-4 4'],
  search: [['c', 11, 11, 6.5], 'm20 20-4.2-4.2'],
  plus: ['M12 5v14', 'M5 12h14'],
  down: ['m6 9 6 6 6-6'],
  // For lists, which are picked from a row of drawings rather than guessed.
  bag: ['M5 8h14l-1 12H6L5 8Z', 'M9 8V6a3 3 0 0 1 6 0v2'],
  heart: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z'],
  sun: [['c', 12, 12, 4], 'M12 2.5v2', 'M12 19.5v2', 'M2.5 12h2', 'M19.5 12h2', 'm5.3 5.3 1.4 1.4', 'm17.3 17.3 1.4 1.4', 'm5.3 18.7 1.4-1.4', 'm17.3 6.7 1.4-1.4'],
  bell: ['M6 9.5a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13.5 6 9.5Z', 'M10.2 18.5a2 2 0 0 0 3.6 0'],
  bellOff: ['M6 9.5a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13.5 6 9.5Z', 'M10.2 18.5a2 2 0 0 0 3.6 0', 'M4 4l16 16'],
  minus: ['M5 12h14'],
  arrowDown: ['M12 5v14', 'm6 13 6 6 6-6'],
  arrowUp: ['M12 19V5', 'm6 11 6-6 6 6'],
  jar: ['M8 3.5h8', 'M7.5 6h9', 'M7 6c-1.5 1.5-2 3-2 5v7a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18v-7c0-2-.5-3.5-2-5'],
  // An entry that has not reached the server: waiting, refused, a question.
  cloudOff: ['M7 18h10a4 4 0 0 0 2.6-7', 'M16.7 9.2A6 6 0 0 0 9 6', 'M6.6 8.2A5 5 0 0 0 7 18', 'm4 4 16 16'],
  alert: [['c', 12, 12, 8.5], 'M12 7.8v5', ['f', 12, 16, 1.1]],
  help: [['c', 12, 12, 8.5], 'M9.7 9.6a2.4 2.4 0 1 1 3.3 2.3c-.7.3-1 .8-1 1.6', ['f', 12, 16.4, 1.1]],
  refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'],
  doneLists: [['c', 12, 12, 8.5], 'm8.5 12.2 2.4 2.4 4.6-4.9'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  note: ['M5 6h14', 'M5 11h14', 'M5 16h9'],
  trash: ['M4.5 7h15', 'M9.5 7V5h5v2', 'M6.5 7l1 13h9l1-13'],
  arrow: ['M5 12h14', 'm13 6 6 6-6 6'],
  x: ['M6 6l12 12', 'M18 6 6 18'],
  chev: ['m9 6 6 6-6 6'],
  clock: [['c', 12, 12, 8], 'M12 8v4l3 2'],
  calendar: [['r', 3.5, 5, 17, 15.5, 3], 'M3.5 10h17', 'M8 3v4', 'M16 3v4'],
  tag: ['M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9-8-8Z', ['c', 8, 8, 1.4]],
  pencil: ['M4 20h4L19 9l-4-4L4 16v4Z', 'm13.5 6.5 4 4'],
  layers: ['M4 7h16', 'M4 12h10', 'M4 17h16', 'M18 10v4', 'M16 12h4'],
  swatch: [['c', 12, 12, 8], 'M12 4a8 8 0 0 0 0 16Z'],
  sort: ['M7 5v14', 'm4 16 3 3 3-3', 'M17 19V5', 'm14 8 3-3 3 3'],
  share: ['M12 15V4', 'm8 8 4-4 4 4', 'M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6'],
  download: ['M12 4v11', 'm8 11 4 4 4-4', 'M5 19.5h14'],
  external: ['M13.5 4.5h6v6', 'm19.5 4.5-9 9', 'M17.5 14v4a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V8A1.5 1.5 0 0 1 6 6.5h4'],
  folder: ['M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2.2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5V7Z'],
  move: ['M4 12h12', 'm12 8 4 4-4 4', 'M20 5v14'],
};

export function Glyph({ name, size = 20, color, strokeWidth = 1.8 }) {
  const parts = PARTS[name];
  if (!parts) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {parts.map((p, i) => {
        if (typeof p === 'string') return <Path key={i} d={p} />;
        const [kind, a, b, c, d, e] = p;
        if (kind === 'r') return <Rect key={i} x={a} y={b} width={c} height={d} rx={e} />;
        return <Circle key={i} cx={a} cy={b} r={c} fill={kind === 'f' ? color : 'none'} />;
      })}
    </Svg>
  );
}

export default function CategoryTile({ name, categories, size = 32, solid = false }) {
  const { theme } = useTheme();
  const { base, ink, tint } = categoryShades(name, categories, theme.isDark);
  const icon = categoryIcon(name);
  const fg = solid ? '#FFFFFF' : ink;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.31),
        backgroundColor: solid ? base : tint,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {icon ? (
        <Glyph name={icon} size={Math.round(size * 0.56)} color={fg} />
      ) : (
        <Text style={{ fontFamily: font.display, fontSize: Math.round(size * 0.4), color: fg }}>{monogram(name)}</Text>
      )}
    </View>
  );
}
