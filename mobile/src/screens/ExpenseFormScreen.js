import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import client from '../api/client';
import { EXPENSE_TYPES, CURRENCIES } from '../config/categories';
import { useSettings } from '../context/SettingsContext';
import { useHouseholds } from '../context/HouseholdContext';
import { useCategories } from '../context/CategoriesContext';
import { useTheme } from '../context/ThemeContext';
import { useDataEvents } from '../context/DataEventsContext';
import FormScreen from '../components/form/FormScreen';
import AmountField from '../components/form/AmountField';
import ChipGroup from '../components/form/ChipGroup';
import SegmentGroup from '../components/form/SegmentGroup';
import TextField from '../components/form/TextField';
import useFormSubmit from '../components/form/useFormSubmit';
import Receipt, { Perforation, Dashes, ReceiptCaption, paperColor } from '../components/receipt/Receipt';
import MonthLine from '../components/receipt/MonthLine';
import WhoseRow from '../components/receipt/WhoseRow';
import GuideHint from '../components/receipt/GuideHint';
import CategoryGrid from '../components/category/CategoryGrid';
import CategorySheet from '../components/category/CategorySheet';
import { peekHistory, loadHistory } from '../api/history';
import { rankCategories, visibleCategories, categoryMonth } from '../utils/categoryUsage';
import { cleanAmount } from '../utils/amountInput';
import { MAX } from '../utils/refused';
import { formatReceiptStamp } from '../i18n/dateFormat';
import { IS_DESIGN } from '../theme/variant';
import { space, type, font } from '../theme/scale';

export default function ExpenseFormScreen({ route, navigation }) {
  const { isSolo } = useHouseholds();
  const { date, expense, guided: guidedParam } = route.params;
  // The household's first expense, opened from the first-steps card: three
  // short notes on the receipt. Never when editing.
  const guided = IS_DESIGN && !!guidedParam && !expense;
  const { t, language, currency: defaultCurrency } = useSettings();
  const { emit } = useDataEvents();
  const { expenseCategories } = useCategories();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const isEditing = !!expense;

  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [category, setCategory] = useState(expense?.category || expenseCategories[0]?.name || '');
  const [type_, setType] = useState(expense?.type || 'personal');
  const [currency, setCurrency] = useState(expense?.currency || defaultCurrency);
  const [description, setDescription] = useState(expense?.description || '');
  const [amountError, setAmountError] = useState('');

  // The household's history, from memory when Money has already read it, so
  // the grid can be ordered by use and the receipt can print what this
  // category has had this month. Nothing here waits for it.
  const [history, setHistory] = useState(() => (IS_DESIGN ? peekHistory('expenses') || [] : []));
  useEffect(() => {
    if (!IS_DESIGN) return undefined;
    let live = true;
    loadHistory('expenses')
      .then((res) => live && setHistory(res.list))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const ranked = useMemo(() => rankCategories(expenseCategories, history), [expenseCategories, history]);

  // A new expense starts on the category used most, once the history says
  // which that is — unless a category has already been chosen by hand.
  const pickedByHand = useRef(isEditing);
  useEffect(() => {
    if (IS_DESIGN && !pickedByHand.current && ranked[0]) setCategory(ranked[0]);
  }, [ranked]);
  const chooseCategory = useCallback((name) => {
    pickedByHand.current = true;
    setCategory(name);
  }, []);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [stampNow] = useState(() => (isEditing ? null : new Date()));
  const { shown, more } = visibleCategories(ranked, category);
  const month = useMemo(
    () => categoryMonth(history, { category, currency, date, excludeId: expense?._id }),
    [history, category, currency, date, expense]
  );
  const manageCategories = useCallback(() => {
    setSheetOpen(false);
    navigation.navigate('ManageCategories', { initialTab: 'expense' });
  }, [navigation]);

  const run = useCallback(async () => {
    const payload = { amount: parseFloat(amount), category, type: type_, currency, description, date };
    if (isEditing) {
      const updated = await client.put(`/expenses/${expense._id}`, payload);
      emit('expense', 'update', updated.data.expense);
    } else {
      const created = await client.post('/expenses', payload);
      emit('expense', 'create', created.data.expense);
    }
  }, [amount, category, type_, currency, description, date, isEditing, expense, emit]);

  const { submitting, submit } = useFormSubmit({
    run,
    success: isEditing ? t('toast.expenseSaved') : guided ? t('firstSteps.firstExpense') : t('toast.expenseAdded'),
    navigation,
    errorMessage: t('expenseForm.saveError'),
    // The first expense of a new household gets the frog, cheering, once.
    celebrate: !isEditing && guided,
  });

  function handleSave() {
    const parsed = parseFloat(amount);
    if (!amount || isNaN(parsed) || parsed <= 0) {
      setAmountError(t('expenseForm.invalidAmountMessage'));
      return;
    }
    setAmountError('');
    submit();
  }

  return (
    <FormScreen
      title={isEditing ? t('expenseForm.saveChanges') : t('nav.addExpense')}
      onSave={handleSave}
      submitting={submitting}
      saveLabel={isEditing ? t('expenseForm.saveChanges') : t('expenseForm.addExpense')}
      savingLabel={t('expenseForm.saving')}
    >
      {IS_DESIGN ? (
        <>
          {/* The form as the slip a till hands you: amount, what it was
              for, whose it is, all on one torn-off piece of paper. */}
          <Receipt
            title={isEditing ? t('receipt.editExpense') : t('receipt.newExpense')}
            stamp={formatReceiptStamp(date, language, stampNow)}
          >
            <AmountField
              plain
              surface={paperColor(theme)}
              label={t('receipt.amount').toUpperCase()}
              labelStyle={styles.printed}
              value={amount}
              onChangeText={(v) => {
                setAmount(v);
                if (amountError) setAmountError('');
              }}
              error={amountError}
              currency={currency}
              currencies={CURRENCIES}
              onPickCurrency={setCurrency}
            />
            {guided && <GuideHint arrowLeft="50%">{t('firstSteps.hintAmount')}</GuideHint>}
            <Perforation />
            <View style={styles.forHead}>
              <ReceiptCaption>{t('receipt.for').toUpperCase()}</ReceiptCaption>
              <Pressable onPress={manageCategories} hitSlop={8} style={styles.manageSmall} accessibilityRole="button">
                <Text style={styles.manageText}>{t('receipt.edit')}</Text>
              </Pressable>
            </View>
            {guided && <GuideHint>{t('firstSteps.hintFor')}</GuideHint>}
            <View style={styles.gridWrap}>
              <CategoryGrid
                shown={shown}
                more={more}
                value={category}
                categories={expenseCategories}
                onPick={chooseCategory}
                onMore={() => setSheetOpen(true)}
                moreLabel={t('receipt.more', { n: more })}
              />
            </View>
            {!!category && !guided && (
              <MonthLine category={category} date={date} current={month.current} adding={parseFloat(cleanAmount(amount)) || 0} />
            )}
            {/* Alone there is no "ours"; see below. */}
            {!isSolo && (
              <>
                <Dashes style={styles.whoseRule} />
                <WhoseRow value={type_} onChange={setType} />
              </>
            )}
          </Receipt>
          {guided && <GuideHint arrow={false} style={{ marginHorizontal: 0, marginTop: space.md }}>{t('firstSteps.hintSave')}</GuideHint>}
          <CategorySheet
            visible={sheetOpen}
            names={ranked}
            categories={expenseCategories}
            frequent={shown}
            value={category}
            onPick={chooseCategory}
            onClose={() => setSheetOpen(false)}
            onManage={manageCategories}
          />
        </>
      ) : (
        <>
        <AmountField
          label={t('expenseForm.amount')}
          value={amount}
          onChangeText={(v) => {
            setAmount(v);
            if (amountError) setAmountError('');
          }}
          error={amountError}
          currency={currency}
          currencies={CURRENCIES}
          onPickCurrency={setCurrency}
        />

        <ChipGroup
          label={t('expenseForm.category')}
          options={expenseCategories.map((c) => ({ key: c.name, label: c.name }))}
          value={category}
          onPick={setCategory}
          footer={
            <Pressable
              onPress={() => navigation.navigate('ManageCategories', { initialTab: 'expense' })}
              style={styles.manage}
              accessibilityRole="button"
            >
              <Text style={styles.manageText}>{t('expenseForm.manageCategories')}</Text>
            </Pressable>
          }
        />

        {/* Alone there is no "ours", so the choice is not offered and every
            expense stays personal. The field remains on the record, so nothing
            needs migrating if somebody joins later. */}
        {!isSolo && (
          <SegmentGroup
            label={t('expenseForm.type')}
            options={EXPENSE_TYPES.map((o) => ({
              key: o,
              label: o === 'personal' ? t('dayDetail.personal') : t('dayDetail.together'),
            }))}
            value={type_}
            onPick={setType}
          />
        )}
        </>
      )}

      <TextField
        label={t('expenseForm.description')}
        placeholder={t('expenseForm.descriptionPlaceholder')}
        value={description}
        onChangeText={setDescription}
        maxLength={MAX.description}
        returnKeyType="done"
      />
    </FormScreen>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    manage: { minHeight: 38, justifyContent: 'center', marginTop: space.xs },
    manageText: { ...type.secondary, color: theme.primary },
    printed: { fontFamily: font.monoMedium, fontSize: 11, letterSpacing: 1.4, fontWeight: 'normal' },
    forHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.md, paddingTop: 2 },
    manageSmall: { minHeight: 32, justifyContent: 'center' },
    gridWrap: { paddingHorizontal: space.sm + 6, paddingTop: space.xs },
    whoseRule: { marginHorizontal: space.md, marginTop: space.md - 2 },
  });
}
