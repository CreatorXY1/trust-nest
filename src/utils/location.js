import { normalizeCountryName } from '../constants/countryCurrency';

const DEFAULT_GEOLOCATION_OPTIONS = {
  enableHighAccuracy: true,
  timeout: 14000,
  maximumAge: 0,
};

export function resolveLocationString(location) {
  const parts = [
    location?.city || '',
    location?.region || '',
    location?.country || '',
  ]
    .map((item) => String(item).trim())
    .filter(Boolean);

  return parts.join(', ');
}

export function getLocationMapEmbedUrl(location) {
  if (location?.latitude == null || location?.longitude == null
      || String(location.latitude).trim() === '' || String(location.longitude).trim() === '') return '';

  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';

  const latSpan = 0.03;
  const lonSpan = 0.05;
  const bbox = [
    longitude - lonSpan,
    latitude - latSpan,
    longitude + lonSpan,
    latitude + latSpan,
  ]
    .map((item) => item.toFixed(6))
    .join('%2C');

  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${latitude.toFixed(6)}%2C${longitude.toFixed(6)}`;
}

export function buildSuggestedAddressLine(location) {
  const locality = String(location?.locality ?? '').trim();
  const city = String(location?.city ?? '').trim();
  const plusCode = String(location?.plusCode ?? '').trim();

  return locality || city || plusCode || '';
}

export async function reverseGeocode(latitude, longitude, options = {}) {
  const { normalizeCountry = normalizeCountryName } = options;
  const apiBase = import.meta.env.VITE_API_BASE ?? '/api';
  const path = `/location/reverse-geocode?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}`;
  const endpoint = /^https?:\/\//i.test(apiBase)
    ? `${apiBase.replace(/\/+$/, '')}${path}`
    : new URL(
      `${apiBase}${path}`,
      typeof window !== 'undefined' ? (window.location?.origin || 'http://localhost') : 'http://localhost'
    ).toString();
  const response = await fetch(endpoint);

  if (!response.ok) {
    throw new Error('Could not retrieve location details from map service.');
  }

  const payload = await response.json();
  const locality = payload.locality || payload.address?.suburb || payload.address?.neighbourhood || '';
  const city = payload.city || payload.address?.city || payload.address?.town || payload.address?.municipality || '';
  const region = payload.principalSubdivision || payload.address?.state || payload.address?.region || '';
  const country = normalizeCountry(payload.countryName || '');
  const postcode = payload.postcode || '';
  const plusCode = payload.plusCode || '';
  const addressLine1 = payload.addressLine1 || payload.address?.road || '';

  return {
    city,
    region,
    country,
    postcode,
    locality,
    plusCode,
    addressLine1: addressLine1 || buildSuggestedAddressLine({ locality, city, plusCode }),
  };
}

export function requestCurrentPosition(geolocationOptions = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator?.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position),
      (errorInfo) => {
        if (errorInfo?.code === 1) reject(new Error('Location permission denied.'));
        else if (errorInfo?.code === 2) reject(new Error('Location unavailable.'));
        else if (errorInfo?.code === 3) reject(new Error('Location request timed out.'));
        else reject(new Error('Unable to detect location.'));
      },
      { ...DEFAULT_GEOLOCATION_OPTIONS, ...geolocationOptions }
    );
  });
}
