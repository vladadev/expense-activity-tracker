import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { translations } from '../i18n/translations';
import { formatNumber } from '../i18n/numberFormat';
import { pluralForm } from '../i18n/plural';
import { useAuth } from './AuthContext';
import client from '../api/client';

const LANGUAGE_KEY_PREFIX = 'app_language_';
const CURRENCY_KEY_PREFIX = 'app_currency_';
const HIDE_AMOUNTS_KEY_PREFIX = 'app_hide_amounts_';

const DEFAULT_LANGUAGE = 'sr';
const DEFAULT_CURRENCY = 'RSD';

const CURRENCY_SYMBOLS = { RSD: 'RSD', EUR: '€', USD: '$' };

const SettingsContext = createContext(null);

// The mails about an account are written by the server, in this language. When
// it cannot be reached it is told the next time the app opens.
const tellServer = (lang) => client.put('/auth/lang', { lang }, { noHousehold: true }).catch(() => {});

export function SettingsProvider({ children }) {
  const { user } = useAuth();
  const [language, setLanguageState] = useState(DEFAULT_LANGUAGE);
  const [currency, setCurrencyState] = useState(DEFAULT_CURRENCY);
  // "Privacy mode": blurs every displayed amount so the app can be shown to
  // other people without revealing the household's finances. Deliberately
  // sticky across restarts — if you turned it on to show someone the app, it
  // must still be on the next time you hand them the phone.
  const [hideAmounts, setHideAmountsState] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Keyed by account, not just device — see ThemeContext for why (two
  // people can share a physical phone during testing/use).
  const languageKey = user ? `${LANGUAGE_KEY_PREFIX}${user.id}` : null;
  const currencyKey = user ? `${CURRENCY_KEY_PREFIX}${user.id}` : null;
  const hideAmountsKey = user ? `${HIDE_AMOUNTS_KEY_PREFIX}${user.id}` : null;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!languageKey || !currencyKey || !hideAmountsKey) {
        setLanguageState(DEFAULT_LANGUAGE);
        setCurrencyState(DEFAULT_CURRENCY);
        setHideAmountsState(false);
        setLoaded(true);
        return;
      }
      const [storedLanguage, storedCurrency, storedHideAmounts] = await Promise.all([
        AsyncStorage.getItem(languageKey),
        AsyncStorage.getItem(currencyKey),
        AsyncStorage.getItem(hideAmountsKey),
      ]);
      if (!cancelled) {
        setLanguageState(storedLanguage || DEFAULT_LANGUAGE);
        setCurrencyState(storedCurrency || DEFAULT_CURRENCY);
        setHideAmountsState(storedHideAmounts === '1');
        setLoaded(true);
        if ((storedLanguage || DEFAULT_LANGUAGE) !== user.lang) tellServer(storedLanguage || DEFAULT_LANGUAGE);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [languageKey, currencyKey, hideAmountsKey]);

  const setLanguage = useCallback(
    async (lang) => {
      setLanguageState(lang);
      if (!languageKey) return;
      await AsyncStorage.setItem(languageKey, lang);
      tellServer(lang);
    },
    [languageKey]
  );

  const setCurrency = useCallback(
    async (curr) => {
      setCurrencyState(curr);
      if (currencyKey) await AsyncStorage.setItem(currencyKey, curr);
    },
    [currencyKey]
  );

  // State flips first so the tap feels instant; the write is fire-and-forget
  // because a failed write only costs the setting on the next launch.
  const toggleHideAmounts = useCallback(() => {
    setHideAmountsState((prev) => {
      const next = !prev;
      if (hideAmountsKey) AsyncStorage.setItem(hideAmountsKey, next ? '1' : '0');
      return next;
    });
  }, [hideAmountsKey]);

  const t = useCallback(
    (key, params) => {
      // A `count` picks the plural variant (key_one, key_few) when the
      // language has one; the plain key is the remaining form.
      let lookup = key;
      if (params && typeof params.count === 'number') {
        const form = pluralForm(params.count, language);
        if (form !== 'other' && translations[language]?.[`${key}_${form}`] != null) lookup = `${key}_${form}`;
      }
      let str = translations[language]?.[lookup] ?? translations[DEFAULT_LANGUAGE][key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          str = str.replace(`{${k}}`, v);
        }
      }
      return str;
    },
    [language]
  );

  const formatAmount = useCallback(
    (amount, currencyCode) => {
      const code = currencyCode || DEFAULT_CURRENCY;
      const symbol = CURRENCY_SYMBOLS[code] || code;
      const formatted = formatNumber(amount, language, code === 'RSD' ? 0 : 2);
      return code === 'RSD' ? `${formatted} ${symbol}` : `${symbol}${formatted}`;
    },
    [language]
  );

  // A bare number in the app's language, for figures written without a
  // currency beside them ("of income 260.000").
  const formatPlain = useCallback((value) => formatNumber(Math.round(value), language), [language]);

  // Held still between changes. Nearly every component in the app reads this
  // context, and a fresh object on each render of the provider re-rendered
  // all of them at once whenever anything above it moved.
  const value = useMemo(
    () => ({ language, setLanguage, currency, setCurrency, t, formatAmount, formatPlain, hideAmounts, toggleHideAmounts }),
    [language, setLanguage, currency, setCurrency, t, formatAmount, formatPlain, hideAmounts, toggleHideAmounts]
  );

  if (!loaded) return null;

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
