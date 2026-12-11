import { View, Text } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { shadesFor } from '../../utils/categoryColor';
import { listColor, listGlyph } from '../../utils/listLook';
import { Glyph } from '../category/CategoryTile';
import { font } from '../../theme/scale';

// A list wears a circle in its own colour with its drawing inside; the ring
// round it fills as its things get bought. Without a `progress` there is no
// ring, just the circle (the bar's chip, the picker).

export function ProgressRing({ size, progress, color, trackColor, children }) {
  const stroke = 3;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const on = Math.max(0, Math.min(1, progress)) * c;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={trackColor} strokeWidth={stroke} />
        {on > 0 && (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${on} ${c}`}
          />
        )}
      </Svg>
      {children}
    </View>
  );
}

export default function ListIcon({ list, lists = [], size = 44, progress = null }) {
  const { theme } = useTheme();
  const { base, ink, tint } = shadesFor(listColor(list, lists), theme.isDark);
  const { icon, letters } = listGlyph(list);
  const inner = progress == null ? size : size - 8;
  const face = (
    <View
      style={{
        width: inner,
        height: inner,
        borderRadius: inner / 2,
        backgroundColor: tint,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {icon ? (
        <Glyph name={icon} size={Math.round(inner * 0.5)} color={ink} />
      ) : (
        <Text style={{ fontFamily: font.display, fontSize: Math.round(inner * 0.36), color: ink }}>{letters}</Text>
      )}
    </View>
  );
  if (progress == null) return face;
  return (
    <ProgressRing size={size} progress={progress} color={base} trackColor={tint}>
      {face}
    </ProgressRing>
  );
}
