/**
 * Mock analytics & reports dataset for Fresh Sips POS Reports & Analytics.
 * Structured cleanly for future Node.js / Express.js / MongoDB integration.
 */

export const REPORT_DATE_RANGES = [
  { id: '7d', label: '7 Days', periodText: 'Dec 15, 2026 – Dec 21, 2026' },
  { id: '30d', label: '30 Days', periodText: 'Nov 22, 2026 – Dec 21, 2026' },
  { id: '3m', label: '3 Months', periodText: 'Sep 22, 2026 – Dec 21, 2026' },
  { id: 'custom', label: 'Custom', periodText: 'Custom Range' },
]

export const REPORT_KPIS_BY_RANGE = {
  '7d': {
    sales: { value: 62480, change: '+18%' },
    orders: { value: 318, change: '+15%' },
    customers: { value: 1248, change: '+12%' },
    profit: { value: 22350, change: '+20%' },
    curve: [
      { label: 'Mon', value: 11200 },
      { label: 'Tue', value: 17900 },
      { label: 'Wed', value: 14100 },
      { label: 'Thu', value: 23400 },
      { label: 'Fri', value: 26800 },
      { label: 'Sat', value: 34250 },
      { label: 'Sun', value: 25600 },
    ],
    highlight: 'Sat',
    yDomain: [0, 40000],
    yTicks: [0, 10000, 20000, 30000, 40000],
  },
  '30d': {
    sales: { value: 248600, change: '+22%' },
    orders: { value: 1290, change: '+19%' },
    customers: { value: 1842, change: '+15%' },
    profit: { value: 89400, change: '+24%' },
    curve: [
      { label: 'Wk 1', value: 48200 },
      { label: 'Wk 2', value: 62400 },
      { label: 'Wk 3', value: 57900 },
      { label: 'Wk 4', value: 80100 },
    ],
    highlight: 'Wk 4',
    yDomain: [0, 100000],
    yTicks: [0, 25000, 50000, 75000, 100000],
  },
  '3m': {
    sales: { value: 712400, change: '+27%' },
    orders: { value: 3840, change: '+21%' },
    customers: { value: 2610, change: '+18%' },
    profit: { value: 264200, change: '+29%' },
    curve: [
      { label: 'Oct', value: 198000 },
      { label: 'Nov', value: 242000 },
      { label: 'Dec', value: 272400 },
    ],
    highlight: 'Dec',
    yDomain: [0, 320000],
    yTicks: [0, 80000, 160000, 240000, 320000],
  },
  custom: {
    sales: { value: 84200, change: '+16%' },
    orders: { value: 412, change: '+14%' },
    customers: { value: 1390, change: '+13%' },
    profit: { value: 30900, change: '+18%' },
    curve: [
      { label: 'Mon', value: 14500 },
      { label: 'Tue', value: 21400 },
      { label: 'Wed', value: 19200 },
      { label: 'Thu', value: 26800 },
      { label: 'Fri', value: 31200 },
      { label: 'Sat', value: 36800 },
      { label: 'Sun', value: 28900 },
    ],
    highlight: 'Sat',
    yDomain: [0, 45000],
    yTicks: [0, 15000, 30000, 45000],
  },
}

export const REPORT_CATEGORIES = [
  { name: 'Soda', value: 32, color: '#177f2f' },
  { name: 'Juice', value: 28, color: '#98d26f' },
  { name: 'Ice Cream', value: 24, color: '#f5b242' },
  { name: 'Milkshake', value: 16, color: '#b55ed6' },
  { name: 'Desserts', value: 10, color: '#cbd5d0' },
]

export const REPORT_TOP_ITEMS = [
  {
    id: 'r-blue-soda',
    name: 'Blue Soda',
    sold: 1240,
    percentage: 28,
    image: '/images/blue-soda.jpg',
  },
  {
    id: 'r-strawberry-ic',
    name: 'Strawberry Ice Cream',
    sold: 860,
    percentage: 24,
    image: '/images/ice-cream.jpg',
  },
  {
    id: 'r-mango-juice',
    name: 'Mango Juice',
    sold: 720,
    percentage: 20,
    image: '/images/mango-juice.jpg',
  },
  {
    id: 'r-choc-shake',
    name: 'Chocolate Milkshake',
    sold: 650,
    percentage: 18,
    image: '/images/chocolate-shake.jpg',
  },
]

export const SALES_SUMMARY_SERIES = {
  Daily: [
    { label: 'Mon', base: 10000, top: 7000 },
    { label: 'Tue', base: 14500, top: 8200 },
    { label: 'Wed', base: 11200, top: 6900 },
    { label: 'Thu', base: 16500, top: 9000 },
    { label: 'Fri', base: 18800, top: 9200 },
    { label: 'Sat', base: 23500, top: 10500 },
    { label: 'Sun', base: 17500, top: 9500 },
  ],
  Weekly: [
    { label: 'Wk 1', base: 18000, top: 10000 },
    { label: 'Wk 2', base: 22000, top: 12000 },
    { label: 'Wk 3', base: 20000, top: 11000 },
    { label: 'Wk 4', base: 26000, top: 13000 },
  ],
  Monthly: [
    { label: 'Sep', base: 16000, top: 9000 },
    { label: 'Oct', base: 20000, top: 11000 },
    { label: 'Nov', base: 23000, top: 12000 },
    { label: 'Dec', base: 27000, top: 12500 },
  ],
}

export const RECENT_REPORTS = [
  {
    id: 'rep-1',
    title: 'Daily Sales Report',
    date: 'Dec 21, 2026 • 10:24 AM',
    type: 'sales',
    filename: 'daily-sales-report.csv',
  },
  {
    id: 'rep-2',
    title: 'Inventory Report',
    date: 'Dec 21, 2026 • 09:40 AM',
    type: 'inventory',
    filename: 'inventory-report.csv',
  },
  {
    id: 'rep-3',
    title: 'Customer Report',
    date: 'Dec 21, 2026 • 08:15 AM',
    type: 'customers',
    filename: 'customer-report.csv',
  },
  {
    id: 'rep-4',
    title: 'Profit Report',
    date: 'Dec 20, 2026 • 06:30 PM',
    type: 'profit',
    filename: 'profit-report.csv',
  },
]
