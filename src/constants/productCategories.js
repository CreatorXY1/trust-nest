export const PRODUCT_CATEGORY_GROUPS = [
  { label: 'Furniture', options: ['Furniture'] },
  { label: 'Kitchen & Dining', options: ['Kitchen & Dining'] },
  { label: 'Shoe & Apparel', options: ['Shoe & Apparel'] },
  { label: 'Consumer Electronics', options: ['Consumer Electronics'] },
  { label: 'Home Storage', options: ['Home Storage'] },
  { label: 'Other', options: ['Other'] },
];

export const PRODUCT_CATEGORY_OPTIONS = PRODUCT_CATEGORY_GROUPS.flatMap((group) => group.options);

export function normalizeProductCategory(value) {
  const normalized = String(value ?? '').trim().toLowerCase();
  return PRODUCT_CATEGORY_OPTIONS.find((category) => category.toLowerCase() === normalized) ?? 'Other';
}
