/* ============================================================
   Mock Data — Material Dark Seller Dashboard & Analytics
   ============================================================ */

// ── Dashboard KPI Cards ──
export const dashboardKpis = [
  {
    id: 'revenue',
    title: 'Gross Revenue',
    value: '$94,281.00',
    change: '+14.2%',
    changeLabel: 'vs LW',
    icon: 'ti-chart-dots-2',
    variant: 'default',
  },
  {
    id: 'orders',
    title: 'Active Orders',
    value: '42',
    variant: 'avatars',
    avatars: [
      { src: 'https://i.pravatar.cc/40?u=a', alt: 'Customer A' },
      { src: 'https://i.pravatar.cc/40?u=b', alt: 'Customer B' },
      { src: 'https://i.pravatar.cc/40?u=c', alt: 'Customer C' },
    ],
    avatarOverflow: 39,
  },
  {
    id: 'lowStock',
    title: 'Low Stock',
    value: '12',
    subtitle: 'Critical items requiring restock',
    variant: 'danger',
  },
  {
    id: 'liveProducts',
    title: 'Live Products',
    value: '2,482',
    progress: 85,
    icon: 'ti-package',
    variant: 'progress',
  },
];

// ── Dashboard Sales Chart Data ──
export const salesChartData = [
  { label: '01 MAY', value: 3200 },
  { label: '03 MAY', value: 4100 },
  { label: '05 MAY', value: 3800 },
  { label: '07 MAY', value: 5600 },
  { label: '09 MAY', value: 4900 },
  { label: '11 MAY', value: 6200 },
  { label: '14 MAY', value: 5100 },
  { label: '16 MAY', value: 4800 },
  { label: '18 MAY', value: 7200 },
  { label: '21 MAY', value: 6800 },
  { label: '23 MAY', value: 5500 },
  { label: '25 MAY', value: 7800 },
  { label: '28 MAY', value: 8200 },
  { label: '31 MAY', value: 9100 },
];

export const salesChartLabels = ['01 MAY', '07 MAY', '14 MAY', '21 MAY', '28 MAY', '31 MAY'];

export const salesTimeFilters = ['1D', '7D', '30D', '1Y'];

// ── Dashboard Recent Activity ──
export const recentOrders = [
  {
    id: '#KOM-91204',
    customerName: 'Sarah Vance',
    customerAvatar: 'https://i.pravatar.cc/40?u=sarah',
    customerTier: 'Premium Member',
    status: 'shipped',
    value: '$1,842.00',
  },
  {
    id: '#KOM-91198',
    customerName: "Liam O'Conner",
    customerAvatar: 'https://i.pravatar.cc/40?u=liam',
    customerTier: 'New Buyer',
    status: 'processing',
    value: '$450.20',
  },
  {
    id: '#KOM-91192',
    customerName: 'Emily Watson',
    customerAvatar: 'https://i.pravatar.cc/40?u=emily',
    customerTier: 'Regular',
    status: 'shipped',
    value: '$120.00',
  },
];

// ── Dashboard Quick Actions ──
export const quickActions = [
  { label: 'Add Product', icon: 'ti-plus', to: '/seller/products', isPrimary: true },
  { label: 'Orders', icon: 'ti-shopping-cart', to: '/seller/orders' },
  { label: 'Inventory', icon: 'ti-package', to: '/seller/inventory' },
  { label: 'Support', icon: 'ti-mail', to: '/seller/messages' },
];

// ── Dashboard Seller Tier ──
export const sellerTier = {
  tier: 'Emerald',
  description: "You're in the top 3% of sellers this month. Unlock",
  highlight: 'Premium Promotions',
  remaining: 'in 12 more sales.',
  progress: 88,
};

// ── Analytics — Revenue Over Time ──
export const analyticsRevenueData = [
  { label: 'OCT 01', value: 3200 },
  { label: 'OCT 03', value: 4800 },
  { label: 'OCT 05', value: 5100 },
  { label: 'OCT 07', value: 4200 },
  { label: 'OCT 09', value: 6800 },
  { label: 'OCT 10', value: 7200 },
  { label: 'OCT 12', value: 8100 },
  { label: 'OCT 14', value: 12490 },
  { label: 'OCT 16', value: 9800 },
  { label: 'OCT 18', value: 10200 },
  { label: 'OCT 20', value: 11500 },
  { label: 'OCT 22', value: 10800 },
  { label: 'OCT 25', value: 13200 },
  { label: 'OCT 27', value: 14100 },
  { label: 'OCT 30', value: 18240 },
];

export const analyticsRevenueSummary = {
  total: '$142,592.00',
  change: '+12.5%',
  peakDaily: '$18,240',
  projected: '$165,000',
};

export const analyticsRevenueLabels = ['OCT 01', 'OCT 05', 'OCT 10', 'OCT 15', 'OCT 20', 'OCT 25', 'OCT 30'];

export const analyticsDateFilters = ['7D', '30D', '1Y'];

// ── Analytics — Orders Trend ──
export const ordersTrendData = [
  { label: '00:00', value: 120 },
  { label: '02:00', value: 80 },
  { label: '04:00', value: 140 },
  { label: '06:00', value: 200 },
  { label: '08:00', value: 310 },
  { label: '10:00', value: 280 },
  { label: '12:00', value: 350 },
  { label: '14:00', value: 320 },
  { label: '16:00', value: 290 },
  { label: '18:00', value: 380 },
  { label: '20:00', value: 340 },
  { label: '23:59', value: 310 },
];

export const ordersTrendLabels = ['00:00', '06:00', '12:00', '18:00', '23:59'];

export const ordersTrendSummary = {
  total: '2,840',
  change: '+4.2%',
};

// ── Analytics — Conversion Rate ──
export const conversionRate = {
  rate: '4.82%',
  progressPercent: 65,
  target: '7.5%',
  desktop: '5.1%',
  mobile: '3.4%',
};

// ── Analytics — Inventory Health ──
export const inventoryHealth = [
  {
    name: 'Sony WH-1000XM5 Black',
    image: 'https://images.unsplash.com/photo-1761005653783-a48d969a3043?auto=format&w=100&q=80&fit=crop',
    stock: 2,
    level: 'critical',
    barPercent: 15,
  },
  {
    name: 'Logitech G Pro X Superlight',
    image: 'https://images.unsplash.com/photo-1768561327952-119a4c9c76f7?auto=format&w=100&q=80&fit=crop',
    stock: 5,
    level: 'warning',
    barPercent: 35,
  },
  {
    name: 'Quantum Core X1 Processor',
    image: 'https://images.unsplash.com/photo-1562907550-096d3bf9b25c?auto=format&w=100&q=80&fit=crop',
    stock: 8,
    level: 'warning',
    barPercent: 45,
  },
];

// ── Analytics — Revenue by Category ──
export const revenueByCategory = [
  { name: 'Computer & Electronics', value: '$62,450.00', percent: 82, color: 'cyan' },
  { name: 'Gaming Gear', value: '$42,120.00', percent: 55, color: 'pink' },
  { name: 'High-End Audio', value: '$28,900.00', percent: 38, color: 'cyan' },
  { name: 'Digital Licenses', value: '$12,400.00', percent: 15, color: 'pink' },
];

// ── Analytics — Best Selling Products ──
export const bestSellingProducts = [
  {
    name: 'Apple iPhone 15 Pro Max',
    sku: 'SKU: PHN-IP15-PM-512',
    image: 'https://images.unsplash.com/photo-1773414422103-7aa2623de1fa?auto=format&w=150&q=80&fit=crop',
    category: 'Mobile',
    unitsSold: '420',
    revenue: '$587,580.00',
    growth: 24,
    growthDirection: 'up',
  },
  {
    name: 'Meta Quest 3 VR Headset',
    sku: 'SKU: VR-MQ3-128',
    image: 'https://images.unsplash.com/photo-1603735468910-51890e88eae4?auto=format&w=150&q=80&fit=crop',
    category: 'Gaming',
    unitsSold: '1,250',
    revenue: '$623,750.00',
    growth: 0,
    growthDirection: 'flat',
  },
  {
    name: 'Logitech G Pro X Superlight 2',
    sku: 'SKU: MSE-LOG-GPX2-W',
    image: 'https://images.unsplash.com/photo-1768561327952-119a4c9c76f7?auto=format&w=150&q=80&fit=crop',
    category: 'Accessories',
    unitsSold: '3,100',
    revenue: '$492,900.00',
    growth: -8,
    growthDirection: 'down',
  },
];
