/**
 * Mock data for Fresh Sips POS & Management System Dashboard.
 * Structured cleanly so each branch/range slice can be swapped with
 * Node.js / Express.js / MongoDB API responses later without changing UI code.
 */

export const BRANCHES = [
  { id: 'main', name: 'Main Branch', location: 'Gulberg III, Lahore' },
  { id: 'dha', name: 'DHA Phase 5', location: 'Commercial Sector C, Lahore' },
  { id: 'model-town', name: 'Model Town', location: 'Link Road, Lahore' },
  { id: 'johar', name: 'Johar Town', location: 'Block H2, Lahore' },
]

export const DATE_FILTERS = [
  { id: 'today', label: 'Today', hasDropdown: true },
  { id: '7d', label: '7 Days', hasDropdown: false },
  { id: '30d', label: '30 Days', hasDropdown: false },
  { id: 'custom', label: 'Custom', hasDropdown: true },
]

export const INITIAL_NOTIFICATIONS = [
  {
    id: 'n1',
    title: 'New large order #ORD-072',
    description: '2x Ice Cream & toppings — PKR 480',
    time: '4 min ago',
    unread: true,
    type: 'order',
  },
  {
    id: 'n2',
    title: 'Low stock alert: Mint Syrup',
    description: 'Main Branch has 3 bottles remaining',
    time: '28 min ago',
    unread: true,
    type: 'inventory',
  },
  {
    id: 'n3',
    title: 'Daily sales milestone reached',
    description: 'Revenue crossed PKR 45,000 today',
    time: '1 hr ago',
    unread: true,
    type: 'sales',
  },
  {
    id: 'n4',
    title: 'Shift report synced',
    description: 'Morning shift cash drawer balanced',
    time: '3 hrs ago',
    unread: false,
    type: 'system',
  },
]

const BASE_TOP_ITEMS = [
  {
    id: 'blue-soda',
    rank: 1,
    name: 'Blue Soda',
    category: 'Soda',
    sold: 2450,
    percentage: 32,
    price: 250,
    image: '/images/blue-soda.jpg',
  },
  {
    id: 'vanilla-ice-cream',
    rank: 2,
    name: 'Vanilla Ice Cream',
    category: 'Ice Cream',
    sold: 1980,
    percentage: 26,
    price: 240,
    image: '/images/ice-cream.jpg',
  },
  {
    id: 'fresh-juice',
    rank: 3,
    name: 'Fresh Juice',
    category: 'Juice',
    sold: 1720,
    percentage: 22,
    price: 300,
    image: '/images/fresh-juice.jpg',
  },
  {
    id: 'chocolate-shake',
    rank: 4,
    name: 'Chocolate Shake',
    category: 'Milkshake',
    sold: 1450,
    percentage: 20,
    price: 260,
    image: '/images/chocolate-shake.jpg',
  },
]

const BASE_ORDERS = [
  {
    id: '#ORD-072',
    items: '2x Ice Cream',
    amount: 480,
    status: 'Completed',
    customer: 'Ayesha Khan',
    time: '02:38 PM',
    payment: 'Cash',
    branch: 'Main Branch',
  },
  {
    id: '#ORD-071',
    items: '1x Blue Soda',
    amount: 250,
    status: 'Completed',
    customer: 'Bilal Ahmed',
    time: '02:21 PM',
    payment: 'EasyPaisa',
    branch: 'Main Branch',
  },
  {
    id: '#ORD-070',
    items: '1x Fresh Juice',
    amount: 300,
    status: 'Pending',
    customer: 'Hira Tariq',
    time: '02:09 PM',
    payment: 'Cash',
    branch: 'Main Branch',
  },
  {
    id: '#ORD-069',
    items: '2x Milkshake',
    amount: 520,
    status: 'Completed',
    customer: 'Usman Raza',
    time: '01:54 PM',
    payment: 'Card',
    branch: 'Main Branch',
  },
  {
    id: '#ORD-068',
    items: '3x Blue Soda, 1x Ice Cream',
    amount: 990,
    status: 'Completed',
    customer: 'Sana Malik',
    time: '01:36 PM',
    payment: 'JazzCash',
    branch: 'Main Branch',
  },
  {
    id: '#ORD-067',
    items: '2x Fresh Juice',
    amount: 600,
    status: 'Completed',
    customer: 'Hamza Sheikh',
    time: '01:15 PM',
    payment: 'Cash',
    branch: 'Main Branch',
  },
  {
    id: '#ORD-066',
    items: '1x Chocolate Shake',
    amount: 260,
    status: 'Pending',
    customer: 'Zara Nadeem',
    time: '12:58 PM',
    payment: 'Cash',
    branch: 'Main Branch',
  },
]

const BRANCH_MULTIPLIERS = {
  main: 1,
  dha: 1.24,
  'model-town': 0.86,
  johar: 0.72,
}

const RANGE_PRESETS = {
  today: {
    label: 'Today',
    scale: 1,
    salesCurve: [
      { label: 'Mon', value: 11200 },
      { label: 'Tue', value: 18400 },
      { label: 'Wed', value: 14600 },
      { label: 'Thu', value: 23200 },
      { label: 'Fri', value: 25800 },
      { label: 'Sat', value: 32450 },
      { label: 'Sun', value: 25400 },
    ],
    defaultHighlight: 'Sat',
    yDomain: [0, 40000],
    yTicks: [0, 10000, 20000, 30000, 40000],
  },
  '7d': {
    label: '7 Days',
    scale: 5.8,
    salesCurve: [
      { label: 'Mon', value: 34200 },
      { label: 'Tue', value: 41800 },
      { label: 'Wed', value: 38900 },
      { label: 'Thu', value: 46500 },
      { label: 'Fri', value: 52300 },
      { label: 'Sat', value: 64800 },
      { label: 'Sun', value: 58100 },
    ],
    defaultHighlight: 'Sat',
    yDomain: [0, 80000],
    yTicks: [0, 20000, 40000, 60000, 80000],
  },
  '30d': {
    label: '30 Days',
    scale: 24.5,
    salesCurve: [
      { label: 'Wk 1', value: 215000 },
      { label: 'Wk 2', value: 268000 },
      { label: 'Wk 3', value: 249000 },
      { label: 'Wk 4', value: 318000 },
      { label: 'Wk 5', value: 294000 },
    ],
    defaultHighlight: 'Wk 4',
    yDomain: [0, 400000],
    yTicks: [0, 100000, 200000, 300000, 400000],
  },
  custom: {
    label: 'Custom',
    scale: 3.4,
    salesCurve: [
      { label: 'Mon', value: 22000 },
      { label: 'Tue', value: 27400 },
      { label: 'Wed', value: 31200 },
      { label: 'Thu', value: 28900 },
      { label: 'Fri', value: 36400 },
      { label: 'Sat', value: 39200 },
      { label: 'Sun', value: 33800 },
    ],
    defaultHighlight: 'Sat',
    yDomain: [0, 45000],
    yTicks: [0, 15000, 30000, 45000],
  },
}

const BRANCH_ORDERS_PREFIX = {
  main: 72,
  dha: 148,
  'model-town': 54,
  johar: 39,
}

export function getDashboardData(branchId = 'main', rangeId = 'today') {
  const bMult = BRANCH_MULTIPLIERS[branchId] ?? 1
  const preset = RANGE_PRESETS[rangeId] ?? RANGE_PRESETS.today
  const branchObj = BRANCHES.find((b) => b.id === branchId) ?? BRANCHES[0]

  const isDefaultState = branchId === 'main' && rangeId === 'today'

  const totalSalesVal = isDefaultState ? 48750 : Math.round(48750 * bMult * preset.scale)
  const totalOrdersVal = isDefaultState ? 72 : Math.round(72 * bMult * preset.scale)
  const totalCustomersVal = isDefaultState ? 1820 : Math.round(1820 * bMult * Math.sqrt(preset.scale))
  const totalProfitVal = isDefaultState ? 32450 : Math.round(32450 * bMult * preset.scale)
  const newCustomersVal = isDefaultState ? 24 : Math.max(8, Math.round(24 * bMult * (preset.scale > 5 ? 3.2 : 1)))

  const salesOverview = preset.salesCurve.map((pt) => ({
    ...pt,
    value: isDefaultState ? pt.value : Math.round(pt.value * bMult),
  }))

  const orderStartNum = BRANCH_ORDERS_PREFIX[branchId] ?? 72
  const recentOrders = BASE_ORDERS.map((order, idx) => ({
    ...order,
    id: isDefaultState ? order.id : `#ORD-${String(orderStartNum - idx).padStart(3, '0')}`,
    branch: branchObj.name,
  }))

  const topSellingItems = BASE_TOP_ITEMS.map((item) => ({
    ...item,
    sold: isDefaultState ? item.sold : Math.round(item.sold * bMult * (rangeId === 'today' ? 1 : preset.scale * 0.4)),
  }))

  return {
    branch: branchObj,
    rangeLabel: preset.label,
    kpis: {
      totalSales: {
        label: 'Total Sales',
        value: totalSalesVal,
        change: branchId === 'dha' ? '+21%' : branchId === 'johar' ? '+9%' : '+15%',
        sparkline: [18, 22, 20, 29, 27, 36, 42, 48],
      },
      totalOrders: {
        label: 'Total Orders',
        value: totalOrdersVal,
        change: branchId === 'dha' ? '+17%' : branchId === 'johar' ? '+8%' : '+12%',
        sparkline: [14, 18, 16, 24, 30, 28, 39, 44],
      },
      totalCustomers: {
        label: 'Total Customers',
        value: totalCustomersVal,
        change: branchId === 'dha' ? '+24%' : branchId === 'johar' ? '+11%' : '+18%',
        sparkline: [20, 22, 26, 25, 34, 37, 45, 50],
      },
      totalProfit: {
        label: 'Total Profit',
        value: totalProfitVal,
        change: branchId === 'dha' ? '+26%' : branchId === 'johar' ? '+12%' : '+20%',
        sparkline: [16, 24, 21, 31, 35, 38, 46, 52],
      },
    },
    salesOverview,
    defaultHighlight: preset.defaultHighlight,
    yDomain: isDefaultState ? preset.yDomain : [0, Math.ceil((preset.yDomain[1] * bMult) / 10000) * 10000],
    yTicks: isDefaultState
      ? preset.yTicks
      : (() => {
          const max = Math.ceil((preset.yDomain[1] * bMult) / 10000) * 10000
          const step = Math.round(max / 4)
          return [0, step, step * 2, step * 3, max]
        })(),
    topSellingItems,
    quickStats: {
      todaySales: totalSalesVal,
      todayOrders: totalOrdersVal,
      newCustomers: newCustomersVal,
      salesGrowth: branchId === 'dha' ? '+21%' : branchId === 'johar' ? '+9%' : '+15%',
    },
    categorySales: [
      { name: 'Soda', value: 35, amount: Math.round(totalSalesVal * 0.35), color: '#188a34' },
      { name: 'Ice Cream', value: 30, amount: Math.round(totalSalesVal * 0.3), color: '#f5b82e' },
      { name: 'Juice', value: 20, amount: Math.round(totalSalesVal * 0.2), color: '#6ea32f' },
      { name: 'Milkshake', value: 15, amount: Math.round(totalSalesVal * 0.15), color: '#a8d63e' },
    ],
    recentOrders,
  }
}
