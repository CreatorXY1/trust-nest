export const PRODUCT_CATEGORY_GROUPS = [
  { label: 'Furniture', options: ['Furniture'] },
  { label: 'Bedding & Sleep', options: ['Bedding & Sleep'] },
  { label: 'Kitchen & Dining', options: ['Kitchen & Dining'] },
  { label: 'Home Decor', options: ['Home Decor'] },
  { label: 'Fire Safety', options: ['Fire Safety'] },
  { label: 'Surveillance', options: ['Surveillance'] },
  { label: 'Communication', options: ['Communication'] },
  { label: 'Large Appliances', options: ['Large Appliances'] },
  { label: 'Entertainment', options: ['Entertainment'] },
  { label: 'Electrical Tools', options: ['Electrical Tools'] },
];

export const PRODUCT_CATEGORY_OPTIONS = PRODUCT_CATEGORY_GROUPS.flatMap((group) => group.options);
