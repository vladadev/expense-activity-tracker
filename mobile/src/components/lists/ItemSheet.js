import { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Switch,
  Linking,
  StyleSheet,
} from "react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useTheme } from "../../context/ThemeContext";
import { useSettings } from "../../context/SettingsContext";
import { useCategories } from "../../context/CategoriesContext";
import { useWishlistItems } from "../../context/WishlistItemsContext";
import {
  usePersonColor,
  usePersonName,
} from "../../context/PersonColorsContext";
import { useToast } from "../Toast";
import { CURRENCIES } from "../../config/categories";
import { cleanAmount } from "../../utils/amountInput";
import { targetLabel, targetOf } from "../../utils/listModel";
import { Glyph } from "../category/CategoryTile";
import { font, HIT } from "../../theme/scale";
import Sheet from "./Sheet";
import TargetSheet from "./TargetSheet";
import { whenText } from "./SoonList";

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16 },
  title: {
    fontFamily: font.display,
    fontSize: 22,
    lineHeight: 28,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  byline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 4,
    marginTop: 4,
    marginBottom: 14,
  },
  avatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: font.bodySemiBold,
    fontSize: 10.5,
    color: "#FFFFFF",
  },
  bylineText: { fontFamily: font.body, fontSize: 13 },
  card: { borderRadius: 16, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: HIT + 4,
    paddingHorizontal: 14,
  },
  label: { width: 64, fontFamily: font.body, fontSize: 13.5 },
  input: {
    flex: 1,
    minHeight: HIT,
    fontFamily: font.body,
    fontSize: 15,
    paddingVertical: 10,
  },
  currency: {
    height: 32,
    borderRadius: 16,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  currencyText: { fontFamily: font.bodySemiBold, fontSize: 13 },
  value: { flex: 1, fontFamily: font.body, fontSize: 15 },
  actions: { flexDirection: "row", gap: 10, marginTop: 16 },
  done: {
    flex: 1,
    height: HIT + 4,
    borderRadius: 16,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  doneText: { fontFamily: font.bodySemiBold, fontSize: 15.5, color: "#FFFFFF" },
  bin: {
    width: HIT + 4,
    height: HIT + 4,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});

function snapshot(item) {
  return {
    title: item.title || "",
    price: item.price != null ? String(item.price) : "",
    currency: item.currency || null,
    link: item.link || "",
    notes: item.notes || "",
    reminderEnabled: !!item.reminderEnabled,
    reminderAt: item.reminderAt ? new Date(item.reminderAt) : null,
    category: String(item.category),
  };
}

// One thing's details, from below. Everything is edited where it stands and
// nothing has a Save button: when the sheet goes away, whatever changed goes
// to the server in one call. "Kupljeno" ticks it and closes; the bin deletes
// it with a "Vrati".

export default function ItemSheet({ item, scope, visible, onClose }) {
  const { theme } = useTheme();
  const { t, language, currency: homeCurrency } = useSettings();
  const { wishlistCategories, todoCategories } = useCategories();
  const { updateItem, deleteItem, addItem } = useWishlistItems();
  const colorOf = usePersonColor();
  const nameOf = usePersonName();
  const toast = useToast();
  const categories = scope === "todo" ? todoCategories : wishlistCategories;

  const [draft, setDraft] = useState(() => (item ? snapshot(item) : null));
  const [moving, setMoving] = useState(false);
  const original = useRef(null);
  const settled = useRef(false);

  useEffect(() => {
    if (!visible || !item) return;
    const start = snapshot(item);
    original.current = start;
    settled.current = false;
    setDraft(start);
    // Only on opening: what is typed afterwards is the person's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!item || !draft) return null;
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  function changes() {
    const was = original.current;
    if (!was) return {};
    const out = {};
    const title = draft.title.trim();
    if (title && title !== was.title) out.title = title;
    const price = draft.price ? Number(cleanAmount(draft.price)) : null;
    const wasPrice = was.price ? Number(was.price) : null;
    const currency = price != null ? draft.currency || homeCurrency : null;
    if (price !== wasPrice || (price != null && currency !== was.currency)) {
      out.price = price;
      out.currency = currency;
    }
    if (draft.link.trim() !== was.link) out.link = draft.link.trim();
    if (draft.notes !== was.notes) out.notes = draft.notes;
    const at = draft.reminderEnabled ? draft.reminderAt : null;
    const wasAt = was.reminderEnabled ? was.reminderAt : null;
    if (
      draft.reminderEnabled !== was.reminderEnabled ||
      String(at) !== String(wasAt)
    ) {
      out.reminderEnabled = draft.reminderEnabled;
      out.reminderAt = at ? at.toISOString() : null;
    }
    if (draft.category !== was.category) out.category = draft.category;
    return out;
  }

  // `extra` rides along in the same call — ticking it off from here sends
  // the edits and the tick together, so two answers cannot land out of order.
  function save(extra = {}) {
    if (settled.current) return;
    settled.current = true;
    const patch = { ...changes(), ...extra };
    if (Object.keys(patch).length === 0) return;
    updateItem(item._id, patch).catch((err) => {
      if (!err?.queued) toast.error(t("toast.saveFailed"));
    });
  }

  function finish(close) {
    save();
    close();
  }

  function markDone(close) {
    save({ purchased: !item.purchased });
    close();
  }

  function remove(close) {
    settled.current = true;
    close();
    deleteItem(item._id)
      .then((payload) => {
        if (payload)
          toast.undo(t("lists.deleted", { title: item.title }), () =>
            addItem(payload).catch(() => toast.error(t("toast.saveFailed"))),
          );
      })
      .catch((err) => {
        if (!err?.queued) toast.error(t("toast.saveFailed"));
      });
  }

  function pickReminder() {
    const start = draft.reminderAt || new Date(Date.now() + 60 * 60 * 1000);
    DateTimePickerAndroid.open({
      value: start,
      mode: "date",
      onChange: (event, day) => {
        if (event.type !== "set" || !day) return;
        DateTimePickerAndroid.open({
          value: start,
          mode: "time",
          is24Hour: true,
          onChange: (e, time) => {
            if (e.type !== "set" || !time) return;
            const at = new Date(day);
            at.setHours(time.getHours(), time.getMinutes(), 0, 0);
            set({ reminderEnabled: true, reminderAt: at });
          },
        });
      },
    });
  }

  const adder = nameOf(item.addedBy);
  const added = item.createdAt
    ? whenText(new Date(item.createdAt), new Date(), t, language)
    : "";
  const field = theme.isDark ? theme.surface : "#FFFFFF";
  const line = {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.border,
  };
  const quiet = theme.isDark ? "rgba(237,242,239,0.07)" : "#F1EFE9";
  const sectionId = categories.find((c) => String(c._id) === draft.category);
  const parent = sectionId?.parent
    ? categories.find((c) => String(c._id) === String(sectionId.parent))
    : sectionId;
  const where = parent
    ? targetLabel(
        categories,
        targetOf(parent, sectionId?.parent ? sectionId : null),
      )
    : "";
  const shownCurrency = draft.currency || homeCurrency;

  return (
    <>
      <Sheet
        visible={visible}
        onClose={() => {
          save();
          onClose();
        }}
      >
        {(close) => (
          <ScrollView
            style={{ flexGrow: 0, flexShrink: 1 }}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              value={draft.title}
              onChangeText={(v) => set({ title: v })}
              multiline
              style={[styles.title, { color: theme.text }]}
              accessibilityLabel={t("lists.itemName")}
            />
            {(!!adder || !!added) && (
              <View style={styles.byline}>
                {!!adder && (
                  <View
                    style={[styles.avatar, { backgroundColor: colorOf(adder) }]}
                  >
                    <Text style={styles.avatarText}>
                      {adder.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                )}
                <Text
                  style={[styles.bylineText, { color: theme.textSecondary }]}
                >
                  {[adder, added].filter(Boolean).join(" · ")}
                </Text>
              </View>
            )}

            <View style={[styles.card, { backgroundColor: field }]}>
              {scope !== "todo" && (
                <View style={styles.row}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    {t("lists.price")}
                  </Text>
                  <TextInput
                    value={draft.price}
                    onChangeText={(v) => set({ price: cleanAmount(v) })}
                    keyboardType="decimal-pad"
                    placeholder="—"
                    placeholderTextColor={theme.textSecondary}
                    style={[styles.input, { color: theme.text }]}
                    accessibilityLabel={t("lists.price")}
                  />
                  <Pressable
                    onPress={() =>
                      set({
                        currency:
                          CURRENCIES[
                            (CURRENCIES.indexOf(shownCurrency) + 1) %
                              CURRENCIES.length
                          ],
                      })
                    }
                    style={[styles.currency, { backgroundColor: quiet }]}
                    accessibilityRole="button"
                    accessibilityLabel={t("lists.currency", {
                      code: shownCurrency,
                    })}
                  >
                    <Text style={[styles.currencyText, { color: theme.text }]}>
                      {shownCurrency}
                    </Text>
                  </Pressable>
                </View>
              )}
              <View style={[styles.row, scope !== "todo" && line]}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  {t("lists.link")}
                </Text>
                <TextInput
                  value={draft.link}
                  onChangeText={(v) => set({ link: v })}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  placeholder="—"
                  placeholderTextColor={theme.textSecondary}
                  style={[styles.input, { color: theme.text }]}
                  numberOfLines={1}
                  accessibilityLabel={t("lists.link")}
                />
                {!!draft.link.trim() && (
                  <Pressable
                    onPress={() => {
                      const url = /^https?:\/\//i.test(draft.link.trim())
                        ? draft.link.trim()
                        : `https://${draft.link.trim()}`;
                      Linking.openURL(url).catch(() => {});
                    }}
                    hitSlop={8}
                    accessibilityRole="link"
                    accessibilityLabel={t("lists.openLink")}
                  >
                    <Glyph
                      name="arrow"
                      size={18}
                      color={theme.primary}
                      strokeWidth={2.2}
                    />
                  </Pressable>
                )}
              </View>
              <View style={[styles.row, line, { alignItems: "flex-start" }]}>
                <Text
                  style={[
                    styles.label,
                    { color: theme.textSecondary, paddingTop: 14 },
                  ]}
                >
                  {t("lists.note")}
                </Text>
                <TextInput
                  value={draft.notes}
                  onChangeText={(v) => set({ notes: v })}
                  multiline
                  placeholder="—"
                  placeholderTextColor={theme.textSecondary}
                  style={[styles.input, { color: theme.text }]}
                  accessibilityLabel={t("lists.note")}
                />
              </View>
              <View style={[styles.row, line]}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  {t("lists.reminder")}
                </Text>
                <Pressable
                  style={{ flex: 1 }}
                  onPress={pickReminder}
                  disabled={!draft.reminderEnabled}
                  accessibilityRole="button"
                >
                  <Text
                    style={[
                      styles.value,
                      {
                        color: draft.reminderEnabled
                          ? theme.text
                          : theme.textSecondary,
                      },
                    ]}
                  >
                    {draft.reminderEnabled && draft.reminderAt
                      ? whenText(draft.reminderAt, new Date(), t, language)
                      : "—"}
                  </Text>
                </Pressable>
                <Switch
                  value={draft.reminderEnabled}
                  onValueChange={(on) =>
                    on ? pickReminder() : set({ reminderEnabled: false })
                  }
                  trackColor={{ true: theme.primary }}
                  accessibilityLabel={t("lists.reminder")}
                />
              </View>
              <Pressable
                style={[styles.row, line]}
                onPress={() => setMoving(true)}
                accessibilityRole="button"
              >
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  {t("lists.whereIs")}
                </Text>
                <Text
                  style={[styles.value, { color: theme.text }]}
                  numberOfLines={1}
                >
                  {where}
                </Text>
                <Glyph
                  name="chev"
                  size={16}
                  color={theme.textSecondary}
                  strokeWidth={2.2}
                />
              </Pressable>
            </View>

            <View style={styles.actions}>
              <Pressable
                style={[styles.done, { backgroundColor: theme.primary }]}
                onPress={() => markDone(close)}
                accessibilityRole="button"
              >
                <Glyph
                  name={item.purchased ? "repeat" : "check"}
                  size={18}
                  color="#FFFFFF"
                  strokeWidth={2.6}
                />
                <Text style={styles.doneText}>
                  {item.purchased
                    ? t("lists.putBack")
                    : t(
                        scope === "todo"
                          ? "lists.markDone"
                          : "lists.markBought",
                      )}
                </Text>
              </Pressable>
              <Pressable
                style={[styles.bin, { backgroundColor: quiet }]}
                onPress={() => remove(close)}
                accessibilityRole="button"
                accessibilityLabel={t("common.delete")}
              >
                <Glyph name="trash" size={20} color={theme.danger} />
              </Pressable>
              <Pressable
                style={[styles.bin, { backgroundColor: quiet }]}
                onPress={() => finish(close)}
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
              >
                <Glyph
                  name="down"
                  size={20}
                  color={theme.text}
                  strokeWidth={2.2}
                />
              </Pressable>
            </View>
          </ScrollView>
        )}
      </Sheet>
      <TargetSheet
        visible={moving}
        scope={scope}
        value={
          parent ? targetOf(parent, sectionId?.parent ? sectionId : null) : null
        }
        onPick={(picked) =>
          set({ category: String(picked.sectionId || picked.listId) })
        }
        onClose={() => setMoving(false)}
      />
    </>
  );
}
