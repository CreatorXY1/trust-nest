const COUNTRY_CURRENCY_ENTRIES = [
  { country: 'Afghanistan', currencyCode: 'AFN' },
  { country: 'Albania', currencyCode: 'ALL' },
  { country: 'Algeria', currencyCode: 'DZD' },
  { country: 'Andorra', currencyCode: 'EUR' },
  { country: 'Angola', currencyCode: 'AOA' },
  { country: 'Antigua and Barbuda', currencyCode: 'XCD' },
  { country: 'Argentina', currencyCode: 'ARS' },
  { country: 'Armenia', currencyCode: 'AMD' },
  { country: 'Australia', currencyCode: 'AUD' },
  { country: 'Austria', currencyCode: 'EUR' },
  { country: 'Azerbaijan', currencyCode: 'AZN' },
  { country: 'Bahamas', currencyCode: 'BSD' },
  { country: 'Bahrain', currencyCode: 'BHD' },
  { country: 'Bangladesh', currencyCode: 'BDT' },
  { country: 'Barbados', currencyCode: 'BBD' },
  { country: 'Belarus', currencyCode: 'BYN' },
  { country: 'Belgium', currencyCode: 'EUR' },
  { country: 'Belize', currencyCode: 'BZD' },
  { country: 'Benin', currencyCode: 'XOF' },
  { country: 'Bhutan', currencyCode: 'BTN' },
  { country: 'Bolivia', currencyCode: 'BOB' },
  { country: 'Bosnia and Herzegovina', currencyCode: 'BAM' },
  { country: 'Botswana', currencyCode: 'BWP' },
  { country: 'Brazil', currencyCode: 'BRL' },
  { country: 'Brunei Darussalam', currencyCode: 'BND' },
  { country: 'Bulgaria', currencyCode: 'BGN' },
  { country: 'Burkina Faso', currencyCode: 'XOF' },
  { country: 'Burundi', currencyCode: 'BIF' },
  { country: 'Cabo Verde', currencyCode: 'CVE' },
  { country: 'Cambodia', currencyCode: 'KHR' },
  { country: 'Cameroon', currencyCode: 'XAF' },
  { country: 'Canada', currencyCode: 'CAD' },
  { country: 'Central African Republic', currencyCode: 'XAF' },
  { country: 'Chad', currencyCode: 'XAF' },
  { country: 'Chile', currencyCode: 'CLP' },
  { country: 'China', currencyCode: 'CNY' },
  { country: 'Colombia', currencyCode: 'COP' },
  { country: 'Comoros', currencyCode: 'KMF' },
  { country: 'Congo', currencyCode: 'XAF' },
  { country: 'Costa Rica', currencyCode: 'CRC' },
  { country: "Cote d'Ivoire", currencyCode: 'XOF' },
  { country: 'Croatia', currencyCode: 'EUR' },
  { country: 'Cuba', currencyCode: 'CUP' },
  { country: 'Cyprus', currencyCode: 'EUR' },
  { country: 'Czechia', currencyCode: 'CZK' },
  { country: 'Democratic Republic of the Congo', currencyCode: 'CDF' },
  { country: 'Denmark', currencyCode: 'DKK' },
  { country: 'Djibouti', currencyCode: 'DJF' },
  { country: 'Dominica', currencyCode: 'XCD' },
  { country: 'Dominican Republic', currencyCode: 'DOP' },
  { country: 'Ecuador', currencyCode: 'USD' },
  { country: 'Egypt', currencyCode: 'EGP' },
  { country: 'El Salvador', currencyCode: 'USD' },
  { country: 'Equatorial Guinea', currencyCode: 'XAF' },
  { country: 'Eritrea', currencyCode: 'ERN' },
  { country: 'Estonia', currencyCode: 'EUR' },
  { country: 'Eswatini', currencyCode: 'SZL' },
  { country: 'Ethiopia', currencyCode: 'ETB' },
  { country: 'Fiji', currencyCode: 'FJD' },
  { country: 'Finland', currencyCode: 'EUR' },
  { country: 'France', currencyCode: 'EUR' },
  { country: 'Gabon', currencyCode: 'XAF' },
  { country: 'Gambia', currencyCode: 'GMD' },
  { country: 'Georgia', currencyCode: 'GEL' },
  { country: 'Germany', currencyCode: 'EUR' },
  { country: 'Ghana', currencyCode: 'GHS' },
  { country: 'Greece', currencyCode: 'EUR' },
  { country: 'Grenada', currencyCode: 'XCD' },
  { country: 'Guatemala', currencyCode: 'GTQ' },
  { country: 'Guinea', currencyCode: 'GNF' },
  { country: 'Guinea-Bissau', currencyCode: 'XOF' },
  { country: 'Guyana', currencyCode: 'GYD' },
  { country: 'Haiti', currencyCode: 'HTG' },
  { country: 'Honduras', currencyCode: 'HNL' },
  { country: 'Hungary', currencyCode: 'HUF' },
  { country: 'Iceland', currencyCode: 'ISK' },
  { country: 'India', currencyCode: 'INR' },
  { country: 'Indonesia', currencyCode: 'IDR' },
  { country: 'Iran', currencyCode: 'IRR' },
  { country: 'Iraq', currencyCode: 'IQD' },
  { country: 'Ireland', currencyCode: 'EUR' },
  { country: 'Israel', currencyCode: 'ILS' },
  { country: 'Italy', currencyCode: 'EUR' },
  { country: 'Jamaica', currencyCode: 'JMD' },
  { country: 'Japan', currencyCode: 'JPY' },
  { country: 'Jordan', currencyCode: 'JOD' },
  { country: 'Kazakhstan', currencyCode: 'KZT' },
  { country: 'Kenya', currencyCode: 'KES' },
  { country: 'Kiribati', currencyCode: 'AUD' },
  { country: 'Kuwait', currencyCode: 'KWD' },
  { country: 'Kyrgyzstan', currencyCode: 'KGS' },
  { country: 'Laos', currencyCode: 'LAK' },
  { country: 'Latvia', currencyCode: 'EUR' },
  { country: 'Lebanon', currencyCode: 'LBP' },
  { country: 'Lesotho', currencyCode: 'LSL' },
  { country: 'Liberia', currencyCode: 'LRD' },
  { country: 'Libya', currencyCode: 'LYD' },
  { country: 'Liechtenstein', currencyCode: 'CHF' },
  { country: 'Lithuania', currencyCode: 'EUR' },
  { country: 'Luxembourg', currencyCode: 'EUR' },
  { country: 'Madagascar', currencyCode: 'MGA' },
  { country: 'Malawi', currencyCode: 'MWK' },
  { country: 'Malaysia', currencyCode: 'MYR' },
  { country: 'Maldives', currencyCode: 'MVR' },
  { country: 'Mali', currencyCode: 'XOF' },
  { country: 'Malta', currencyCode: 'EUR' },
  { country: 'Marshall Islands', currencyCode: 'USD' },
  { country: 'Mauritania', currencyCode: 'MRU' },
  { country: 'Mauritius', currencyCode: 'MUR' },
  { country: 'Mexico', currencyCode: 'MXN' },
  { country: 'Micronesia', currencyCode: 'USD' },
  { country: 'Moldova', currencyCode: 'MDL' },
  { country: 'Monaco', currencyCode: 'EUR' },
  { country: 'Mongolia', currencyCode: 'MNT' },
  { country: 'Montenegro', currencyCode: 'EUR' },
  { country: 'Morocco', currencyCode: 'MAD' },
  { country: 'Mozambique', currencyCode: 'MZN' },
  { country: 'Myanmar', currencyCode: 'MMK' },
  { country: 'Namibia', currencyCode: 'NAD' },
  { country: 'Nauru', currencyCode: 'AUD' },
  { country: 'Nepal', currencyCode: 'NPR' },
  { country: 'Netherlands', currencyCode: 'EUR' },
  { country: 'New Zealand', currencyCode: 'NZD' },
  { country: 'Nicaragua', currencyCode: 'NIO' },
  { country: 'Niger', currencyCode: 'XOF' },
  { country: 'Nigeria', currencyCode: 'NGN' },
  { country: 'North Korea', currencyCode: 'KPW' },
  { country: 'North Macedonia', currencyCode: 'MKD' },
  { country: 'Norway', currencyCode: 'NOK' },
  { country: 'Oman', currencyCode: 'OMR' },
  { country: 'Pakistan', currencyCode: 'PKR' },
  { country: 'Palau', currencyCode: 'USD' },
  { country: 'Palestine', currencyCode: 'ILS' },
  { country: 'Panama', currencyCode: 'PAB' },
  { country: 'Papua New Guinea', currencyCode: 'PGK' },
  { country: 'Paraguay', currencyCode: 'PYG' },
  { country: 'Peru', currencyCode: 'PEN' },
  { country: 'Philippines', currencyCode: 'PHP' },
  { country: 'Poland', currencyCode: 'PLN' },
  { country: 'Portugal', currencyCode: 'EUR' },
  { country: 'Qatar', currencyCode: 'QAR' },
  { country: 'Romania', currencyCode: 'RON' },
  { country: 'Russia', currencyCode: 'RUB' },
  { country: 'Rwanda', currencyCode: 'RWF' },
  { country: 'Saint Kitts and Nevis', currencyCode: 'XCD' },
  { country: 'Saint Lucia', currencyCode: 'XCD' },
  { country: 'Saint Vincent and the Grenadines', currencyCode: 'XCD' },
  { country: 'Samoa', currencyCode: 'WST' },
  { country: 'San Marino', currencyCode: 'EUR' },
  { country: 'Sao Tome and Principe', currencyCode: 'STN' },
  { country: 'Saudi Arabia', currencyCode: 'SAR' },
  { country: 'Senegal', currencyCode: 'XOF' },
  { country: 'Serbia', currencyCode: 'RSD' },
  { country: 'Seychelles', currencyCode: 'SCR' },
  { country: 'Sierra Leone', currencyCode: 'SLE' },
  { country: 'Singapore', currencyCode: 'SGD' },
  { country: 'Slovakia', currencyCode: 'EUR' },
  { country: 'Slovenia', currencyCode: 'EUR' },
  { country: 'Solomon Islands', currencyCode: 'SBD' },
  { country: 'Somalia', currencyCode: 'SOS' },
  { country: 'South Africa', currencyCode: 'ZAR' },
  { country: 'South Korea', currencyCode: 'KRW' },
  { country: 'South Sudan', currencyCode: 'SSP' },
  { country: 'Spain', currencyCode: 'EUR' },
  { country: 'Sri Lanka', currencyCode: 'LKR' },
  { country: 'Sudan', currencyCode: 'SDG' },
  { country: 'Suriname', currencyCode: 'SRD' },
  { country: 'Sweden', currencyCode: 'SEK' },
  { country: 'Switzerland', currencyCode: 'CHF' },
  { country: 'Syria', currencyCode: 'SYP' },
  { country: 'Tajikistan', currencyCode: 'TJS' },
  { country: 'Tanzania', currencyCode: 'TZS' },
  { country: 'Thailand', currencyCode: 'THB' },
  { country: 'Timor-Leste', currencyCode: 'USD' },
  { country: 'Togo', currencyCode: 'XOF' },
  { country: 'Tonga', currencyCode: 'TOP' },
  { country: 'Trinidad and Tobago', currencyCode: 'TTD' },
  { country: 'Tunisia', currencyCode: 'TND' },
  { country: 'Turkey', currencyCode: 'TRY' },
  { country: 'Turkmenistan', currencyCode: 'TMT' },
  { country: 'Tuvalu', currencyCode: 'AUD' },
  { country: 'Uganda', currencyCode: 'UGX' },
  { country: 'Ukraine', currencyCode: 'UAH' },
  { country: 'United Arab Emirates', currencyCode: 'AED' },
  { country: 'United Kingdom', currencyCode: 'GBP' },
  { country: 'United States', currencyCode: 'USD' },
  { country: 'Uruguay', currencyCode: 'UYU' },
  { country: 'Uzbekistan', currencyCode: 'UZS' },
  { country: 'Vanuatu', currencyCode: 'VUV' },
  { country: 'Vatican City', currencyCode: 'EUR' },
  { country: 'Venezuela', currencyCode: 'VES' },
  { country: 'Vietnam', currencyCode: 'VND' },
  { country: 'Yemen', currencyCode: 'YER' },
  { country: 'Zambia', currencyCode: 'ZMW' },
  { country: 'Zimbabwe', currencyCode: 'USD' },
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
