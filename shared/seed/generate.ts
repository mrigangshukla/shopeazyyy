// Deterministic fake-data generator. The same seed and `now` always produce the same data.
import { Faker, en_IN, en } from '@faker-js/faker'
import { BOOK_TITLES, CATEGORIES, COLOR_CODES, SELLERS, type CategorySpec, type ProductType } from './catalog.ts'
import { conversationScript, FIT_NOTES, HINGLISH_BODIES, REVIEW_BODIES, REVIEW_TITLES, type ConversationTopic } from './text.ts'
import { deliveryFee } from '../orders.ts'

export const PRODUCTS_PER_CATEGORY = 30
export const CUSTOMER_COUNT = 30
export const DEMO_PASSWORD = 'demo1234'
export const DEMO_USERS = [
  { username: 'priya', name: 'Priya Sharma', city: 'Mumbai', state: 'Maharashtra', pincode: '400050' },
  { username: 'rahul', name: 'Rahul Verma', city: 'Bengaluru', state: 'Karnataka', pincode: '560034' },
  { username: 'ananya', name: 'Ananya Iyer', city: 'Chennai', state: 'Tamil Nadu', pincode: '600020' },
]

export interface Category { id: string; name: string; returnable: boolean; sort_order: number }
export interface Product {
  id: string; slug: string; name: string; category_id: string; type: string; brand: string; description: string
  mrp: number; price: number; image: string; tags: string[]; option_label: string | null; sales_count: number
  created_at: Date; photo_query: string; seller_id: string; images: string[]
}
export interface Seller { id: string; user_id: null; slug: string; name: string; city: string; description: string; logo: null; rating: number; is_seed: true; created_at: Date }
export interface Variant { id: string; product_id: string; color: string | null; size: string | null; option: string | null; price_delta: number; stock: number; base_stock: number }
export interface User {
  id: string; username: string; email: string; password: string; name: string; phone: string
  email_verified_at: Date; wallet_balance: number; is_demo: boolean; is_seed: boolean; created_at: Date
}
export interface Address { id: string; user_id: string; full_name: string; phone: string; line1: string; line2: string | null; city: string; state: string; pincode: string; is_default: boolean }
export interface Order {
  id: string; user_id: string; email: string; address: Omit<Address, 'id' | 'user_id' | 'is_default'>
  payment_method: 'upi' | 'card' | 'cod'; payment_status: string; subtotal: number; delivery_fee: number; total: number
  courier: string; tracking_number: string; placed_at: Date; shipped_at: Date; out_for_delivery_at: Date; delivered_at: Date
  cancelled_at: Date | null; is_seed: boolean
}
export interface OrderItem { id: string; order_id: string; product_id: string; variant_id: string; name: string; variant_label: string; qty: number; unit_price: number; status: string; status_at: Date | null; return_reason: string | null }
export interface Refund { id: string; order_id: string; item_id: string | null; amount: number; method: 'original' | 'wallet'; status: 'pending' | 'processed'; reason: string; created_at: Date }
export interface Review { id: string; product_id: string; user_id: string | null; author_name: string; rating: number; title: string; body: string; fit: string | null; verified: boolean; created_at: Date }
export interface Persona { user_id: string; data: PersonaData }
export interface PersonaData {
  shopping: { sizes: Record<string, string>; favourite_colors: string[]; favourite_categories: string[]; favourite_brands: string[]; usual_budget: number; style_notes: string[]; gifting: boolean }
  communication: { language: 'english' | 'hinglish'; reply_length: 'short' | 'detailed'; preferred_channel: 'chat' | 'voice' }
  support: { past_issues: string[]; satisfaction: 'happy' | 'neutral' | 'unhappy'; frustration_flags: string[] }
}
export interface Conversation { id: string; user_id: string; channel: 'chat' | 'voice'; topic: string; summary: string; started_at: Date; ended_at: Date }
export interface Message { conversation_id: string; role: 'customer' | 'sylvie'; content: string; created_at: Date }

export interface SeedData {
  sellers: Seller[]; categories: Category[]; products: Product[]; variants: Variant[]; users: User[]; addresses: Address[]
  orders: Order[]; orderItems: OrderItem[]; refunds: Refund[]; reviews: Review[]; personas: Persona[]
  conversations: Conversation[]; messages: Message[]
}

const COURIERS = ['Delhivery', 'Blue Dart', 'Ekart', 'India Post', 'Xpressbees']
const DAY = 86_400_000
const MIN = 60_000

const slugify = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const roundPrice = (n: number) => Math.max(99, Math.round(n / 50) * 50 - 1) // ₹1,299-style prices

export function generate(now: Date = new Date(), seed = 42): SeedData {
  const f = new Faker({ locale: [en_IN, en], seed })
  const ago = (ms: number) => new Date(now.getTime() - ms)

  // ---------- sellers ----------
  const sellers: Seller[] = SELLERS.map((s, i) => ({
    id: `S${String(i + 1).padStart(3, "0")}`, user_id: null, slug: slugify(s.name), name: s.name, city: s.city,
    description: s.about, logo: null, rating: 0, is_seed: true, created_at: ago((400 + i * 37) * DAY),
  }))
  const sellersFor = (cat: string) => sellers.filter((_, i) => SELLERS[i].categories.includes(cat))

  // ---------- catalogue ----------
  const categories: Category[] = CATEGORIES.map((c, i) => ({ id: c.id, name: c.name, returnable: c.returnable, sort_order: i }))
  const products: Product[] = []
  const variants: Variant[] = []
  const quality = new Map<string, number>() // hidden 0..1 score that drives ratings and sales
  let pn = 1

  for (const cat of CATEGORIES) {
    const perType = PRODUCTS_PER_CATEGORY / cat.types.length
    for (const t of cat.types) {
      for (let k = 0; k < perType; k++) {
        const id = `P${String(pn++).padStart(4, '0')}`
        const brand = cat.brands[(k + cat.types.indexOf(t)) % cat.brands.length]
        const name = productName(cat, t, brand, k)
        const price = roundPrice(f.number.int({ min: t.price[0], max: t.price[1] }))
        const discount = f.helpers.weightedArrayElement([
          { weight: 2, value: 0 }, { weight: 3, value: 0.1 }, { weight: 3, value: 0.2 }, { weight: 2, value: 0.3 }, { weight: 1, value: 0.45 },
        ])
        const mrp = discount ? roundPrice(price / (1 - discount)) : price
        const q = f.number.float({ min: 0, max: 1 })
        quality.set(id, q)
        const optionLabel = 'label' in t.scheme ? t.scheme.label : null
        products.push({
          id, slug: `${slugify(name)}-${id.toLowerCase()}`, name, category_id: cat.id, type: t.type, brand,
          description: describe(f, cat, name), mrp: Math.max(mrp, price), price, image: productPhotoId(id), images: [],
          seller_id: sellersFor(cat.id)[(pn - 2) % sellersFor(cat.id).length].id, // alternate evenly within a category
          tags: [...(t.tags ?? []), cat.id], option_label: optionLabel, sales_count: 0,
          created_at: ago(f.number.int({ min: 1, max: 180 }) * DAY), photo_query: t.photo,
        })
        variants.push(...makeVariants(f, id, cat, t))
      }
    }
  }

  // ---------- customers ----------
  const users: User[] = []
  const addresses: Address[] = []
  for (let i = 0; i < CUSTOMER_COUNT; i++) {
    const demo = DEMO_USERS[i]
    const first = demo ? demo.name.split(' ')[0] : f.person.firstName()
    const last = demo ? demo.name.split(' ')[1] : f.person.lastName()
    const name = `${first} ${last}`
    const username = demo?.username ?? `${slugify(first)}.${slugify(last)}${f.number.int({ min: 1, max: 99 })}`
    const id = `U${String(i + 1).padStart(4, '0')}`
    const created = ago(f.number.int({ min: 120, max: 900 }) * DAY)
    users.push({
      id, username, email: `${username.replace(/\./g, '_')}@example.com`,
      password: demo ? DEMO_PASSWORD : f.string.alphanumeric(24), name, phone: `+91 ${f.string.numeric({ length: 1, allowLeadingZeros: false }).replace(/[0-5]/, '9')}${f.string.numeric(9)}`,
      email_verified_at: created, wallet_balance: 0, is_demo: Boolean(demo), is_seed: true, created_at: created,
    })
    addresses.push({
      id: `A${String(i + 1).padStart(4, '0')}`, user_id: id, full_name: name, phone: users[i].phone,
      line1: `${f.number.int({ min: 1, max: 450 })}, ${f.location.street()}`, line2: f.helpers.maybe(() => `Near ${f.location.street()}`, { probability: 0.5 }) ?? null,
      city: demo?.city ?? f.location.city(), state: demo?.state ?? f.location.state(), pincode: demo?.pincode ?? f.string.numeric({ length: 6, allowLeadingZeros: false }),
      is_default: true,
    })
  }

  // ---------- orders ----------
  const orders: Order[] = []
  const orderItems: OrderItem[] = []
  const refunds: Refund[] = []
  const variantsByProduct = groupBy(variants, (v) => v.product_id)
  const productById = new Map(products.map((p) => [p.id, p]))
  let on = 100001
  let itemN = 1
  let refundN = 1

  for (const u of users) {
    const addr = addresses.find((a) => a.user_id === u.id)!
    const { id: _id, user_id: _u, is_default: _d, ...addrSnapshot } = addr
    const favCats = f.helpers.arrayElements(categories.map((c) => c.id), 3)
    const count = f.number.int({ min: 2, max: 6 })
    for (let k = 0; k < count; k++) {
      const placed = ago(f.number.int({ min: 2, max: 150 }) * DAY + f.number.int({ min: 0, max: 600 }) * MIN)
      const method = f.helpers.weightedArrayElement([{ weight: 5, value: 'upi' as const }, { weight: 3, value: 'card' as const }, { weight: 2, value: 'cod' as const }])
      const orderId = `SEZ-${on++}`
      const lines = f.helpers.arrayElements(products.filter((p) => favCats.includes(p.category_id) || f.datatype.boolean(0.1)), { min: 1, max: 3 })
      let subtotal = 0
      const items: OrderItem[] = lines.map((p) => {
        const v = f.helpers.arrayElement(variantsByProduct.get(p.id)!)
        const qty = f.helpers.weightedArrayElement([{ weight: 8, value: 1 }, { weight: 2, value: 2 }])
        const unit = p.price + v.price_delta
        subtotal += unit * qty
        return { id: `I${String(itemN++).padStart(5, '0')}`, order_id: orderId, product_id: p.id, variant_id: v.id, name: p.name, variant_label: variantLabel(v), qty, unit_price: unit, status: 'active', status_at: null, return_reason: null }
      })
      const fee = deliveryFee(subtotal)
      const shipped = new Date(placed.getTime() + DAY)
      const out = new Date(placed.getTime() + 3 * DAY)
      const delivered = new Date(placed.getTime() + 4 * DAY)
      const order: Order = {
        id: orderId, user_id: u.id, email: u.email, address: addrSnapshot, payment_method: method,
        payment_status: method === 'cod' ? 'cod_paid' : 'paid', subtotal, delivery_fee: fee, total: subtotal + fee,
        courier: f.helpers.arrayElement(COURIERS), tracking_number: f.string.alphanumeric({ length: 12, casing: 'upper' }),
        placed_at: placed, shipped_at: shipped, out_for_delivery_at: out, delivered_at: delivered, cancelled_at: null, is_seed: true,
      }
      // a few cancellations and returns with matching refunds
      const roll = f.number.float()
      if (roll < 0.08) {
        order.cancelled_at = new Date(placed.getTime() + 3 * 3600_000)
        order.payment_status = method === 'cod' ? 'cod_pending' : 'refunded'
        for (const it of items) { it.status = 'cancelled'; it.status_at = order.cancelled_at }
        if (method !== 'cod') refunds.push({ id: `R${String(refundN++).padStart(4, '0')}`, order_id: orderId, item_id: null, amount: order.total, method: 'original', status: 'processed', reason: 'Order cancelled by customer', created_at: order.cancelled_at })
      } else if (roll < 0.16 && delivered < now) {
        const it = items.find((i) => categories.find((c) => c.id === productById.get(i.product_id)!.category_id)!.returnable)
        if (it) {
          it.status = 'returned'
          it.status_at = new Date(delivered.getTime() + 2 * DAY)
          it.return_reason = f.helpers.arrayElement(['Size did not fit', 'Colour different from photo', 'Received a damaged item', 'Changed my mind'])
          refunds.push({ id: `R${String(refundN++).padStart(4, '0')}`, order_id: orderId, item_id: it.id, amount: it.unit_price * it.qty, method: method === 'cod' ? 'wallet' : 'original', status: 'processed', reason: it.return_reason, created_at: it.status_at })
          if (method === 'cod') u.wallet_balance += it.unit_price * it.qty
        }
      }
      orders.push(order)
      orderItems.push(...items)
    }
  }

  // ---------- reviews ----------
  const reviews: Review[] = []
  let rn = 1
  const deliveredItems = orderItems.filter((i) => i.status !== 'cancelled')
  const reviewedBy = new Set<string>()
  // customers review some of what they bought...
  for (const it of deliveredItems) {
    const order = orders.find((o) => o.id === it.order_id)!
    const key = `${it.product_id}:${order.user_id}`
    if (order.delivered_at > now || reviewedBy.has(key) || !f.datatype.boolean(0.45)) continue
    reviewedBy.add(key)
    const u = users.find((x) => x.id === order.user_id)!
    reviews.push(makeReview(f, `RV${String(rn++).padStart(5, '0')}`, productById.get(it.product_id)!, quality.get(it.product_id)!, u.id, u.name, new Date(order.delivered_at.getTime() + f.number.int({ min: 1, max: 10 }) * DAY), now))
  }
  // ...and the rest come from shoppers who aren't in our customer table
  for (const p of products) {
    const q = quality.get(p.id)!
    const n = Math.round(f.number.float({ min: 0, max: 1 }) ** 1.6 * 32 * (0.5 + q))
    for (let k = 0; k < n; k++) {
      reviews.push(makeReview(f, `RV${String(rn++).padStart(5, '0')}`, p, q, null, `${f.person.firstName()} ${f.person.lastName().charAt(0)}.`, ago(f.number.int({ min: 1, max: 365 }) * DAY), now))
    }
  }

  // sales follow quality and review volume
  const reviewCount = new Map<string, number>()
  for (const r of reviews) reviewCount.set(r.product_id, (reviewCount.get(r.product_id) ?? 0) + 1)
  for (const p of products) p.sales_count = Math.round((reviewCount.get(p.id) ?? 0) * f.number.float({ min: 6, max: 14 }) + quality.get(p.id)! * 40)

  // ---------- personas + past conversations ----------
  const personas: Persona[] = []
  const conversations: Conversation[] = []
  const messages: Message[] = []
  let cn = 1
  for (const u of users) {
    const myOrders = orders.filter((o) => o.user_id === u.id)
    const myItems = orderItems.filter((i) => myOrders.some((o) => o.id === i.order_id))
    const myVariants = myItems.map((i) => variants.find((v) => v.id === i.variant_id)!)
    const myProducts = myItems.map((i) => productById.get(i.product_id)!)
    const hinglish = f.datatype.boolean(0.4)
    const sizes: Record<string, string> = {}
    myItems.forEach((it, idx) => {
      const v = myVariants[idx]
      if (v.size) sizes[productById.get(it.product_id)!.category_id === 'footwear' ? 'shoes' : 'clothing'] = v.size
    })
    const avgSpend = Math.round(myItems.reduce((s, i) => s + i.unit_price, 0) / Math.max(1, myItems.length) / 100) * 100

    const topics = f.helpers.arrayElements<ConversationTopic>(
      ['order_status', 'return_request', 'recommendation', 'delivery_delay', 'size_question', 'refund_status', 'failed_payment'],
      f.number.int({ min: 2, max: 4 }),
    )
    const pastIssues: string[] = []
    const frustration: string[] = []
    for (const topic of topics) {
      const o = f.helpers.arrayElement(myOrders)
      const it = myItems.find((i) => i.order_id === o.id) ?? myItems[0]
      const p = productById.get(it.product_id)!
      const channel = f.helpers.weightedArrayElement([{ weight: 7, value: 'chat' as const }, { weight: 3, value: 'voice' as const }])
      const script = conversationScript(topic, {
        name: u.name.split(' ')[0], orderId: o.id, product: p.name, category: categories.find((c) => c.id === p.category_id)!.name,
        size: myVariants[myItems.indexOf(it)]?.size ?? undefined, budget: Math.max(500, avgSpend + 500), courier: o.courier,
        amount: it.unit_price * it.qty,
      }, hinglish)
      const started = new Date(Math.min(now.getTime() - DAY, o.placed_at.getTime() + f.number.int({ min: 1, max: 6 }) * DAY))
      const id = `C${String(cn++).padStart(4, '0')}`
      conversations.push({ id, user_id: u.id, channel, topic, summary: script.summary, started_at: started, ended_at: new Date(started.getTime() + script.turns.length * 40_000) })
      script.turns.forEach(([role, content], idx) => messages.push({ conversation_id: id, role, content, created_at: new Date(started.getTime() + idx * 40_000) }))
      if (topic !== 'recommendation' && topic !== 'size_question') pastIssues.push(script.summary)
      if (topic === 'delivery_delay') frustration.push('Gets frustrated by late deliveries')
    }

    personas.push({
      user_id: u.id,
      data: {
        shopping: {
          sizes,
          favourite_colors: unique(myVariants.map((v) => v.color).filter((c): c is string => Boolean(c))).slice(0, 3),
          favourite_categories: topN(myProducts.map((p) => p.category_id), 2),
          favourite_brands: topN(myProducts.map((p) => p.brand), 2),
          usual_budget: avgSpend,
          style_notes: unique(myProducts.flatMap((p) => p.tags).filter((t) => !categories.some((c) => c.id === t))).slice(0, 3),
          gifting: f.datatype.boolean(0.3),
        },
        communication: {
          language: hinglish ? 'hinglish' : 'english',
          reply_length: f.helpers.arrayElement(['short', 'detailed']),
          preferred_channel: conversations.filter((c) => c.user_id === u.id && c.channel === 'voice').length > 1 ? 'voice' : 'chat',
        },
        support: { past_issues: pastIssues, satisfaction: frustration.length ? 'neutral' : 'happy', frustration_flags: frustration },
      },
    })
  }

  // seller rating = average rating of their products' reviews
  for (const s of sellers) {
    const mine = new Set(products.filter((p) => p.seller_id === s.id).map((p) => p.id))
    const rs = reviews.filter((r) => mine.has(r.product_id))
    s.rating = rs.length ? Math.round((rs.reduce((a, r) => a + r.rating, 0) / rs.length) * 10) / 10 : 0
  }

  return { sellers, categories, products, variants, users, addresses, orders, orderItems, refunds, reviews, personas, conversations, messages }
}

// ---------- helpers ----------

/** Seed products whose first photo didn't match and was replaced (see db/migrations/016_product_photos.sql). */
const REPLACED_PHOTOS = new Set(`
  P0001 P0003 P0007 P0008 P0016 P0017 P0018 P0019 P0022 P0023 P0024 P0025
  P0027 P0029 P0030 P0043 P0044 P0045 P0048 P0050 P0051 P0052 P0053 P0054
  P0057 P0064 P0065 P0066 P0068 P0069 P0073 P0074 P0079 P0080 P0081 P0083
  P0088 P0089 P0090 P0094 P0095 P0105 P0106 P0108 P0110 P0111 P0112 P0113
  P0114 P0115 P0116 P0117 P0120 P0133 P0134 P0135 P0137 P0138 P0140 P0142
  P0143 P0144 P0145 P0146 P0147 P0149 P0150 P0151 P0152 P0153 P0154 P0157
  P0159 P0160 P0161 P0162 P0166 P0172 P0173 P0174 P0177 P0178 P0179 P0187
  P0191 P0202 P0203 P0204 P0205 P0206 P0207 P0208 P0209 P0214 P0215 P0216
  P0218 P0220 P0222 P0234 P0237 P0238
`.trim().split(/\s+/))

/** Cloudinary public id of a seed product's photo (uploaded by scripts/fetch-photos.ts). */
export const productPhotoId = (productId: string) => `shopeazyyy/products/${productId}${REPLACED_PHOTOS.has(productId) ? '-v2' : ''}`

function productName(cat: CategorySpec, t: ProductType, brand: string, k: number): string {
  if (cat.id === 'books') {
    const titles = BOOK_TITLES[t.type]
    return `${titles[k % titles.length]} (${t.type})`
  }
  const adj = cat.adjectives[(k * 3 + cat.types.indexOf(t)) % cat.adjectives.length]
  return `${brand} ${adj} ${t.type}`
}

function describe(f: Faker, cat: CategorySpec, name: string): string {
  const lines: Record<string, string[]> = {
    mens: ['Soft, breathable fabric made for Indian summers.', 'Tailored fit that works from office to weekend.', 'Pre-washed for a lived-in feel.'],
    womens: ['Lightweight fabric with a graceful drape.', 'Easy to style for work, brunch or festivities.', 'Colours that stay bright wash after wash.'],
    footwear: ['Cushioned insole for all-day comfort.', 'Durable sole with a confident grip.', 'Easy to pair with jeans or ethnic wear.'],
    electronics: ['Long battery life and quick charging.', 'Pairs instantly over Bluetooth 5.3.', 'Comes with a 1-year warranty.'],
    home: ['Built to handle everyday use in a busy kitchen.', 'Thoughtful design that fits small homes.', 'Easy to clean and made to last.'],
    beauty: ['Dermatologically tested and suitable for Indian skin.', 'Free from parabens and sulphates.', 'Lightweight and non-greasy.'],
    sports: ['Built for daily training sessions.', 'Grippy, sweat-resistant finish.', 'Great for beginners and regulars alike.'],
    books: ['A page-turner readers finish in one sitting.', 'Thoughtful, warm and easy to read.', 'Perfect for a long train journey.'],
  }
  return `${name}. ${f.helpers.arrayElements(lines[cat.id], 2).join(' ')}`
}

function makeVariants(f: Faker, productId: string, cat: CategorySpec, t: ProductType): Variant[] {
  const out: Variant[] = []
  const stock = () => {
    const s = f.helpers.weightedArrayElement([{ weight: 1, value: 0 }, { weight: 1, value: 1 }, { weight: 3, value: f.number.int({ min: 2, max: 8 }) }, { weight: 6, value: f.number.int({ min: 9, max: 30 }) }])
    return s
  }
  const add = (color: string | null, size: string | null, option: string | null, delta = 0) => {
    const code = [color ? COLOR_CODES[color] : null, size?.replace(/\s+/g, ''), option?.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()].filter(Boolean).join('-')
    const s = stock()
    out.push({ id: `${productId}-${code || 'STD'}`, product_id: productId, color, size, option, price_delta: delta, stock: s, base_stock: s })
  }
  const s = t.scheme
  if (s.kind === 'color+size') {
    for (const color of f.helpers.arrayElements(cat.colors, { min: 2, max: 3 })) {
      for (const size of s.sizes) add(color, size, null)
    }
  } else if (s.kind === 'color') {
    for (const color of f.helpers.arrayElements(cat.colors, { min: 2, max: 4 })) add(color, null, null)
  } else if (s.kind === 'color+option') {
    for (const color of f.helpers.arrayElements(cat.colors, 2)) for (const o of s.options) add(color, null, o.value, o.delta)
  } else {
    for (const o of s.options) add(null, null, o.value, o.delta)
  }
  return out
}

export function variantLabel(v: Pick<Variant, 'color' | 'size' | 'option'>): string {
  return [v.color, v.size, v.option].filter(Boolean).join(' / ') || 'Standard'
}

function makeReview(f: Faker, id: string, p: Product, q: number, userId: string | null, author: string, createdAt: Date, now: Date): Review {
  // ratings centre on the product's hidden quality score
  const mean = 2.4 + q * 2.5
  const rating = Math.min(5, Math.max(1, Math.round(mean + f.number.float({ min: -1.4, max: 1.2 }))))
  const thing = p.type.toLowerCase()
  const hinglish = f.datatype.boolean(0.15)
  const body = f.helpers.arrayElement((hinglish ? HINGLISH_BODIES : REVIEW_BODIES)[rating]).replace('{thing}', thing)
  const wearable = ['mens', 'womens', 'footwear'].includes(p.category_id) || p.type === 'Gym Gloves' || p.type === 'Training Shoes'
  let fit: string | null = null
  let fitNote = ''
  if (wearable && f.datatype.boolean(0.6)) {
    // each product leans one way so size advice has a signal to find
    const lean = q < 0.33 ? 'runs_small' : q > 0.8 ? 'runs_large' : 'true_to_size'
    fit = f.datatype.boolean(0.75) ? lean : f.helpers.arrayElement(['runs_small', 'true_to_size', 'runs_large'])
    fitNote = ' ' + f.helpers.arrayElement(FIT_NOTES[fit as keyof typeof FIT_NOTES])
  }
  return {
    id, product_id: p.id, user_id: userId, author_name: author, rating, title: f.helpers.arrayElement(REVIEW_TITLES[rating]),
    body: body.charAt(0).toUpperCase() + body.slice(1) + fitNote, fit, verified: userId !== null || f.datatype.boolean(0.8),
    created_at: createdAt > now ? now : createdAt,
  }
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const it of items) m.set(key(it), [...(m.get(key(it)) ?? []), it])
  return m
}
const unique = <T,>(xs: T[]) => [...new Set(xs)]
function topN(xs: string[], n: number): string[] {
  const c = new Map<string, number>()
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1)
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([x]) => x)
}
