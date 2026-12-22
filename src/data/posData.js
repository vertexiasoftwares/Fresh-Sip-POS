/**
 * Mock product catalog and category definitions for Fresh Sips POS screen.
 * Designed to swap cleanly with GET /api/products from Node/Express/MongoDB.
 */

export const POS_CATEGORIES = [
  { id: 'soda', label: 'Soda', image: null },
  { id: 'juices', label: 'Juices', image: '/images/fresh-juice.jpg' },
  { id: 'ice-cream', label: 'Ice Cream', image: '/images/ice-cream.jpg' },
  { id: 'milkshakes', label: 'Milkshakes', image: '/images/chocolate-shake.jpg' },
  { id: 'desserts', label: 'Desserts', image: '/images/chocolate-shake.jpg' },
  { id: 'all', label: 'All', image: null },
]

export const POS_PRODUCTS = [
  // Row 1 — Sodas
  {
    id: 'blue-soda',
    name: 'Blue Soda',
    category: 'soda',
    price: 250,
    image: '/images/blue-soda.jpg',
  },
  {
    id: 'green-apple-soda',
    name: 'Green Apple Soda',
    category: 'soda',
    price: 250,
    image: '/images/green-apple-soda.jpg',
  },
  {
    id: 'strawberry-soda',
    name: 'Strawberry Soda',
    category: 'soda',
    price: 250,
    image: '/images/strawberry-soda.jpg',
  },
  {
    id: 'mango-soda',
    name: 'Mango Soda',
    category: 'soda',
    price: 250,
    image: '/images/mango-soda.jpg',
  },

  // Row 2 — Juices
  {
    id: 'fresh-orange-juice',
    name: 'Fresh Orange Juice',
    category: 'juices',
    price: 300,
    image: '/images/fresh-juice.jpg',
  },
  {
    id: 'mango-juice',
    name: 'Mango Juice',
    category: 'juices',
    price: 300,
    image: '/images/mango-juice.jpg',
  },
  {
    id: 'watermelon-juice',
    name: 'Watermelon Juice',
    category: 'juices',
    price: 300,
    image: '/images/watermelon-juice.jpg',
  },
  {
    id: 'mixed-fruit-juice',
    name: 'Mixed Fruit Juice',
    category: 'juices',
    price: 350,
    image: '/images/mixed-fruit-juice.jpg',
  },

  // Row 3 — Ice Cream
  {
    id: 'vanilla-ice-cream',
    name: 'Vanilla Ice Cream',
    category: 'ice-cream',
    price: 200,
    image: '/images/vanilla-ice-cream-bowl.jpg',
  },
  {
    id: 'chocolate-ice-cream',
    name: 'Chocolate Ice Cream',
    category: 'ice-cream',
    price: 200,
    image: '/images/chocolate-ice-cream-bowl.jpg',
  },
  {
    id: 'strawberry-ice-cream',
    name: 'Strawberry Ice Cream',
    category: 'ice-cream',
    price: 200,
    image: '/images/ice-cream.jpg',
  },
  {
    id: 'kulfi-ice-cream',
    name: 'Kulfi Ice Cream',
    category: 'ice-cream',
    price: 250,
    image: '/images/vanilla-ice-cream-bowl.jpg',
    imgFilter: 'sepia(0.32) saturate(1.25) brightness(0.98)',
  },

  // Row 4 — Milkshakes
  {
    id: 'chocolate-milkshake',
    name: 'Chocolate Milkshake',
    category: 'milkshakes',
    price: 350,
    image: '/images/chocolate-shake.jpg',
  },
  {
    id: 'vanilla-milkshake',
    name: 'Vanilla Milkshake',
    category: 'milkshakes',
    price: 350,
    image: '/images/chocolate-shake.jpg',
    imgFilter: 'brightness(1.18) saturate(0.45) contrast(0.95)',
  },
  {
    id: 'strawberry-milkshake',
    name: 'Strawberry Milkshake',
    category: 'milkshakes',
    price: 350,
    image: '/images/chocolate-shake.jpg',
    imgFilter: 'hue-rotate(-38deg) saturate(1.35) brightness(1.08)',
  },
  {
    id: 'oreo-milkshake',
    name: 'Oreo Milkshake',
    category: 'milkshakes',
    price: 400,
    image: '/images/chocolate-shake.jpg',
    imgFilter: 'grayscale(0.75) contrast(1.12) brightness(1.04)',
  },

  // Dessert (shown when Desserts tab selected)
  {
    id: 'chocolate-fudge-cake',
    name: 'Chocolate Fudge Cake',
    category: 'desserts',
    price: 380,
    image: '/images/chocolate-shake.jpg',
  },
]

export const INITIAL_CART_ITEMS = [
  { id: 'blue-soda', name: 'Blue Soda', price: 250, qty: 1, image: '/images/blue-soda.jpg' },
  {
    id: 'vanilla-ice-cream',
    name: 'Vanilla Ice Cream',
    price: 200,
    qty: 1,
    image: '/images/vanilla-ice-cream-bowl.jpg',
  },
  {
    id: 'chocolate-milkshake',
    name: 'Chocolate Milkshake',
    price: 350,
    qty: 1,
    image: '/images/chocolate-shake.jpg',
  },
]

export const PAYMENT_METHODS = [
  { id: 'cash', label: 'Cash' },
  { id: 'card', label: 'Card' },
  { id: 'jazzcash', label: 'JazzCash' },
  { id: 'easypaisa', label: 'EasyPaisa' },
]

export const TAX_RATE = 0.15
