import React, { useMemo } from 'react';
import { Animated } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';
import useFrogClock from '../pond/useFrogClock';
import { leafPath, leafVeins } from '../intro/pondIntroScene';

// The lily pad from the opening, turning: the redesign's "please wait". The
// notch is what makes the turn readable even at 16 px. The turn runs on the
// native driver and stops off screen, in the background, and with motion
// turned off — then the leaf simply rests.

const LEAF = leafPath(40, -100, 3, 64);
const VEINS = leafVeins(40, -100, 3).main.filter((_, i) => i % 2 === 0);
let seq = 0;

export default function LeafLoader({ size = 24 }) {
  const t = useFrogClock(1150);
  const id = useMemo(() => `leaf-loader-${(seq += 1)}`, []);
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const detail = size >= 28;
  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }} accessibilityRole="progressbar">
      <Svg width={size} height={size} viewBox="-46 -46 92 92">
        <Defs>
          <RadialGradient id={id} cx="0.42" cy="0.36" r="0.72">
            <Stop offset="0" stopColor="#7FCB9E" />
            <Stop offset="0.55" stopColor="#3F9A6C" />
            <Stop offset="1" stopColor="#1C6644" />
          </RadialGradient>
        </Defs>
        <G>
          <Path d={LEAF} fill={`url(#${id})`} />
          {detail ? VEINS.map((v, i) => <Path key={i} d={v.d} stroke="#D2F1DE" strokeOpacity="0.4" strokeWidth="1.8" fill="none" />) : null}
          <Path d={LEAF} fill="none" stroke="#0F4A31" strokeOpacity="0.7" strokeWidth={detail ? 2.4 : 4} />
          {detail ? <Circle cx="-12" cy="14" r="3.2" fill="#FFFFFF" opacity="0.55" /> : null}
        </G>
      </Svg>
    </Animated.View>
  );
}
