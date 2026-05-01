export const SELLER_COMPANIES = [
  {
    slug: 'mandaue-foam',
    name: 'Mandaue Foam',
    category: 'Furniture and home essentials',
    blurb: 'Furniture, mattresses, decor, and practical home living products.',
  },
  {
    slug: 'soworthy-marketing-corporation',
    name: 'Soworthy Marketing Corporation',
    category: 'Marketing and retail products',
    blurb: 'Company-approved goods and retail products for online selling.',
  },
  {
    slug: 'fiesta-appliance-buhangin',
    name: 'Fiesta Appliance Buhangin',
    category: 'Appliances and electronics',
    blurb: 'Home appliances, electronics, and branch-supported product listings.',
  },
];

export function normalizeSellerCompany(value) {
  const input = String(value ?? '').trim().toLowerCase();
  return SELLER_COMPANIES.some((company) => company.slug === input) ? input : '';
}

export function getSellerCompany(value) {
  const slug = normalizeSellerCompany(value);
  return SELLER_COMPANIES.find((company) => company.slug === slug) ?? null;
}
