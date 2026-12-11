import { useMemo } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet } from "react-native";
import { useTheme } from "../../context/ThemeContext";
import { useSettings } from "../../context/SettingsContext";
import { useCategories } from "../../context/CategoriesContext";
import { useWishlistItems } from "../../context/WishlistItemsContext";
import { shadesFor } from "../../utils/categoryColor";
import { listColor } from "../../utils/listLook";
import { childrenOf, subtreeIds, targetOf } from "../../utils/listModel";
import { Glyph } from "../category/CategoryTile";
import { font, tabular, HIT } from "../../theme/scale";
import ListIcon from "./ListIcon";
import Sheet from "./Sheet";

const styles = StyleSheet.create({
  head: { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 10 },
  title: { fontFamily: font.display, fontSize: 19 },
  sub: { fontFamily: font.body, fontSize: 13, marginTop: 2 },
  card: { marginHorizontal: 12, borderRadius: 18, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: HIT + 6,
    paddingLeft: 12,
    paddingRight: 14,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: HIT,
    paddingLeft: 58,
    paddingRight: 14,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  name: { flex: 1, fontFamily: font.bodySemiBold, fontSize: 15 },
  sectionName: { flex: 1, fontFamily: font.body, fontSize: 14.5 },
  count: { fontFamily: font.body, fontSize: 13, ...tabular },
  newList: {
    marginHorizontal: 12,
    marginTop: 10,
    minHeight: HIT,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
  },
  newListText: { fontFamily: font.bodySemiBold, fontSize: 14 },
});

// "Gde ide?" — every list of this side with its sections beneath, how many
// things wait in each, the current choice in green. Picking one is where the
// bar adds from now on.

export default function TargetSheet({
  visible,
  scope,
  value,
  onPick,
  onNewList,
  onClose,
  only = null,
}) {
  const { theme } = useTheme();
  const { t } = useSettings();
  const { wishlistCategories, todoCategories } = useCategories();
  const { items } = useWishlistItems();
  const categories = scope === "todo" ? todoCategories : wishlistCategories;
  const lists = useMemo(
    () =>
      categories
        .filter((c) => !c.parent)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [categories],
  );
  // Inside an open list the choice is only between that list and its sections.
  const shown = only
    ? lists.filter((l) => String(l._id) === String(only))
    : lists;

  const openIn = useMemo(() => {
    const counts = {};
    for (const item of items) {
      if (item.purchased) continue;
      const id = String(item.category);
      counts[id] = (counts[id] || 0) + 1;
    }
    return counts;
  }, [items]);
  const countOf = (ids) =>
    ids.reduce((n, id) => n + (openIn[String(id)] || 0), 0);

  const chosen = (listId, sectionId) =>
    !!value &&
    String(value.listId) === String(listId) &&
    String(value.sectionId ?? "") === String(sectionId ?? "");
  const green = theme.isDark ? "rgba(61,190,155,0.14)" : "#E9F6F1";
  const line = {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.border,
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
      {(close) => (
        <>
          <View style={styles.head}>
            <Text style={[styles.title, { color: theme.text }]}>
              {t("lists.whereTo")}
            </Text>
            <Text style={[styles.sub, { color: theme.textSecondary }]}>
              {t("lists.whereToHint")}
            </Text>
          </View>
          <ScrollView
            style={{ flexGrow: 0, flexShrink: 1 }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={[styles.card, { backgroundColor: theme.surface }]}>
              {shown.map((list, i) => {
                const sections = childrenOf(categories, list._id);
                const { base, ink } = shadesFor(
                  listColor(list, lists),
                  theme.isDark,
                );
                const onList = chosen(list._id, null);
                return (
                  <View key={list._id} style={i > 0 && line}>
                    <Pressable
                      onPress={() => {
                        onPick(targetOf(list));
                        close();
                      }}
                      style={[styles.row, onList && { backgroundColor: green }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: onList }}
                    >
                      <ListIcon list={list} lists={lists} size={32} />
                      <Text
                        style={[
                          styles.name,
                          { color: onList ? theme.primary : theme.text },
                        ]}
                        numberOfLines={1}
                      >
                        {list.name}
                      </Text>
                      {onList ? (
                        <Glyph
                          name="check"
                          size={18}
                          color={theme.primary}
                          strokeWidth={2.6}
                        />
                      ) : (
                        <Text
                          style={[styles.count, { color: theme.textSecondary }]}
                        >
                          {countOf(subtreeIds(categories, list._id))}
                        </Text>
                      )}
                    </Pressable>
                    {sections.map((section) => {
                      const on = chosen(list._id, section._id);
                      return (
                        <Pressable
                          key={section._id}
                          onPress={() => {
                            onPick(targetOf(list, section));
                            close();
                          }}
                          style={[
                            styles.sectionRow,
                            line,
                            on && { backgroundColor: green },
                          ]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={`${list.name}, ${section.name}`}
                        >
                          <View
                            style={[styles.dot, { backgroundColor: base }]}
                          />
                          <Text
                            style={[
                              styles.sectionName,
                              { color: on ? theme.primary : ink },
                            ]}
                            numberOfLines={1}
                          >
                            {section.name}
                          </Text>
                          {on ? (
                            <Glyph
                              name="check"
                              size={18}
                              color={theme.primary}
                              strokeWidth={2.6}
                            />
                          ) : (
                            <Text
                              style={[
                                styles.count,
                                { color: theme.textSecondary },
                              ]}
                            >
                              {countOf([section._id])}
                            </Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                );
              })}
            </View>
            {!only && (
              <Pressable
                onPress={() => {
                  close();
                  onNewList?.();
                }}
                style={[
                  styles.newList,
                  { borderColor: theme.isDark ? theme.border : "#CFCBC0" },
                ]}
                accessibilityRole="button"
              >
                <Glyph
                  name="plus"
                  size={18}
                  color={theme.primary}
                  strokeWidth={2.2}
                />
                <Text style={[styles.newListText, { color: theme.primary }]}>
                  {t("lists.newList")}
                </Text>
              </Pressable>
            )}
          </ScrollView>
        </>
      )}
    </Sheet>
  );
}
