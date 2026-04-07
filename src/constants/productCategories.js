export const PRODUCT_CATEGORY_GROUPS = [
  {
    label: "Men's Apparel",
    options: [
      "Men's Apparel > Tops",
      "Men's Apparel > Shirts",
      "Men's Apparel > T-Shirts",
      "Men's Apparel > Polos",
      "Men's Apparel > Shorts",
      "Men's Apparel > Pants",
      "Men's Apparel > Jeans",
      "Men's Apparel > Underwear",
      "Men's Apparel > Activewear",
      "Men's Apparel > Footwear",
      "Men's Apparel > Jackets",
      "Men's Apparel > Accessories",
    ],
  },
  {
    label: "Women's Apparel",
    options: [
      "Women's Apparel > Tops",
      "Women's Apparel > Dresses",
      "Women's Apparel > Skirts",
      "Women's Apparel > Pants",
      "Women's Apparel > Jeans",
      "Women's Apparel > Underwear",
      "Women's Apparel > Activewear",
      "Women's Apparel > Footwear",
      "Women's Apparel > Handbags",
      "Women's Apparel > Jewelry",
    ],
  },
  {
    label: 'Kids & Baby',
    options: [
      'Kids & Baby > Boys Clothing',
      'Kids & Baby > Girls Clothing',
      'Kids & Baby > Baby Essentials',
      'Kids & Baby > Toys',
      'Kids & Baby > School Supplies',
    ],
  },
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
