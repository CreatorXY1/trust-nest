import { describe, expect, it } from 'vitest';
import { PRODUCT_CATEGORY_OPTIONS, PRODUCT_CATEGORY_GROUPS, normalizeProductCategory } from '../../constants/productCategories';

describe('marketplace product categories', () => {
  it('exposes the six manager-owned categories to buyer and seller surfaces', () => {
    expect(PRODUCT_CATEGORY_OPTIONS).toEqual([
      'Furniture',
      'Kitchen & Dining',
      'Shoe & Apparel',
      'Consumer Electronics',
      'Home Storage',
      'Other',
    ]);
    expect(PRODUCT_CATEGORY_GROUPS).toHaveLength(6);
  });

  it('maps legacy category values to Other', () => {
    expect(normalizeProductCategory('Electrical Tools')).toBe('Other');
    expect(normalizeProductCategory('home storage')).toBe('Home Storage');
  });
});
