import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { CURRENCY_OPTIONS } from '../constants/countryCurrency';
import { currency as formatCurrency } from '../utils/formatters';
import { currencyAPI } from '../services/api';
import { useAuth } from './AuthContext';

const CurrencyContext = createContext(null);

const STORAGE_KEY = 'tn_currency_code';
const DEFAULT_CURRENCY = 'USD';
const COMMON_CURRENCIES = ['USD', 'PHP', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'SGD', 'HKD', 'INR'];
const REFRESH_INTERVAL_MS = 30 * 60 * 1000;

function normalizeCurrencyCode(value) {
  const normalized = String(value ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(normalized) ? normalized : '';
}

function buildCurrencyOptions(currentCurrency = '') {
  const byCode = new Map(CURRENCY_OPTIONS.map((entry) => [entry.code, entry]));
  const preferredOrder = Array.from(
    new Set([currentCurrency, ...COMMON_CURRENCIES].map(normalizeCurrencyCode).filter(Boolean))
  );

  const preferred = preferredOrder
    .map((code) => byCode.get(code))
    .filter(Boolean);
  const others = CURRENCY_OPTIONS.filter((entry) => !preferredOrder.includes(entry.code));
  return [...preferred, ...others];
}

function getCurrencySymbol(code) {
  try {
    const parts = new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).formatToParts(0);
    return parts.find((item) => item.type === 'currency')?.value ?? code;
  } catch {
    return code;
  }
}

export function CurrencyProvider({ children }) {
  const { user, updateUser } = useAuth();
  const [currencyCode, setCurrencyCodeState] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_CURRENCY;
    const stored = normalizeCurrencyCode(window.localStorage.getItem(STORAGE_KEY));
    return stored || DEFAULT_CURRENCY;
  });
  const [rates, setRates] = useState({ USD: 1 });
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState(null);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [preferenceSaving, setPreferenceSaving] = useState(false);
  const [preferenceError, setPreferenceError] = useState('');

  const role = String(user?.role ?? '').toLowerCase();
  const userPreferredCurrency = normalizeCurrencyCode(user?.preferred_currency);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const stored = normalizeCurrencyCode(window.localStorage.getItem(STORAGE_KEY));
    if (stored) {
      setCurrencyCodeState(stored);
      return;
    }
    if (userPreferredCurrency) {
      setCurrencyCodeState(userPreferredCurrency);
    }
  }, [userPreferredCurrency]);

  const loadRates = useCallback(async () => {
    try {
      setRatesLoading(true);
      const data = await currencyAPI.getRates();
      const payloadRates = data?.rates && typeof data.rates === 'object' ? data.rates : {};
      const nextRates = { USD: 1 };
      Object.entries(payloadRates).forEach(([codeRaw, rateRaw]) => {
        const code = normalizeCurrencyCode(codeRaw);
        const rate = Number(rateRaw);
        if (!code) return;
        if (!Number.isFinite(rate) || rate <= 0) return;
        nextRates[code] = rate;
      });
      setRates(nextRates);
      setRatesUpdatedAt(data?.updated_at ?? new Date().toISOString());
    } catch {
      setRates((prev) => (prev && Object.keys(prev).length ? prev : { USD: 1 }));
    } finally {
      setRatesLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadRates();
    })();
    const id = window.setInterval(() => {
      loadRates().catch(() => { });
    }, REFRESH_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [loadRates]);

  const getRate = useCallback((codeRaw) => {
    const code = normalizeCurrencyCode(codeRaw) || DEFAULT_CURRENCY;
    if (code === DEFAULT_CURRENCY) return 1;
    const rate = Number(rates[code]);
    return Number.isFinite(rate) && rate > 0 ? rate : 1;
  }, [rates]);

  const convertUsdTo = useCallback((amount, codeRaw = currencyCode) => {
    const value = Number(amount);
    if (!Number.isFinite(value)) return 0;
    return value * getRate(codeRaw);
  }, [currencyCode, getRate]);

  const convertToUsd = useCallback((amount, codeRaw = currencyCode) => {
    const value = Number(amount);
    if (!Number.isFinite(value)) return 0;
    const rate = getRate(codeRaw);
    return rate > 0 ? value / rate : value;
  }, [currencyCode, getRate]);

  const formatAmount = useCallback((amountUsd, codeRaw = currencyCode) => {
    const code = normalizeCurrencyCode(codeRaw) || DEFAULT_CURRENCY;
    const converted = convertUsdTo(amountUsd, code);
    return formatCurrency(converted, code);
  }, [convertUsdTo, currencyCode]);

  // Format an amount in a specific currency WITHOUT conversion (for values already in that currency)
  const formatRaw = useCallback((amount, codeRaw = currencyCode) => {
    const code = normalizeCurrencyCode(codeRaw) || DEFAULT_CURRENCY;
    return formatCurrency(amount, code);
  }, [currencyCode]);

  const setCurrencyCode = useCallback(async (nextCodeRaw, options = {}) => {
    const nextCode = normalizeCurrencyCode(nextCodeRaw);
    if (!nextCode) return false;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, nextCode);
    }
    setCurrencyCodeState(nextCode);

    const shouldSyncProfile = options.syncProfile !== false;
    const isBuyer = role === 'buyer';
    if (!shouldSyncProfile || !isBuyer || !user || userPreferredCurrency === nextCode) {
      return true;
    }

    try {
      setPreferenceSaving(true);
      setPreferenceError('');
      await updateUser({ preferredCurrency: nextCode });
    } catch (err) {
      setPreferenceError(err?.message ?? 'Failed to save preferred currency.');
    } finally {
      setPreferenceSaving(false);
    }
    return true;
  }, [role, updateUser, user, userPreferredCurrency]);

  const options = useMemo(() => buildCurrencyOptions(currencyCode), [currencyCode]);
  const currencySymbol = useMemo(() => getCurrencySymbol(currencyCode), [currencyCode]);

  const value = useMemo(() => ({
    currencyCode,
    currencySymbol,
    availableCurrencies: options,
    ratesUpdatedAt,
    ratesLoading,
    preferenceSaving,
    preferenceError,
    setCurrencyCode,
    clearPreferenceError: () => setPreferenceError(''),
    getRate,
    convertUsdTo,
    convertToUsd,
    formatAmount,
    formatRaw,
  }), [
    currencyCode,
    currencySymbol,
    options,
    ratesUpdatedAt,
    ratesLoading,
    preferenceSaving,
    preferenceError,
    setCurrencyCode,
    getRate,
    convertUsdTo,
    convertToUsd,
    formatAmount,
    formatRaw,
  ]);

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error('useCurrency must be used inside CurrencyProvider');
  return ctx;
}
