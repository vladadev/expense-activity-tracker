import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Alert, Platform, TextInput, ScrollView } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import client from '../api/client';
import { cachedGet } from '../api/cachedGet';
import { useSettings } from '../context/SettingsContext';
import { useCategories } from '../context/CategoriesContext';
import { useTheme } from '../context/ThemeContext';
import { useDataEvents } from '../context/DataEventsContext';
import { formatShortDateTime, formatLongDate } from '../i18n/dateFormat';
import Screen from '../components/Screen';
import { SkeletonBlock } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import FormScreen from '../components/form/FormScreen';
import Field from '../components/form/Field';
import TextField from '../components/form/TextField';
import ChipGroup from '../components/form/ChipGroup';
import SwitchRow from '../components/form/SwitchRow';
import useFormSubmit from '../components/form/useFormSubmit';
import { space, radius, type, font, HIT } from '../theme/scale';
import { IS_DESIGN } from '../theme/variant';
import CalendarLeaf from '../components/plan/CalendarLeaf';
import Chip from '../components/plan/Chip';
import CategoryTile, { Glyph } from '../components/category/CategoryTile';
import CategorySheet from '../components/category/CategorySheet';
import { paperColor } from '../components/receipt/Receipt';
import { categoryShades } from '../utils/categoryColor';
import { visibleCategories } from '../utils/categoryUsage';
import { TIME_PRESETS, reminderFor, reminderPresetOf, shiftDay } from '../utils/planForm';

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function EventFormScreen({ route, navigation }) {
  const { eventId } = route.params;
  // The day starts as the one the form was opened for and can be changed by
  // tapping it: from Home and the agenda list there is no chosen day, so the
  // form opens on today and a plan for Friday has to be possible.
  const [date, setDate] = useState(route.params.date);
  const [showDayPicker, setShowDayPicker] = useState(false);
  const { t, language } = useSettings();
  const { eventCategories } = useCategories();
  const { theme } = useTheme();
  const toast = useToast();
  const { emit } = useDataEvents();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const isEditing = !!eventId;

  const [title, setTitle] = useState('');
  const [type, setType] = useState(eventCategories[0]?.name || '');
  const [notes, setNotes] = useState('');
  // startTime is a literal "HH:MM" string, or null for an all-day entry.
  const [startTime, setStartTime] = useState(null);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [titleError, setTitleError] = useState('');
  const titleRef = useRef(null);
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderAt, setReminderAt] = useState(new Date(date + 'T09:00:00'));
  // Android's native picker only supports a single date OR time widget at a
  // time — there's no combined "datetime" mode like on iOS. Passing
  // mode="datetime" on Android crashes, so we show date then time in sequence.
  const [pickerStep, setPickerStep] = useState(null); // null | 'date' | 'time'
  const [loading, setLoading] = useState(isEditing);
  // Which one-tap reminder is lit: 'start' | 'hour' | 'day', or 'custom' for a
  // time picked by hand. A preset follows the plan when its day or time moves.
  const [remindPreset, setRemindPreset] = useState('day');
  const [kindsOpen, setKindsOpen] = useState(false);
  useEffect(() => {
    if (reminderEnabled && remindPreset !== 'custom') setReminderAt(reminderFor(date, startTime, remindPreset));
  }, [date, startTime, reminderEnabled, remindPreset]);
  function pickReminder(preset) {
    setRemindPreset(preset);
    setReminderEnabled(true);
  }

  useEffect(() => {
    if (!isEditing) return;
    cachedGet(`/events/${eventId}`).then((res) => {
      const e = res.data.event;
      setTitle(e.title);
      setType(e.type);
      setNotes(e.notes || '');
      setStartTime(e.startTime || null);
      if (e.date) setDate(String(e.date).slice(0, 10));
      setReminderEnabled(e.reminderEnabled);
      if (e.reminderAt) {
        setReminderAt(new Date(e.reminderAt));
        setRemindPreset(reminderPresetOf(String(e.date).slice(0, 10), e.startTime || null, e.reminderAt));
      }
      setLoading(false);
    });
  }, [isEditing, eventId]);

  const run = useCallback(async () => {
    const payload = {
      title: title.trim(),
      type,
      notes,
      date,
      startTime,
      reminderEnabled,
      reminderAt: reminderEnabled ? reminderAt.toISOString() : null,
    };
    if (isEditing) {
      const updated = await client.put(`/events/${eventId}`, payload);
      emit('event', 'update', updated.data.event);
    } else {
      const created = await client.post('/events', payload);
      emit('event', 'create', created.data.event);
    }
  }, [title, type, notes, date, startTime, reminderEnabled, reminderAt, isEditing, eventId, emit]);

  const { submitting, submit } = useFormSubmit({
    run,
    success: isEditing ? t('toast.eventSaved') : t('toast.eventAdded'),
    navigation,
    errorMessage: t('eventForm.saveError'),
  });

  function handleSave() {
    if (!title.trim()) {
      setTitleError(t('validation.titleRequired'));
      titleRef.current?.focus();
      return;
    }
    setTitleError('');
    submit();
  }

  function handleDelete() {
    Alert.alert(t('common.delete'), t('eventForm.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          await client.delete(`/events/${eventId}`);
          emit('event', 'delete', { _id: eventId });
          toast.success(t('toast.eventDeleted'));
          navigation.goBack();
        },
      },
    ]);
  }

  const screenTitle = isEditing ? t('eventForm.saveChanges') : t('nav.activityPlan');

  if (loading) {
    return (
      <Screen title={screenTitle}>
        <View style={{ padding: space.md }}>
          <SkeletonBlock width={'70%'} height={22} radius={8} y={40} />
        </View>
      </Screen>
    );
  }

  return (
    <FormScreen
      title={screenTitle}
      onSave={handleSave}
      submitting={submitting}
      saveLabel={isEditing ? t('eventForm.saveChanges') : t('eventForm.add')}
      savingLabel={t('eventForm.saving')}
    >
      {IS_DESIGN ? (
        <>
          <CalendarLeaf date={date} today={todayKey()} onShift={(n) => setDate(shiftDay(date, n))} onPick={() => setShowDayPicker(true)} />

          <View style={styles.paper}>
            <Text style={styles.caption}>{t('planForm.what')}</Text>
            <TextInput
              ref={titleRef}
              value={title}
              onChangeText={(v) => {
                setTitle(v);
                if (titleError) setTitleError('');
              }}
              placeholder={t('planForm.titlePlaceholder')}
              placeholderTextColor={theme.textSecondary}
              style={[styles.titleInput, !!titleError && { borderBottomColor: theme.danger }]}
              returnKeyType="done"
              accessibilityLabel={t('eventForm.titleLabel')}
            />
            {!!titleError && <Text style={styles.error}>{titleError}</Text>}

            <View style={styles.optRow}>
              <Glyph name="clock" size={18} color={theme.textSecondary} />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
                keyboardShouldPersistTaps="handled"
              >
                <Chip label={t('eventForm.allDay')} on={!startTime} onPress={() => setStartTime(null)} />
                <Chip
                  label={t('planForm.morning')}
                  on={startTime === TIME_PRESETS.morning}
                  onPress={() => setStartTime(TIME_PRESETS.morning)}
                />
                <Chip
                  label={t('planForm.evening')}
                  on={startTime === TIME_PRESETS.evening}
                  onPress={() => setStartTime(TIME_PRESETS.evening)}
                />
                <Chip
                  label={
                    startTime && startTime !== TIME_PRESETS.morning && startTime !== TIME_PRESETS.evening
                      ? startTime
                      : t('planForm.pickTime')
                  }
                  on={!!startTime && startTime !== TIME_PRESETS.morning && startTime !== TIME_PRESETS.evening}
                  onPress={() => setShowTimePicker(true)}
                />
              </ScrollView>
            </View>
            <View style={[styles.optRow, styles.optRowLast]}>
              <Glyph name="bell" size={18} color={theme.textSecondary} />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
                keyboardShouldPersistTaps="handled"
              >
                <Chip label={t('planForm.remindNone')} on={!reminderEnabled} onPress={() => setReminderEnabled(false)} />
                <Chip
                  label={t('planForm.remindStart')}
                  on={reminderEnabled && remindPreset === 'start'}
                  onPress={() => pickReminder('start')}
                />
                <Chip
                  label={t('planForm.remindHour')}
                  on={reminderEnabled && remindPreset === 'hour'}
                  onPress={() => pickReminder('hour')}
                />
                <Chip label={t('planForm.remindDay')} on={reminderEnabled && remindPreset === 'day'} onPress={() => pickReminder('day')} />
                <Chip
                  label={t('planForm.remindCustom')}
                  on={reminderEnabled && remindPreset === 'custom'}
                  onPress={() => {
                    setReminderEnabled(true);
                    setPickerStep(Platform.OS === 'ios' ? 'datetime' : 'date');
                  }}
                />
              </ScrollView>
            </View>
            {/* The moment it will ring, in words, so a preset is never a guess. */}
            <Text style={styles.rings}>
              {reminderEnabled ? t('planForm.rings', { when: formatShortDateTime(reminderAt, language) }) : t('planForm.noReminder')}
            </Text>
          </View>

          <Text style={styles.kindLabel}>{t('planForm.kind')}</Text>
          {(() => {
            const names = eventCategories.map((c) => c.name);
            const { shown, more } = visibleCategories(names, type, 5);
            return (
              <View style={styles.kinds}>
                {shown.map((name) => {
                  const on = name === type;
                  const { base } = categoryShades(name, eventCategories, theme.isDark);
                  return (
                    <Pressable
                      key={name}
                      onPress={() => setType(name)}
                      style={styles.kind}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={name}
                    >
                      <View style={[styles.kindRing, { borderColor: on ? base : 'transparent' }]}>
                        <CategoryTile name={name} categories={eventCategories} size={48} solid={on} />
                      </View>
                      <Text style={[styles.kindName, on && styles.kindNameOn]} numberOfLines={1}>
                        {name}
                      </Text>
                    </Pressable>
                  );
                })}
                {more > 0 && (
                  <Pressable onPress={() => setKindsOpen(true)} style={styles.kind} accessibilityRole="button">
                    <View style={[styles.kindRing, { borderColor: 'transparent' }]}>
                      <View style={styles.kindMore}>
                        <Glyph name="grid" size={20} color={theme.textSecondary} />
                      </View>
                    </View>
                    <Text style={styles.kindName}>{t('planForm.more', { count: more })}</Text>
                  </Pressable>
                )}
                <CategorySheet
                  visible={kindsOpen}
                  names={names}
                  categories={eventCategories}
                  frequent={shown}
                  value={type}
                  onPick={setType}
                  onClose={() => setKindsOpen(false)}
                  onManage={() => {
                    setKindsOpen(false);
                    navigation.navigate('ManageCategories', { initialTab: 'event' });
                  }}
                />
              </View>
            );
          })()}

          <TextField
            label={t('eventForm.notes')}
            placeholder={t('eventForm.notesPlaceholder')}
            value={notes}
            onChangeText={setNotes}
            multiline
          />
        </>
      ) : (
        <>
          {/* Which day this plan is for. The form is opened from a chosen day in
          the calendar, the agenda or a day's detail, and used to say nothing
          about it: adding from 6 December gave no sign of the date anywhere. */}
          <Pressable
            style={styles.dayRow}
            onPress={() => setShowDayPicker(true)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`${formatLongDate(date, language)}, ${t('eventForm.changeDay')}`}
          >
            <Ionicons name="calendar-outline" size={16} color={theme.primary} />
            <Text style={styles.dayText}>{formatLongDate(date, language)}</Text>
            <Ionicons name="chevron-down" size={14} color={theme.primary} />
          </Pressable>

          <TextField
            ref={titleRef}
            label={t('eventForm.titleLabel')}
            placeholder={t('eventForm.titlePlaceholder')}
            value={title}
            onChangeText={setTitle}
            onClearError={() => titleError && setTitleError('')}
            error={titleError}
            returnKeyType="next"
          />

          {/* All day, or at a time. Two halves of one answer, so they are one
          control rather than a toggle with a field hiding behind it. */}
          <Field label={t('eventForm.time')}>
            <View style={styles.timeRow}>
              <Pressable
                style={[styles.timeOption, !startTime && styles.timeOptionOn]}
                onPress={() => setStartTime(null)}
                accessibilityRole="button"
                accessibilityState={{ selected: !startTime }}
              >
                <Ionicons name="sunny-outline" size={16} color={!startTime ? '#fff' : theme.textSecondary} />
                <Text style={[styles.timeText, !startTime && styles.timeTextOn]}>{t('eventForm.allDay')}</Text>
              </Pressable>
              <Pressable
                style={[styles.timeOption, !!startTime && styles.timeOptionOn]}
                onPress={() => setShowTimePicker(true)}
                accessibilityRole="button"
                accessibilityState={{ selected: !!startTime }}
              >
                <Ionicons name="time-outline" size={16} color={startTime ? '#fff' : theme.textSecondary} />
                <Text style={[styles.timeText, !!startTime && styles.timeTextOn]}>{startTime || t('eventForm.pickTime')}</Text>
              </Pressable>
            </View>
          </Field>

          <ChipGroup
            label={t('eventForm.category')}
            options={eventCategories.map((c) => ({ key: c.name, label: c.name }))}
            value={type}
            onPick={setType}
            footer={
              <Pressable
                onPress={() => navigation.navigate('ManageCategories', { initialTab: 'event' })}
                style={styles.manage}
                accessibilityRole="button"
              >
                <Text style={styles.manageText}>{t('expenseForm.manageCategories')}</Text>
              </Pressable>
            }
          />

          <TextField
            label={t('eventForm.notes')}
            placeholder={t('eventForm.notesPlaceholder')}
            value={notes}
            onChangeText={setNotes}
            multiline
          />

          <SwitchRow label={t('eventForm.reminder')} value={reminderEnabled} onValueChange={setReminderEnabled} />

          {reminderEnabled && (
            <Field>
              <Pressable
                style={styles.reminderRow}
                onPress={() => setPickerStep(Platform.OS === 'ios' ? 'datetime' : 'date')}
                accessibilityRole="button"
              >
                <Ionicons name="alarm-outline" size={19} color={theme.textSecondary} />
                <Text style={styles.reminderText}>{formatShortDateTime(reminderAt, language)}</Text>
                <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
              </Pressable>
            </Field>
          )}
        </>
      )}

      {showDayPicker && (
        <DateTimePicker
          value={new Date(date + 'T12:00:00')}
          mode="date"
          display="default"
          onChange={(event, picked) => {
            setShowDayPicker(false);
            if (event.type === 'dismissed' || !picked) return;
            const next = `${picked.getFullYear()}-${String(picked.getMonth() + 1).padStart(2, '0')}-${String(picked.getDate()).padStart(2, '0')}`;
            setDate(next);
            // A reminder not yet turned on follows the day, so switching it on
            // does not offer the morning of the day the form was opened on.
            if (!reminderEnabled) setReminderAt(new Date(next + 'T09:00:00'));
          }}
        />
      )}
      {showTimePicker && (
        <DateTimePicker
          value={(() => {
            const d = new Date();
            if (startTime) {
              const [h, m] = startTime.split(':').map(Number);
              d.setHours(h, m, 0, 0);
            } else {
              d.setHours(9, 0, 0, 0);
            }
            return d;
          })()}
          mode="time"
          is24Hour
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={(event, selected) => {
            setShowTimePicker(false);
            if (event.type === 'dismissed' || !selected) return;
            const hh = String(selected.getHours()).padStart(2, '0');
            const mm = String(selected.getMinutes()).padStart(2, '0');
            setStartTime(`${hh}:${mm}`);
          }}
        />
      )}
      {pickerStep && (
        <DateTimePicker
          value={reminderAt}
          mode={pickerStep === 'datetime' ? 'datetime' : pickerStep}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={(event, selected) => {
            if (Platform.OS === 'android' && event.type === 'dismissed') {
              setPickerStep(null);
              return;
            }
            if (!selected) {
              setPickerStep(null);
              return;
            }
            if (pickerStep === 'date') {
              // Keep the previously chosen time-of-day, just swap the date part.
              const next = new Date(reminderAt);
              next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
              setReminderAt(next);
              setRemindPreset('custom');
              setPickerStep('time');
            } else {
              setReminderAt(selected);
              setRemindPreset('custom');
              setPickerStep(null);
            }
          }}
        />
      )}

      {isEditing && (
        <Pressable onPress={handleDelete} style={styles.delete} accessibilityRole="button">
          <Ionicons name="trash-outline" size={18} color={theme.danger} />
          <Text style={styles.deleteText}>{t('common.delete')}</Text>
        </Pressable>
      )}
    </FormScreen>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    dayRow: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: space.sm - 2,
      paddingHorizontal: space.sm + 4,
      paddingVertical: space.xs + 2,
      marginBottom: space.md,
      borderRadius: radius.pill,
      backgroundColor: theme.primaryLight,
    },
    dayText: { ...type.bodyStrong, fontSize: 14, color: theme.isDark ? theme.text : theme.primary },
    paper: {
      backgroundColor: paperColor(theme),
      borderRadius: 18,
      borderWidth: theme.isDark ? 1 : 0,
      borderColor: theme.border,
      paddingHorizontal: space.md,
      paddingTop: space.sm + 6,
      paddingBottom: space.sm + 2,
      marginBottom: space.md,
    },
    caption: { fontFamily: font.monoMedium, fontSize: 11, letterSpacing: 1.4, color: theme.textSecondary },
    titleInput: {
      fontFamily: font.display,
      fontSize: 22,
      color: theme.text,
      paddingVertical: 6,
      borderBottomWidth: 2,
      borderBottomColor: theme.primary,
    },
    error: { ...type.secondary, color: theme.danger, marginTop: 4 },
    optRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm + 2,
      minHeight: 56,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    optRowLast: { borderBottomWidth: 0 },
    chips: { gap: 6, paddingRight: space.sm, alignItems: 'center' },
    rings: { ...type.secondary, fontSize: 12, color: theme.textSecondary, marginLeft: 28 },
    kindLabel: { ...type.secondary, fontWeight: '600', color: theme.textSecondary, marginBottom: space.sm },
    kinds: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: space.md },
    kind: { width: 64, alignItems: 'center', gap: 6 },
    kindRing: { padding: 3, borderRadius: 20, borderWidth: 2 },
    kindMore: {
      width: 48,
      height: 48,
      borderRadius: 15,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    kindName: { ...type.secondary, fontSize: 12, color: theme.text },
    kindNameOn: { fontWeight: '600' },
    timeRow: { flexDirection: 'row', gap: space.sm },
    timeOption: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm - 2,
      minHeight: HIT,
      borderRadius: radius.control,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    timeOptionOn: { backgroundColor: theme.primary, borderColor: theme.primary },
    timeText: { ...type.body, fontSize: 14, color: theme.text },
    timeTextOn: { color: '#fff', fontWeight: '600' },

    manage: { minHeight: 38, justifyContent: 'center', marginTop: space.xs },
    manageText: { ...type.secondary, color: theme.primary },

    reminderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm + 4,
      minHeight: HIT,
      paddingHorizontal: space.sm + 4,
      borderRadius: radius.control,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    reminderText: { flex: 1, ...type.body, color: theme.text },

    // Not in the bottom bar: that bar is for the two answers to the form's own
    // question, and deleting is a different question entirely.
    delete: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm - 2,
      minHeight: HIT,
      marginTop: space.sm,
      borderRadius: radius.control,
      backgroundColor: theme.dangerLight,
    },
    deleteText: { ...type.bodyStrong, fontSize: 14, color: theme.danger },
  });
}
