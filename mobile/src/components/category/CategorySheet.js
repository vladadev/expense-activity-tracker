import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Animated,
  PanResponder,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { categoryShades } from '../../utils/categoryColor';
import { plainText } from '../../utils/categoryIcon';
import useKeyboardHeight from '../../utils/useKeyboardHeight';
import CategoryTile, { Glyph } from './CategoryTile';
import { font, space, HIT } from '../../theme/scale';

// Every category, for when the eight on the form are not the one you want.
//
// It is a sheet rather than the grid growing in place: a household can make
// forty categories, and a form that grows with them pushes the save button and
// everything else off the screen. Here the list scrolls inside itself, in the
// household's alphabetical order, with a search on top and the letters down
// the side to jump through it — the way a phone's contact list is read.

const ROW = 50;

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,32,28,0.42)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden' },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 10, marginBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, paddingHorizontal: space.md, marginBottom: space.sm + 4 },
  title: { fontFamily: font.display, fontSize: 20 },
  count: { fontSize: 13 },
  edit: { minHeight: 36, justifyContent: 'center' },
  editText: { fontFamily: font.bodySemiBold, fontSize: 13 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 12, marginHorizontal: space.md, paddingHorizontal: 12, marginBottom: 4 },
  searchInput: { flex: 1, fontSize: 15, padding: 0, fontFamily: font.body },
  body: { flex: 1, flexDirection: 'row' },
  list: { paddingLeft: 6, paddingRight: 4, paddingBottom: space.md },
  letter: { fontFamily: font.monoMedium, fontSize: 11, letterSpacing: 1, paddingHorizontal: 10, paddingTop: 10, paddingBottom: 2 },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingHorizontal: 10, borderRadius: 12 },
  name: { flex: 1, fontSize: 15 },
  often: { fontSize: 11 },
  check: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  none: { textAlign: 'center', paddingVertical: space.xl, fontSize: 14 },
  rail: { width: 24, paddingVertical: 10, justifyContent: 'space-around', alignItems: 'center' },
  railLetter: { fontFamily: font.monoMedium, fontSize: 10.5 },
  foot: { paddingHorizontal: space.md, paddingTop: 10, paddingBottom: 18, borderTopWidth: StyleSheet.hairlineWidth },
  add: { height: HIT, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  addText: { fontFamily: font.bodySemiBold, fontSize: 15 },
});

function letterOf(name) {
  const first = String(name).trim()[0] || '#';
  return first.toUpperCase();
}

export default function CategorySheet({ visible, names, categories, frequent, value, onPick, onClose, onManage }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const { height } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const [query, setQuery] = useState('');
  const sheetHeight = Math.round(height * 0.86);
  const slide = useRef(new Animated.Value(sheetHeight)).current;
  const scroller = useRef(null);
  const sectionY = useRef({});
  const [railHeight, setRailHeight] = useState(0);

  useEffect(() => {
    if (visible) {
      setQuery('');
      slide.setValue(sheetHeight);
      Animated.spring(slide, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
    }
  }, [visible, sheetHeight, slide]);

  function close() {
    Animated.timing(slide, { toValue: sheetHeight, duration: 180, useNativeDriver: true }).start(() => onClose());
  }

  // Dragging the top of the sheet down puts it away, as the handle promises.
  const drag = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => slide.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 90 || g.vy > 1) close();
          else Animated.spring(slide, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slide, sheetHeight]
  );

  const sorted = useMemo(() => [...names].sort((a, b) => plainText(a).localeCompare(plainText(b))), [names]);
  const q = plainText(query.trim());
  const found = q ? sorted.filter((n) => plainText(n).includes(q)) : sorted;
  const sections = useMemo(() => {
    const out = [];
    for (const n of found) {
      const l = letterOf(n);
      if (!out.length || out[out.length - 1].letter !== l) out.push({ letter: l, names: [] });
      out[out.length - 1].names.push(n);
    }
    return out;
  }, [found]);
  const letters = sections.map((s) => s.letter);

  function jumpTo(y) {
    if (!railHeight || !letters.length) return;
    const i = Math.max(0, Math.min(letters.length - 1, Math.floor((y / railHeight) * letters.length)));
    const top = sectionY.current[letters[i]];
    if (top != null) scroller.current?.scrollTo({ y: top, animated: false });
  }

  function pick(name) {
    onPick(name);
    close();
  }

  const quiet = theme.isDark ? theme.background : '#F4F2EC';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close} accessibilityRole="button" accessibilityLabel={t('common.close')} />
      <Animated.View
        style={[
          styles.sheet,
          { height: sheetHeight, backgroundColor: theme.surface, transform: [{ translateY: slide }], paddingBottom: keyboard },
        ]}
      >
        <View {...drag.panHandlers}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <View style={styles.head}>
            <Text style={[styles.title, { color: theme.text }]}>{t('categorySheet.title')}</Text>
            <Text style={[styles.count, { color: theme.textSecondary }]}>{names.length}</Text>
            <View style={{ flex: 1 }} />
            <Pressable onPress={onManage} hitSlop={8} accessibilityRole="button" style={styles.edit}>
              <Text style={[styles.editText, { color: theme.primary }]}>{t('receipt.edit')}</Text>
            </Pressable>
          </View>
          <View style={[styles.search, { backgroundColor: quiet }]}>
            <Glyph name="search" size={18} color={theme.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('categorySheet.search')}
              placeholderTextColor={theme.textSecondary}
              style={[styles.searchInput, { color: theme.text }]}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel={t('categorySheet.search')}
            />
          </View>
        </View>

        <View style={styles.body}>
          <ScrollView ref={scroller} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
            {sections.map((section) => (
              <View key={section.letter} onLayout={(e) => (sectionY.current[section.letter] = e.nativeEvent.layout.y)}>
                {!q && <Text style={[styles.letter, { color: theme.textSecondary }]}>{section.letter}</Text>}
                {section.names.map((name) => {
                  const on = name === value;
                  const { tint } = categoryShades(name, categories, theme.isDark);
                  return (
                    <Pressable
                      key={name}
                      onPress={() => pick(name)}
                      style={[styles.row, on && { backgroundColor: tint }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <CategoryTile name={name} categories={categories} size={32} solid={on} />
                      <Text numberOfLines={1} style={[styles.name, { color: theme.text, fontFamily: on ? font.bodySemiBold : font.body }]}>
                        {name}
                      </Text>
                      {!on && frequent.includes(name) && (
                        <Text style={[styles.often, { color: theme.textSecondary }]}>{t('categorySheet.frequent')}</Text>
                      )}
                      {on && (
                        <View style={[styles.check, { backgroundColor: theme.primary }]}>
                          <Glyph name="check" size={13} color="#FFFFFF" strokeWidth={3} />
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
            {found.length === 0 && <Text style={[styles.none, { color: theme.textSecondary }]}>{t('categorySheet.none')}</Text>}
          </ScrollView>

          {/* Slide a finger down the letters to run through the list. */}
          {!q && letters.length > 6 && (
            <View
              style={styles.rail}
              onLayout={(e) => setRailHeight(e.nativeEvent.layout.height)}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={(e) => jumpTo(e.nativeEvent.locationY)}
              onResponderMove={(e) => jumpTo(e.nativeEvent.locationY)}
              accessibilityLabel={t('categorySheet.jump')}
            >
              {letters.map((l) => (
                <Text key={l} pointerEvents="none" style={[styles.railLetter, { color: theme.primary }]}>
                  {l}
                </Text>
              ))}
            </View>
          )}
        </View>

        <View style={[styles.foot, { borderTopColor: theme.border }]}>
          <Pressable onPress={onManage} style={[styles.add, { borderColor: theme.border }]} accessibilityRole="button">
            <Glyph name="plus" size={18} color={theme.primary} strokeWidth={2.2} />
            <Text style={[styles.addText, { color: theme.primary }]}>{t('categorySheet.new')}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </Modal>
  );
}
