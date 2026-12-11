import { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useSettings } from '../../context/SettingsContext';
import { useCategories } from '../../context/CategoriesContext';
import { useToast } from '../Toast';
import { CATEGORY_PALETTE, shadesFor } from '../../utils/categoryColor';
import { categoryIcon } from '../../utils/categoryIcon';
import { listColor } from '../../utils/listLook';
import { Glyph } from '../category/CategoryTile';
import { font, HIT } from '../../theme/scale';
import ListIcon from './ListIcon';
import Sheet from './Sheet';

// The drawings a list can wear. Fourteen, so they fit two rows of seven.
export const LIST_ICONS = [
  'basket',
  'cart',
  'home',
  'gift',
  'shirt',
  'bag',
  'car',
  'heart',
  'sun',
  'book',
  'paw',
  'baby',
  'ticket',
  'wrench',
];

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 4 },
  title: { fontFamily: font.display, fontSize: 19, marginBottom: 14 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  nameInput: { flex: 1, height: 52, borderRadius: 14, paddingHorizontal: 14, fontFamily: font.bodyMedium, fontSize: 16 },
  label: { fontFamily: font.bodySemiBold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: 18 },
  // Seven to a row whatever the width, so the fourteen make two even rows.
  cell: { width: `${100 / 7}%`, alignItems: 'center' },
  iconCell: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  colors: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 22 },
  swatch: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  done: { height: HIT + 4, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontFamily: font.bodySemiBold, fontSize: 15.5, color: '#FFFFFF' },
});

// "Nova lista", and — given a `list` — that list's icon and colour. The icon
// follows the name as it is typed (Namirnice → basket) until one is picked;
// the colour starts as the one the list would get anyway.

export default function NewListSheet({ visible, scope, list = null, onDone, onClose }) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const toast = useToast();
  const { wishlistCategories, todoCategories, addCategory, updateCategory } = useCategories();
  const categories = scope === 'todo' ? todoCategories : wishlistCategories;
  const lists = categories.filter((c) => !c.parent);

  const [name, setName] = useState('');
  const [icon, setIcon] = useState(null);
  const [color, setColor] = useState(CATEGORY_PALETTE[0]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(list ? list.name : '');
    setIcon(list?.icon ?? null);
    // The colour the list is drawn in now, so saving only an icon does not
    // repaint it; a new list is the newest, so it takes the next colour.
    setColor(list ? listColor(list, lists) : CATEGORY_PALETTE[lists.length % CATEGORY_PALETTE.length]);
    setBusy(false);
    // Only on opening: what is typed afterwards is the person's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const shownIcon = icon || categoryIcon(name);
  const preview = { _id: 'preview', name: name || '?', icon: shownIcon, color };
  const { tint, ink } = shadesFor(color, theme.isDark);
  const quiet = theme.isDark ? theme.background : '#FFFFFF';
  const canSave = list ? true : name.trim().length > 0;

  async function save(close) {
    if (!canSave || busy) return;
    setBusy(true);
    try {
      if (list) {
        await updateCategory(list._id, scope, { icon: icon ?? null, color });
        close();
        onDone?.(list);
      } else {
        const created = await addCategory(scope, name.trim(), null, { icon: shownIcon, color });
        close();
        onDone?.(created);
      }
    } catch (err) {
      setBusy(false);
      if (err?.queued) close();
      else toast.error(t('toast.saveFailed'));
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      {(close) => (
        <View style={styles.body}>
          <Text style={[styles.title, { color: theme.text }]}>{list ? t('lists.iconAndColor') : t('lists.newList')}</Text>
          <View style={styles.nameRow}>
            <ListIcon list={preview} size={48} />
            {list ? (
              <Text style={[styles.title, { flex: 1, marginBottom: 0, color: theme.text }]} numberOfLines={1}>
                {list.name}
              </Text>
            ) : (
              <TextInput
                value={name}
                onChangeText={setName}
                autoFocus
                placeholder={t('lists.newListPlaceholder')}
                placeholderTextColor={theme.textSecondary}
                style={[styles.nameInput, { backgroundColor: quiet, color: theme.text }]}
                returnKeyType="done"
                onSubmitEditing={() => save(close)}
                maxLength={40}
                accessibilityLabel={t('lists.newListPlaceholder')}
              />
            )}
          </View>

          <Text style={[styles.label, { color: theme.textSecondary }]}>{t('lists.icon')}</Text>
          <View style={styles.grid}>
            {LIST_ICONS.map((name_) => {
              const on = shownIcon === name_;
              return (
                <View key={name_} style={styles.cell}>
                  <Pressable
                    onPress={() => setIcon(name_)}
                    hitSlop={3}
                    style={[styles.iconCell, { backgroundColor: on ? tint : quiet }]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={name_}
                  >
                    <Glyph name={name_} size={21} color={on ? ink : theme.textSecondary} />
                  </Pressable>
                </View>
              );
            })}
          </View>

          <Text style={[styles.label, { color: theme.textSecondary }]}>{t('lists.color')}</Text>
          <View style={styles.colors}>
            {CATEGORY_PALETTE.map((c) => {
              const on = c === color;
              return (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  hitSlop={4}
                  style={[styles.ring, { borderColor: on ? c : 'transparent' }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={c}
                >
                  <View style={[styles.swatch, { backgroundColor: c }]} />
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => save(close)}
            disabled={!canSave || busy}
            style={[styles.done, { backgroundColor: canSave ? theme.primary : theme.isDark ? '#2A3A34' : '#BFD3CC' }]}
            accessibilityRole="button"
          >
            <Text style={styles.doneText}>{list ? t('lists.saveLook') : t('lists.createList')}</Text>
          </Pressable>
        </View>
      )}
    </Sheet>
  );
}
