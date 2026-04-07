export const PRODUCT_CATEGORY_GROUPS = [
  {
    label: 'Electronics',
    options: [
      'Electronics > Smartphones',
      'Electronics > Laptops',
      'Electronics > Tablets',
      'Electronics > Cameras',
      'Electronics > Audio',
      'Electronics > Gaming Consoles',
      'Electronics > Appliances',
      'Electronics > Accessories',
    ],
  },
  {
    label: 'Fashion',
    options: [
      'Fashion > Men Clothing',
      'Fashion > Women Clothing',
      'Fashion > Footwear',
      'Fashion > Bags',
      'Fashion > Jewelry',
      'Fashion > Watches',
    ],
  },
  {
    label: 'Home & Living',
    options: [
      'Home & Living > Furniture',
      'Home & Living > Kitchenware',
      'Home & Living > Home Decor',
      'Home & Living > Bedding',
      'Home & Living > Lighting',
      'Home & Living > Home Improvement',
    ],
  },
  {
    label: 'Beauty & Health',
    options: [
      'Beauty & Health > Skincare',
      'Beauty & Health > Makeup',
      'Beauty & Health > Hair Care',
      'Beauty & Health > Fragrances',
      'Beauty & Health > Wellness',
    ],
  },
  {
    label: 'Sports & Outdoors',
    options: [
      'Sports & Outdoors > Fitness',
      'Sports & Outdoors > Cycling',
      'Sports & Outdoors > Camping',
      'Sports & Outdoors > Team Sports',
      'Sports & Outdoors > Outdoor Gear',
    ],
  },
  {
    label: 'Hobbies & Collectibles',
    options: [
      'Hobbies & Collectibles > Toys & Games',
      'Hobbies & Collectibles > Books',
      'Hobbies & Collectibles > Stationery',
      'Hobbies & Collectibles > Collectibles',
      'Hobbies & Collectibles > Musical Instruments',
    ],
  },
  {
    label: 'Auto & Tools',
    options: [
      'Auto & Tools > Car Accessories',
      'Auto & Tools > Motorcycle Parts',
      'Auto & Tools > Tools & Hardware',
      'Auto & Tools > Industrial Supplies',
    ],
  },
  {
    label: 'Other',
    options: [
      'Other > Pet Supplies',
      'Other > Groceries',
      'Other > Office Supplies',
      'Other > Other',
    ],
  },
];

export const PRODUCT_CATEGORY_OPTIONS = PRODUCT_CATEGORY_GROUPS.flatMap((group) => group.options);
