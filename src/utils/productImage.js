export function resolveProductImage({ name = '', flavour = '', moduleKey = '', categoryName = '', imageUrl = '' } = {}) {
  if (imageUrl && String(imageUrl).trim()) return imageUrl

  const text = `${name} ${flavour} ${categoryName}`.toLowerCase()
  const mod = String(moduleKey || '').toUpperCase()

  // Ice cream flavour matching
  if (mod === 'ICE_CREAM' || text.includes('ice cream') || text.includes('scoop') || text.includes('cone') || text.includes('kulfi')) {
    if (text.includes('chocolate') || text.includes('choco') || text.includes('fudge') || text.includes('brownie')) {
      return '/images/chocolate-ice-cream-bowl.jpg'
    }
    if (text.includes('vanilla') || text.includes('pista') || text.includes('kulfa') || text.includes('cream')) {
      return '/images/vanilla-ice-cream-bowl.jpg'
    }
    return '/images/ice-cream.jpg'
  }

  // Milkshakes
  if (mod === 'MILKSHAKES' || text.includes('shake') || text.includes('milkshake') || text.includes('smoothie')) {
    if (text.includes('oreo') || text.includes('cookies')) return '/images/products/oreo-shake.svg'
    if (text.includes('strawberry') || text.includes('berry')) return '/images/products/strawberry-shake.svg'
    if (text.includes('mango')) return '/images/products/mango-shake.svg'
    if (text.includes('chocolate') || text.includes('choco') || text.includes('kitkat') || text.includes('nutella')) {
      return '/images/chocolate-shake.jpg'
    }
    return '/images/sidebar-shake.jpg'
  }

  // Juices
  if (mod === 'JUICES' || text.includes('juice')) {
    if (text.includes('mango')) return '/images/mango-juice.jpg'
    if (text.includes('watermelon') || text.includes('tarbooz')) return '/images/watermelon-juice.jpg'
    if (text.includes('pomegranate') || text.includes('anar')) return '/images/products/pomegranate-juice.svg'
    if (text.includes('mixed') || text.includes('mix')) return '/images/mixed-fruit-juice.jpg'
    return '/images/fresh-juice.jpg'
  }

  // Desserts
  if (mod === 'DESSERTS' || text.includes('falooda') || text.includes('brownie') || text.includes('cake') || text.includes('waffle') || text.includes('sundae')) {
    if (text.includes('falooda')) return '/images/products/dessert-falooda.svg'
    return '/images/products/dessert-brownie.svg'
  }

  // Other / Packaged
  if (mod === 'OTHER_PRODUCTS' || text.includes('bottle') || text.includes('water') || text.includes('can')) {
    return '/images/products/other-bottle.svg'
  }

  // Sodas & keyword fallbacks
  if (text.includes('mint') || text.includes('margarita') || text.includes('mojito')) return '/images/products/mint-soda.svg'
  if (text.includes('lemon') || text.includes('lime') || text.includes('7up') || text.includes('sprite')) return '/images/products/lemon-soda.svg'
  if (text.includes('cola') || text.includes('pepsi') || text.includes('coke')) return '/images/products/cola-soda.svg'
  if (text.includes('green apple') || text.includes('apple')) return '/images/green-apple-soda.jpg'
  if (text.includes('strawberry') || text.includes('lychee') || text.includes('berry')) return '/images/strawberry-soda.jpg'
  if (text.includes('mango') || text.includes('peach') || text.includes('orange')) return '/images/mango-soda.jpg'
  if (text.includes('blue')) return '/images/blue-soda.jpg'

  if (mod === 'SODA') return '/images/blue-soda.jpg'
  return '/pos-logo-new.png'
}
