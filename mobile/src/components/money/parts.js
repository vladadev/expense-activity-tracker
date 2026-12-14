import { useMemo } from 'react';
import { View, Text } from 'react-native';
import Svg, { Defs, ClipPath, Rect, G } from 'react-native-svg';
import { font } from '../../theme/scale';
import { BlurredText } from '../AmountText';
import { useSettings } from '../../context/SettingsContext';

// The colour savings wear everywhere on Money: a warm gold, so a deposit reads
// as money put aside, apart from the green of income and the ink of spending.
export function savingsGold(theme) {
  return theme.isDark ? '#E9B949' : '#A87B12';
}

// An opaque colour part way from `base` to `hex`: a tint that a shadow
// underneath cannot show through (Android draws elevation behind see-through
// backgrounds). Falls back to the see-through tint when base is not a hex.
export function blend(hex, base, amount) {
  if (!/^#[0-9a-f]{6}$/i.test(base || '')) return tint(hex, amount);
  const a = parseInt(hex.replace('#', ''), 16);
  const b = parseInt(base.replace('#', ''), 16);
  const ch = (shift) => Math.round(((b >> shift) & 255) + (((a >> shift) & 255) - ((b >> shift) & 255)) * amount);
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

export function tint(hex, alpha) {
  const c = hex.replace('#', '');
  const n = parseInt(c, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

// Clip-path ids are global to react-native-svg on Android, not scoped to the
// drawing, so every jar needs its own or the second steals the first's.
let clipSeq = 0;

// A jar, filled to how much is in it against the fullest jar in the house.
export function JarGlyph({ color, share = 0, width = 30, height = 38 }) {
  const id = useMemo(() => `jarClip${++clipSeq}`, []);
  const top = 9;
  const bottom = height - 2;
  const level = top + (bottom - top) * (1 - Math.max(0, Math.min(1, share)));
  const r = width * 0.26;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Defs>
        <ClipPath id={id}>
          <Rect x={3} y={top} width={width - 6} height={bottom - top} rx={r} />
        </ClipPath>
      </Defs>
      <Rect x={width * 0.24} y={2} width={width * 0.52} height={5} rx={2} fill={color} opacity={0.9} />
      <G clipPath={`url(#${id})`}>
        <Rect x={0} y={top} width={width} height={bottom - top} fill={tint(color, 0.12)} />
        <Rect x={0} y={level} width={width} height={bottom - level} fill={color} opacity={0.85} />
        <Rect x={0} y={level} width={width} height={2} fill="#FFFFFF" opacity={0.35} />
      </G>
      <Rect x={3} y={top} width={width - 6} height={bottom - top} rx={r} fill="none" stroke={color} strokeWidth={1.8} />
    </Svg>
  );
}

// A person as the first letter of their name on their colour.
export function Initial({ name, color, size = 18, ring, overlap = false }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: overlap ? -Math.round(size * 0.35) : 0,
        borderWidth: ring ? 1.5 : 0,
        borderColor: ring,
      }}
    >
      <Text style={{ fontFamily: font.display, fontSize: Math.round(size * 0.52), lineHeight: Math.round(size * 0.66), color: '#FFFFFF' }}>
        {String(name || '?').charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

// The household's people, overlapped: what "together" looks like.
export function Pair({ people, size = 18, ring }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {people.slice(0, 3).map((p, i) => (
        <Initial key={p.name} name={p.name} color={p.color} size={size} ring={ring} overlap={i > 0} />
      ))}
    </View>
  );
}

// A figure without its currency, still hidden when amounts are hidden.
export function Plain({ value, signed = false, style, ...rest }) {
  const { formatPlain } = useSettings();
  const sign = signed ? (value > 0 ? '+' : value < 0 ? '−' : '') : value < 0 ? '−' : '';
  return (
    <BlurredText style={style} {...rest}>
      {`${sign}${formatPlain(Math.abs(value))}`}
    </BlurredText>
  );
}
