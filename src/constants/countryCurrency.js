const COUNTRY_CURRENCY_ENTRIES = [
  { country: 'Philippines', currencyCode: 'PHP' },
];

const COUNTRY_NAME_ALIASES = {
  'bolivia (plurinational state of)': 'Bolivia',
  'brunei': 'Brunei Darussalam',
  'congo-brazzaville': 'Congo',
  'congo, republic of the': 'Congo',
  'congo, the democratic republic of the': 'Democratic Republic of the Congo',
  'czech republic': 'Czechia',
  "democratic people's republic of korea": 'North Korea',
  'eswatini (fmr. swaziland)': 'Eswatini',
  'holy see': 'Vatican City',
  'iran (islamic republic of)': 'Iran',
  "korea, democratic people's republic of": 'North Korea',
  'korea, republic of': 'South Korea',
  "lao people's democratic republic": 'Laos',
  'moldova, republic of': 'Moldova',
  'palestinian territory': 'Palestine',
  'palestinian territories': 'Palestine',
  'republic of korea': 'South Korea',
  'republic of moldova': 'Moldova',
  'russian federation': 'Russia',
  'syrian arab republic': 'Syria',
  'the bahamas': 'Bahamas',
  'the gambia': 'Gambia',
  'turkiye': 'Turkey',
  'united republic of tanzania': 'Tanzania',
  'united states of america': 'United States',
  'venezuela (bolivarian republic of)': 'Venezuela',
  'viet nam': 'Vietnam',
};

function titleCurrencyName(code) {
  try {
    const formatter = new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'name',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
    const currencyPart = formatter.formatToParts(0).find((item) => item.type === 'currency');
    return currencyPart?.value ?? code;
  } catch {
    return code;
  }
}

export const COUNTRY_CURRENCY_DATA = COUNTRY_CURRENCY_ENTRIES.map((item) => ({
  ...item,
  currencyName: titleCurrencyName(item.currencyCode),
}));

const COUNTRY_LOOKUP = new Map(
  COUNTRY_CURRENCY_DATA.map((item) => [item.country.toLowerCase(), item])
);

export const COUNTRIES = COUNTRY_CURRENCY_DATA.map((item) => item.country);

export const CURRENCY_OPTIONS = Array.from(
  COUNTRY_CURRENCY_DATA.reduce((map, item) => {
    if (!map.has(item.currencyCode)) {
      map.set(item.currencyCode, {
        code: item.currencyCode,
        name: item.currencyName,
      });
    }
    return map;
  }, new Map())
    .values()
).sort((a, b) => a.code.localeCompare(b.code));

export function normalizeCountryName(value = '') {
  const normalized = String(value).trim();
  if (!normalized) return '';

  const lowered = normalized.toLowerCase();
  if (COUNTRY_LOOKUP.has(lowered)) return COUNTRY_LOOKUP.get(lowered).country;

  const alias = COUNTRY_NAME_ALIASES[lowered];
  if (alias) return alias;

  const compact = lowered.replace(/\s+/g, ' ').replace(/[.]/g, '');
  const byCompactAlias = COUNTRY_NAME_ALIASES[compact];
  if (byCompactAlias) return byCompactAlias;

  return normalized;
}

export function getCurrencyForCountry(countryName = '') {
  const normalizedCountry = normalizeCountryName(countryName);
  const entry = COUNTRY_LOOKUP.get(normalizedCountry.toLowerCase());
  return entry?.currencyCode ?? '';
}

export function getCurrencyName(currencyCode = '') {
  const code = String(currencyCode).trim().toUpperCase();
  if (!code) return '';
  const found = CURRENCY_OPTIONS.find((item) => item.code === code);
  return found?.name ?? code;
}
