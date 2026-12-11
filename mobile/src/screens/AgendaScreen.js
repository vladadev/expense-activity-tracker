import React, { useMemo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, SectionList, TouchableOpacity, Pressable, Animated, PanResponder } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import { cachedGet } from '../api/cachedGet';
import { useSettings } from '../context/SettingsContext';
import { useTheme } from '../context/ThemeContext';
import { usePersonColor } from '../context/PersonColorsContext';
import { formatLongDate, formatTime } from '../i18n/dateFormat';
import { useToast } from '../components/Toast';
import LoadFailed from '../components/LoadFailed';
import { SkeletonBlock, useDeferredSkeleton } from '../components/Skeleton';
import { tapLight } from '../utils/haptics';
import { space, radius, type, font, tabular, HIT } from '../theme/scale';

// Plain numbers on purpose, like the folder card on Lists: the drag hit-test
// measures against the two of them added together, and a row whose height the
// arithmetic does not know about drops into the wrong slot. Changed together
// or not at all. 62 already clears the 48 a thumb needs.
const ROW_HEIGHT = 62;
const ROW_GAP = 8;
const STEP = ROW_HEIGHT + ROW_GAP;
// How long a released row takes to fly to its slot before the list reorders.
const LAND_MS = 170;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function localDayString(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function AgendaScreen({ navigation }) {
  const personColor = usePersonColor();
  const { t, language } = useSettings();
  const { theme } = useTheme();
  const toast = useToast();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [events, setEvents] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [filter, setFilter] = useState('upcoming'); // 'upcoming' | 'past' | 'all'

  // Drag state for all-day entries only — timed entries are ordered by the
  // clock, so letting them be dragged would show an order that isn't real.
  const [activeId, setActiveId] = useState(null);
  const dragY = useRef(new Animated.Value(0)).current;
  const respondersRef = useRef({});
  const shiftsRef = useRef({});
  const dragScale = useRef(new Animated.Value(1)).current;
  // See the Lists screens: clearing the transforms before the reordered list
  // is committed leaves a frame of the old order with the row back in its old
  // slot, which reads as two rows swapping their text and correcting.
  const pendingResetRef = useRef(false);
  const dragGroupRef = useRef([]);
  const dragMetaRef = useRef(null);
  const finishDragRef = useRef(() => {});

  const load = useCallback(async () => {
    try {
      const res = await cachedGet('/events');
      setEvents(res.data.events || []);
      setLoaded(true);
      setLoadFailed(false);
    } catch (err) {
      // This used to be swallowed, and the list then said "nothing planned
      // yet" — the answer for an empty diary, given for a phone that could
      // not read one.
      console.log('Failed to load agenda:', err.message);
      setLoadFailed(true);
    }
  }, []);
  const showSkeleton = useDeferredSkeleton(!loaded && !loadFailed);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  function shiftFor(id) {
    if (!shiftsRef.current[id]) shiftsRef.current[id] = new Animated.Value(0);
    return shiftsRef.current[id];
  }

  function clearDragTransforms() {
    Object.values(shiftsRef.current).forEach((v) => v.setValue(0));
    dragY.setValue(0);
    dragScale.setValue(1);
    setActiveId(null);
  }

  const orderKey = events.map((e) => e._id).join('|');
  useLayoutEffect(() => {
    if (!pendingResetRef.current) return;
    pendingResetRef.current = false;
    clearDragTransforms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderKey]);

  finishDragRef.current = () => {
    const meta = dragMetaRef.current;
    dragMetaRef.current = null;
    if (!meta) return;

    // The row flies to the slot it is dropped into while the gap stays open,
    // so the screen already matches the reordered list before the data moves.
    const landing = (meta.hover - meta.startIndex) * STEP;
    Animated.parallel([
      Animated.timing(dragY, { toValue: landing, duration: LAND_MS, useNativeDriver: false }),
      Animated.timing(dragScale, { toValue: 1, duration: LAND_MS, useNativeDriver: false }),
    ]).start(() => {
      if (meta.hover === meta.startIndex) {
        clearDragTransforms();
        return;
      }
      const ids = [...dragGroupRef.current];
      const [moved] = ids.splice(meta.startIndex, 1);
      ids.splice(meta.hover, 0, moved);
      const orderById = {};
      ids.forEach((id, i) => {
        orderById[id] = i;
      });
      pendingResetRef.current = true;
      setEvents((prev) => prev.map((e) => (orderById[e._id] != null ? { ...e, order: orderById[e._id] } : e)));
      client.put('/events/reorder', { ids }).catch(() => {
        toast.error(t('toast.saveFailed'));
        load();
      });
    });
  };

  function responderFor(id, siblingIds) {
    if (!respondersRef.current[id]) {
      respondersRef.current[id] = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          // Snapshot the sibling group at grab time so the gesture math is
          // stable even as the list re-renders around it.
          dragGroupRef.current = respondersRef.current[id].__siblings || [];
          const startIndex = dragGroupRef.current.indexOf(id);
          if (startIndex === -1) return;
          dragMetaRef.current = { id, startIndex, hover: startIndex };
          dragY.setValue(0);
          Animated.spring(dragScale, { toValue: 1.03, useNativeDriver: false, friction: 8, tension: 90 }).start();
          tapLight();
          setActiveId(id);
        },
        onPanResponderMove: (_, gesture) => {
          const meta = dragMetaRef.current;
          if (!meta) return;
          dragY.setValue(gesture.dy);
          const ids = dragGroupRef.current;
          const hover = clamp(meta.startIndex + Math.round(gesture.dy / STEP), 0, ids.length - 1);
          if (hover === meta.hover) return;
          meta.hover = hover;
          ids.forEach((otherId, position) => {
            if (otherId === meta.id) return;
            let target = 0;
            if (position > meta.startIndex && position <= hover) target = -STEP;
            else if (position < meta.startIndex && position >= hover) target = STEP;
            Animated.timing(shiftFor(otherId), { toValue: target, duration: 120, useNativeDriver: false }).start();
          });
        },
        onPanResponderRelease: () => finishDragRef.current(),
        onPanResponderTerminate: () => finishDragRef.current(),
      });
    }
    // Keep the sibling list fresh without rebuilding the responder itself.
    respondersRef.current[id].__siblings = siblingIds;
    return respondersRef.current[id];
  }

  // ---- grouping ----------------------------------------------------------
  const todayStr = localDayString(new Date());

  const visible = events.filter((e) => {
    const day = e.date.slice(0, 10);
    if (filter === 'upcoming') return day >= todayStr;
    if (filter === 'past') return day < todayStr;
    return true;
  });

  const byDay = {};
  for (const e of visible) {
    const day = e.date.slice(0, 10);
    if (!byDay[day]) byDay[day] = [];
    byDay[day].push(e);
  }

  const dayKeys = Object.keys(byDay).sort();
  if (filter === 'past') dayKeys.reverse(); // most recent past day first

  const sections = dayKeys.map((day) => {
    const all = byDay[day];
    // All-day entries first (manual order), then timed ones by the clock.
    const allDay = all.filter((e) => !e.startTime).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const timed = all.filter((e) => e.startTime).sort((a, b) => a.startTime.localeCompare(b.startTime));
    return { day, allDayIds: allDay.map((e) => e._id), data: [...allDay, ...timed] };
  });

  function dayLabel(day) {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (day === localDayString(today)) return t('agenda.today');
    if (day === localDayString(tomorrow)) return t('agenda.tomorrow');
    if (day === localDayString(yesterday)) return t('agenda.yesterday');
    return null;
  }

  // ---- render ------------------------------------------------------------
  function renderItem({ item, section }) {
    const color = personColor(item.owner?.name);
    const isAllDay = !item.startTime;
    const isActive = activeId === item._id;
    const hasReminder = item.reminderEnabled && item.reminderAt;

    let transform;
    if (isActive) transform = [{ translateY: dragY }, { scale: dragScale }];
    else if (isAllDay) transform = [{ translateY: shiftFor(item._id) }];
    else transform = [];

    return (
      <Animated.View
        style={[
          styles.row,
          { borderLeftColor: color, transform },
          isActive && {
            zIndex: 10,
            elevation: 8,
            shadowColor: '#000',
            shadowOpacity: 0.15,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 4 },
          },
        ]}
      >
        <TouchableOpacity
          style={styles.rowTouchable}
          activeOpacity={0.7}
          onPress={() => navigation.navigate('EventForm', { date: item.date.slice(0, 10), eventId: item._id })}
        >
          <View style={styles.timeCol}>
            {isAllDay ? (
              <Text style={styles.allDayText}>{t('agenda.allDayShort')}</Text>
            ) : (
              <Text style={styles.timeText}>{item.startTime}</Text>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
            <View style={styles.metaRow}>
              {hasReminder && (
                <Ionicons name="notifications-outline" size={12} color={theme.primary} style={{ marginRight: 3 }} />
              )}
              <Text style={styles.meta} numberOfLines={1}>
                {hasReminder ? `${formatTime(new Date(item.reminderAt))} · ` : ''}
                {item.type}
              </Text>
            </View>
          </View>
        </TouchableOpacity>
        {isAllDay && section.allDayIds.length > 1 && (
          <View {...responderFor(item._id, section.allDayIds).panHandlers} style={styles.dragHandle}>
            <Ionicons name="reorder-three-outline" size={22} color={theme.textSecondary} />
          </View>
        )}
      </Animated.View>
    );
  }

  const emptyText = filter === 'past' ? t('agenda.emptyPast') : t('agenda.emptyUpcoming');

  // Failure before empty, and a skeleton in the shape of the rows rather than
  // an empty message while the first read is still out.
  let listEmpty;
  if (!loaded && loadFailed) listEmpty = <LoadFailed onRetry={load} />;
  else if (!loaded) {
    listEmpty = showSkeleton ? (
      <View style={{ gap: ROW_GAP, paddingTop: space.sm }}>
        <SkeletonBlock width={110} height={12} radius={4} y={10} />
        {[0, 1, 2].map((i) => (
          <SkeletonBlock key={i} width="100%" height={ROW_HEIGHT} radius={radius.control + 2} y={30 + i * 20} />
        ))}
      </View>
    ) : null;
  } else listEmpty = <Text style={styles.emptyText}>{emptyText}</Text>;

  return (
    <View style={styles.container}>
      {/* The same segment the transactions list wears: one track, the chosen
          third filled. Three loose chips read as three tags, not as one
          question with three answers. */}
      <View style={styles.filterRow}>
        <View style={styles.segment}>
          {[
            { key: 'upcoming', label: t('agenda.upcoming') },
            { key: 'past', label: t('agenda.past') },
            { key: 'all', label: t('agenda.all') },
          ].map((f) => {
            const active = filter === f.key;
            return (
              <Pressable
                key={f.key}
                style={[styles.segmentItem, active && { backgroundColor: theme.primary }]}
                onPress={() => setFilter(f.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{f.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item._id}
        stickySectionHeadersEnabled
        scrollEnabled={!activeId}
        // Room under the last plan for the button that floats over the list.
        contentContainerStyle={{ paddingHorizontal: space.md, paddingTop: space.xs, paddingBottom: 84 }}
        ListEmptyComponent={listEmpty}
        renderSectionHeader={({ section }) => {
          const relative = dayLabel(section.day);
          const isToday = relative === t('agenda.today');
          return (
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionLabel, isToday && { color: theme.primary }]}>
                {relative || formatLongDate(section.day, language)}
              </Text>
              {relative && <Text style={styles.sectionDate}>{formatLongDate(section.day, language)}</Text>}
              <View style={styles.sectionLine} />
            </View>
          );
        }}
        renderItem={renderItem}
      />
      {/* The list had no way to add a plan: only the calendar did. It opens on
          today, and the form lets you change the day. */}
      {!activeId && (
        <Pressable
          style={styles.newPlan}
          onPress={() => navigation.navigate('EventForm', { date: localDayString(new Date()) })}
          accessibilityRole="button"
          accessibilityLabel={t('agenda.newPlan')}
        >
          <Ionicons name="add" size={20} color={theme.isDark ? '#06201A' : '#FFFFFF'} />
          <Text style={styles.newPlanText}>{t('agenda.newPlan')}</Text>
        </Pressable>
      )}
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    newPlan: {
      position: 'absolute',
      right: space.md,
      bottom: space.md,
      height: 50,
      paddingLeft: space.md,
      paddingRight: space.md + 4,
      borderRadius: 25,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs + 2,
      backgroundColor: theme.primary,
      shadowColor: '#07382F',
      shadowOpacity: 0.28,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 8 },
      elevation: 6,
    },
    newPlanText: { ...type.section, fontSize: 15, color: theme.isDark ? '#06201A' : '#FFFFFF' },
    // Sits directly under the Calendar/List switch on the water.
    filterRow: { paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.xs },
    segment: {
      flexDirection: 'row',
      backgroundColor: theme.surface,
      borderRadius: radius.pill,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
      padding: 3,
    },
    segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', height: HIT - 8, borderRadius: radius.pill },
    segmentText: { ...type.secondary, color: theme.textSecondary },
    segmentTextActive: { color: theme.isDark ? '#06201A' : '#FFFFFF', fontFamily: font.bodySemiBold },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      paddingTop: space.md - 4,
      paddingBottom: space.sm,
      backgroundColor: theme.background,
    },
    sectionLabel: { ...type.label, color: theme.textSecondary },
    sectionDate: { ...type.secondary, fontSize: 12, color: theme.textSecondary },
    sectionLine: { flex: 1, height: 1, backgroundColor: theme.border },
    row: {
      height: ROW_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderRadius: radius.control + 2,
      borderLeftWidth: 4,
      marginBottom: ROW_GAP,
      borderTopWidth: theme.isDark ? 1 : 0,
      borderRightWidth: theme.isDark ? 1 : 0,
      borderBottomWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
    },
    rowTouchable: { flex: 1, flexDirection: 'row', alignItems: 'center', height: '100%', paddingLeft: space.md - 4 },
    // A time is a figure: tabular, so 9:00 and 18:00 start at the same place
    // down the column.
    timeCol: { width: 56, alignItems: 'flex-start' },
    timeText: { ...type.bodyStrong, ...tabular, color: theme.text },
    allDayText: { ...type.secondary, fontSize: 12, color: theme.textSecondary },
    title: { ...type.bodyStrong, color: theme.text },
    metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 1 },
    meta: { flex: 1, ...type.secondary, fontSize: 12, color: theme.textSecondary },
    // The handle was a 22pt glyph with ten points around it. It is the only
    // way to move a row, so it gets the full target.
    dragHandle: { width: HIT, height: '100%', alignItems: 'center', justifyContent: 'center' },
    emptyText: {
      ...type.secondary,
      color: theme.textSecondary,
      textAlign: 'center',
      marginTop: space.xl + space.md,
      paddingHorizontal: space.lg,
    },
  });
}
