export const SELLER_COMPANIES = [
  {
    slug: 'aurum-tech',
    name: 'Aurum Tech Supply',
    category: 'Electronics and smart devices',
    blurb: 'Consumer gadgets, accessories, and connected home essentials.',
  },
  {
    slug: 'harbor-home',
    name: 'Harbor Home Goods',
    category: 'Home, kitchen, and lifestyle',
    blurb: 'Everyday home products, decor, and practical kitchen finds.',
  },
  {
    slug: 'summit-outfitters',
    name: 'Summit Outfitters',
    category: 'Outdoor and travel gear',
    blurb: 'Durable apparel, travel accessories, and adventure-ready gear.',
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
