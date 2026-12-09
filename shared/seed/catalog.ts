// Definitions the fake-data generator builds the catalogue from.
// All brands are invented; none refer to real companies.

export type VariantScheme =
  | { kind: 'color+size'; sizes: string[] }
  | { kind: 'color' }
  | { kind: 'color+option'; label: string; options: { value: string; delta: number }[] }
  | { kind: 'option'; label: string; options: { value: string; delta: number }[] }

export interface ProductType {
  type: string
  /** search words for the photo script */
  photo: string
  price: [number, number]
  scheme: VariantScheme
  tags?: string[]
}

export interface CategorySpec {
  id: string
  name: string
  returnable: boolean
  brands: string[]
  adjectives: string[]
  colors: string[]
  types: ProductType[]
}

const APPAREL_SIZES = ['S', 'M', 'L', 'XL', 'XXL']
const SHOE_SIZES = ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10']
const GLOVE_SIZES = ['S', 'M', 'L']

const apparel = (sizes = APPAREL_SIZES): VariantScheme => ({ kind: 'color+size', sizes })

export const CATEGORIES: CategorySpec[] = [
  {
    id: 'mens',
    name: "Men's",
    returnable: true,
    brands: ['Urban Thread', 'Kaarigar', 'Northline', 'Monsoon Co.', 'Desi Denim', 'Bandra Basics'],
    adjectives: ['Classic', 'Slim-Fit', 'Relaxed', 'Everyday', 'Premium', 'Breathable', 'Heritage'],
    colors: ['Black', 'Navy', 'White', 'Olive', 'Grey', 'Maroon', 'Sky Blue', 'Beige'],
    types: [
      { type: 'Cotton T-Shirt', photo: 'men t-shirt', price: [399, 899], scheme: apparel(), tags: ['casual'] },
      { type: 'Polo T-Shirt', photo: 'polo shirt man', price: [599, 1299], scheme: apparel(), tags: ['casual'] },
      { type: 'Oxford Shirt', photo: 'men shirt', price: [899, 1999], scheme: apparel(), tags: ['office'] },
      { type: 'Linen Shirt', photo: 'linen shirt man', price: [1199, 2499], scheme: apparel(), tags: ['summer'] },
      { type: 'Hoodie', photo: 'hoodie man', price: [999, 2199], scheme: apparel(), tags: ['winter', 'casual'] },
      { type: 'Denim Jeans', photo: 'men jeans', price: [1199, 2799], scheme: apparel(['30', '32', '34', '36']) },
      { type: 'Chinos', photo: 'chinos trousers', price: [999, 1999], scheme: apparel(['30', '32', '34', '36']), tags: ['office'] },
      { type: 'Kurta', photo: 'kurta men', price: [799, 2499], scheme: apparel(), tags: ['ethnic', 'festive'] },
      { type: 'Bomber Jacket', photo: 'jacket man', price: [1999, 4499], scheme: apparel(), tags: ['winter'] },
      { type: 'Track Pants', photo: 'track pants', price: [599, 1299], scheme: apparel(), tags: ['sports'] },
    ],
  },
  {
    id: 'womens',
    name: "Women's",
    returnable: true,
    brands: ['Saanjh', 'Lotus Loom', 'Mira & Co.', 'Chandni', 'Fern Street', 'Indigo Petal'],
    adjectives: ['Floral', 'Flowy', 'Elegant', 'Everyday', 'Handblock', 'Pastel', 'Festive'],
    colors: ['Black', 'Mustard', 'Pink', 'Teal', 'White', 'Maroon', 'Lavender', 'Peach'],
    types: [
      { type: 'Cotton Kurti', photo: 'kurti woman', price: [599, 1599], scheme: apparel(), tags: ['ethnic'] },
      { type: 'Anarkali Kurta Set', photo: 'anarkali dress', price: [1499, 3999], scheme: apparel(), tags: ['ethnic', 'festive'] },
      { type: 'Silk Saree', photo: 'saree', price: [1999, 6999], scheme: { kind: 'color' }, tags: ['ethnic', 'festive'] },
      { type: 'Maxi Dress', photo: 'maxi dress', price: [999, 2499], scheme: apparel(), tags: ['casual'] },
      { type: 'Crop Top', photo: 'women top', price: [399, 999], scheme: apparel(), tags: ['casual'] },
      { type: 'High-Rise Jeans', photo: 'women jeans', price: [1099, 2499], scheme: apparel(['26', '28', '30', '32']) },
      { type: 'Palazzo Pants', photo: 'palazzo pants', price: [599, 1299], scheme: apparel() },
      { type: 'Co-ord Set', photo: 'women outfit set', price: [1299, 2999], scheme: apparel() },
      { type: 'Cardigan', photo: 'cardigan woman', price: [999, 2199], scheme: apparel(), tags: ['winter'] },
      { type: 'Dupatta', photo: 'dupatta scarf', price: [399, 1199], scheme: { kind: 'color' }, tags: ['ethnic'] },
    ],
  },
  {
    id: 'footwear',
    name: 'Footwear',
    returnable: true,
    brands: ['Stride Lab', 'Mojari House', 'Paddle', 'Kolhapur Craft', 'Runwise', 'StepUp'],
    adjectives: ['Lightweight', 'Cushioned', 'Classic', 'Handcrafted', 'All-Day', 'Grip-Pro'],
    colors: ['Black', 'White', 'Tan', 'Grey', 'Navy', 'Brown', 'Red'],
    types: [
      { type: 'Running Shoes', photo: 'running shoes', price: [1499, 4499], scheme: apparel(SHOE_SIZES), tags: ['sports'] },
      { type: 'Canvas Sneakers', photo: 'sneakers', price: [999, 2499], scheme: apparel(SHOE_SIZES), tags: ['casual'] },
      { type: 'Leather Loafers', photo: 'loafers', price: [1799, 3999], scheme: apparel(SHOE_SIZES), tags: ['office'] },
      { type: 'Formal Oxfords', photo: 'formal shoes', price: [1999, 4999], scheme: apparel(SHOE_SIZES), tags: ['office'] },
      { type: 'Kolhapuri Chappals', photo: 'leather sandals', price: [599, 1499], scheme: apparel(SHOE_SIZES), tags: ['ethnic'] },
      { type: 'Embroidered Juttis', photo: 'jutti shoes', price: [799, 1999], scheme: apparel(SHOE_SIZES), tags: ['ethnic', 'festive'] },
      { type: 'Sports Sandals', photo: 'sandals', price: [699, 1799], scheme: apparel(SHOE_SIZES) },
      { type: 'Flip-Flops', photo: 'flip flops', price: [249, 699], scheme: apparel(SHOE_SIZES), tags: ['casual'] },
      { type: 'Block Heels', photo: 'heels shoes', price: [1199, 2999], scheme: apparel(['UK 4', 'UK 5', 'UK 6', 'UK 7']) },
      { type: 'Chelsea Boots', photo: 'boots', price: [2499, 5499], scheme: apparel(SHOE_SIZES), tags: ['winter'] },
    ],
  },
  {
    id: 'electronics',
    name: 'Electronics',
    returnable: true,
    brands: ['Voltix', 'Boomr', 'Pixelon', 'Zentek', 'Aurafy', 'Tarang Audio'],
    adjectives: ['Pro', 'Lite', 'Max', 'Neo', 'Air', 'Ultra'],
    colors: ['Black', 'White', 'Blue', 'Grey', 'Green'],
    types: [
      { type: 'Wireless Earbuds', photo: 'wireless earbuds', price: [999, 3999], scheme: { kind: 'color' }, tags: ['audio'] },
      { type: 'Neckband Earphones', photo: 'earphones', price: [699, 1999], scheme: { kind: 'color' }, tags: ['audio'] },
      { type: 'Over-Ear Headphones', photo: 'headphones', price: [1999, 7999], scheme: { kind: 'color' }, tags: ['audio'] },
      { type: 'Bluetooth Speaker', photo: 'bluetooth speaker', price: [1299, 4999], scheme: { kind: 'color' }, tags: ['audio'] },
      { type: 'Smartwatch', photo: 'smartwatch', price: [1999, 6999], scheme: { kind: 'color' }, tags: ['fitness'] },
      {
        type: 'Power Bank',
        photo: 'power bank',
        price: [899, 1999],
        scheme: { kind: 'color+option', label: 'Capacity', options: [{ value: '10000 mAh', delta: 0 }, { value: '20000 mAh', delta: 600 }] },
      },
      {
        type: 'USB Pen Drive',
        photo: 'usb flash drive',
        price: [399, 799],
        scheme: { kind: 'color+option', label: 'Storage', options: [{ value: '64 GB', delta: 0 }, { value: '128 GB', delta: 350 }] },
      },
      { type: 'Mechanical Keyboard', photo: 'mechanical keyboard', price: [2499, 5999], scheme: { kind: 'color' } },
      { type: 'Wireless Mouse', photo: 'computer mouse', price: [499, 1499], scheme: { kind: 'color' } },
      { type: 'Smart LED Bulb', photo: 'smart bulb', price: [449, 999], scheme: { kind: 'color' }, tags: ['home'] },
    ],
  },
  {
    id: 'home',
    name: 'Home & Kitchen',
    returnable: true,
    brands: ['Ghar Goods', 'Tulsi Home', 'Copper Leaf', 'Nook', 'Rasoi Plus', 'Clayworks'],
    adjectives: ['Essential', 'Handmade', 'Premium', 'Compact', 'Classic', 'Rustic'],
    colors: ['White', 'Black', 'Teal', 'Terracotta', 'Grey', 'Mustard', 'Sage'],
    types: [
      {
        type: 'Electric Kettle',
        photo: 'electric kettle',
        price: [799, 1999],
        scheme: { kind: 'color+option', label: 'Capacity', options: [{ value: '1.5 L', delta: 0 }, { value: '1.8 L', delta: 250 }] },
      },
      {
        type: 'Pressure Cooker',
        photo: 'pressure cooker',
        price: [1299, 2999],
        scheme: { kind: 'option', label: 'Capacity', options: [{ value: '3 L', delta: 0 }, { value: '5 L', delta: 500 }] },
      },
      { type: 'Non-Stick Cookware Set', photo: 'cookware pots', price: [1999, 4999], scheme: { kind: 'color' } },
      { type: 'Cotton Bedsheet', photo: 'bedsheet bed', price: [699, 1999], scheme: { kind: 'color' } },
      { type: 'Cushion Covers (Set of 5)', photo: 'cushions', price: [499, 1199], scheme: { kind: 'color' } },
      { type: 'Table Lamp', photo: 'table lamp', price: [999, 2999], scheme: { kind: 'color' }, tags: ['decor'] },
      { type: 'Wall Clock', photo: 'wall clock', price: [599, 1799], scheme: { kind: 'color' }, tags: ['decor'] },
      { type: 'Ceramic Dinner Set', photo: 'dinner plates', price: [1499, 3999], scheme: { kind: 'color' } },
      { type: 'Steel Water Bottle', photo: 'water bottle', price: [349, 899], scheme: { kind: 'color' } },
      { type: 'Bath Towel Set', photo: 'towels', price: [599, 1499], scheme: { kind: 'color' } },
    ],
  },
  {
    id: 'beauty',
    name: 'Beauty',
    returnable: false,
    brands: ['Kesar Glow', 'Neem & Co.', 'Dewdrop', 'Haldi Lab', 'Mitti', 'Aranya'],
    adjectives: ['Hydrating', 'Brightening', 'Gentle', 'Ayurvedic', 'Daily', 'Matte'],
    colors: [],
    types: [
      { type: 'Face Wash', photo: 'face wash', price: [199, 499], scheme: { kind: 'option', label: 'Size', options: [{ value: '100 ml', delta: 0 }, { value: '150 ml', delta: 100 }] }, tags: ['skincare'] },
      { type: 'Sunscreen SPF 50', photo: 'sunscreen', price: [299, 699], scheme: { kind: 'option', label: 'Size', options: [{ value: '50 ml', delta: 0 }, { value: '100 ml', delta: 200 }] }, tags: ['skincare'] },
      { type: 'Vitamin C Serum', photo: 'serum bottle', price: [399, 999], scheme: { kind: 'option', label: 'Size', options: [{ value: '30 ml', delta: 0 }, { value: '50 ml', delta: 250 }] }, tags: ['skincare'] },
      { type: 'Moisturiser', photo: 'face cream', price: [249, 799], scheme: { kind: 'option', label: 'Size', options: [{ value: '50 ml', delta: 0 }, { value: '100 ml', delta: 180 }] }, tags: ['skincare'] },
      {
        type: 'Matte Lipstick',
        photo: 'lipstick',
        price: [299, 799],
        scheme: { kind: 'option', label: 'Shade', options: ['Rose Nude', 'Brick Red', 'Berry', 'Coral', 'Mauve'].map((v) => ({ value: v, delta: 0 })) },
        tags: ['makeup'],
      },
      { type: 'Kajal', photo: 'eyeliner makeup', price: [149, 399], scheme: { kind: 'option', label: 'Shade', options: [{ value: 'Jet Black', delta: 0 }, { value: 'Brown', delta: 0 }] }, tags: ['makeup'] },
      { type: 'Herbal Shampoo', photo: 'shampoo bottle', price: [249, 599], scheme: { kind: 'option', label: 'Size', options: [{ value: '200 ml', delta: 0 }, { value: '400 ml', delta: 200 }] }, tags: ['haircare'] },
      { type: 'Hair Oil', photo: 'hair oil', price: [199, 499], scheme: { kind: 'option', label: 'Size', options: [{ value: '100 ml', delta: 0 }, { value: '200 ml', delta: 150 }] }, tags: ['haircare'] },
      { type: 'Eau de Parfum', photo: 'perfume bottle', price: [799, 2499], scheme: { kind: 'option', label: 'Size', options: [{ value: '50 ml', delta: 0 }, { value: '100 ml', delta: 700 }] }, tags: ['fragrance'] },
      { type: 'Clay Face Mask', photo: 'face mask cosmetic', price: [249, 599], scheme: { kind: 'option', label: 'Size', options: [{ value: '100 g', delta: 0 }] }, tags: ['skincare'] },
    ],
  },
  {
    id: 'sports',
    name: 'Sports',
    returnable: true,
    brands: ['Khel Pro', 'Sprintr', 'Fitora', 'PeakForm', 'Shakti Sports', 'Ace Arena'],
    adjectives: ['Pro', 'Training', 'Endurance', 'Club', 'Elite', 'Beginner'],
    colors: ['Black', 'Blue', 'Red', 'Green', 'Purple', 'Orange'],
    types: [
      { type: 'Yoga Mat', photo: 'yoga mat', price: [599, 1999], scheme: { kind: 'color' }, tags: ['fitness'] },
      { type: 'Dumbbell Pair', photo: 'dumbbells', price: [799, 2499], scheme: { kind: 'color' }, tags: ['fitness'] },
      { type: 'Resistance Bands', photo: 'resistance bands', price: [399, 999], scheme: { kind: 'color' }, tags: ['fitness'] },
      { type: 'Skipping Rope', photo: 'jump rope', price: [199, 599], scheme: { kind: 'color' }, tags: ['fitness'] },
      { type: 'English Willow Cricket Bat', photo: 'cricket bat', price: [1999, 6999], scheme: { kind: 'color' }, tags: ['cricket'] },
      { type: 'Football', photo: 'football ball', price: [499, 1499], scheme: { kind: 'color' } },
      { type: 'Badminton Racquet', photo: 'badminton racket', price: [699, 2999], scheme: { kind: 'color' } },
      { type: 'Gym Gloves', photo: 'gym gloves', price: [299, 799], scheme: apparel(GLOVE_SIZES), tags: ['fitness'] },
      { type: 'Training Shoes', photo: 'training shoes', price: [1499, 3999], scheme: apparel(SHOE_SIZES), tags: ['fitness'] },
      { type: 'Cycling Helmet', photo: 'bicycle helmet', price: [999, 2499], scheme: { kind: 'color' } },
    ],
  },
  {
    id: 'books',
    name: 'Books',
    returnable: false,
    brands: ['Peacock Press', 'Banyan Books', 'Inkwell India', 'Chai & Chapters'],
    adjectives: [],
    colors: [],
    types: [
      { type: 'Novel', photo: 'book novel', price: [249, 599], scheme: bookFormats(), tags: ['fiction'] },
      { type: 'Thriller', photo: 'book reading', price: [249, 499], scheme: bookFormats(), tags: ['fiction'] },
      { type: 'Self-Help', photo: 'book desk', price: [299, 599], scheme: bookFormats(), tags: ['nonfiction'] },
      { type: 'Cookbook', photo: 'cookbook', price: [399, 899], scheme: bookFormats(), tags: ['nonfiction'] },
      { type: 'History', photo: 'old books', price: [349, 799], scheme: bookFormats(), tags: ['nonfiction'] },
      { type: 'Programming Guide', photo: 'programming book', price: [499, 999], scheme: bookFormats(), tags: ['tech'] },
      { type: "Children's Picture Book", photo: 'children book', price: [199, 449], scheme: bookFormats(), tags: ['kids'] },
      { type: 'Poetry Collection', photo: 'poetry book', price: [199, 399], scheme: bookFormats(), tags: ['fiction'] },
      { type: 'Travel Memoir', photo: 'travel book', price: [299, 599], scheme: bookFormats(), tags: ['nonfiction'] },
      { type: 'Business Book', photo: 'business book', price: [349, 699], scheme: bookFormats(), tags: ['nonfiction'] },
    ],
  },
]

function bookFormats(): VariantScheme {
  return { kind: 'option', label: 'Format', options: [{ value: 'Paperback', delta: 0 }, { value: 'Hardcover', delta: 200 }] }
}

// Invented book titles, grouped by type.
export const BOOK_TITLES: Record<string, string[]> = {
  Novel: ['The Monsoon Letters', 'A House in Kasauli', 'Salt and Saffron', 'The Last Ferry to Alibaug'],
  Thriller: ['Midnight at Marine Drive', 'The Ninth Platform', 'Code Red in Connaught Place'],
  'Self-Help': ['Small Steps, Big Life', 'The Calm Commute', 'Ten Minutes of Focus'],
  Cookbook: ['Tiffin Tales', 'Sunday Biryani', 'Twenty-Minute Dal'],
  History: ['Rivers of the Deccan', 'Spice Routes Retold', 'The Forgotten Forts'],
  'Programming Guide': ['TypeScript from Zero', 'Practical Postgres', 'Building for the Web'],
  "Children's Picture Book": ['Mini the Mango', 'The Brave Little Rickshaw', 'Dinosaurs in Delhi'],
  'Poetry Collection': ['Chai at Dawn', 'Songs of the Ghats', 'Paper Boats'],
  'Travel Memoir': ['Two Wheels to Ladakh', 'Slow Trains South', 'Notes from the Northeast'],
  'Business Book': ['The Kirana Playbook', 'Startup Masala', 'Leading Without Noise'],
}

// Invented marketplace shops that sell the generated catalogue. Each owns one or two categories.
export const SELLERS = [
  { name: 'Kaarigar Crafts', city: 'Jaipur', categories: ['mens'], about: 'Handloom shirts and kurtas from Rajasthani weavers.' },
  { name: 'Bandra Wardrobe', city: 'Mumbai', categories: ['mens', 'womens'], about: 'Everyday city wear, designed in Mumbai.' },
  { name: 'Lotus Loom House', city: 'Varanasi', categories: ['womens'], about: 'Sarees, kurtis and dupattas with a festive touch.' },
  { name: 'Stride & Sole', city: 'Agra', categories: ['footwear'], about: 'Leather footwear made in Agra since 1998.' },
  { name: 'Volt Bazaar', city: 'Bengaluru', categories: ['electronics'], about: 'Gadgets and audio gear, tested before shipping.' },
  { name: 'Ghar Sansar', city: 'Pune', categories: ['home'], about: 'Kitchen and home essentials for Indian homes.' },
  { name: 'Haldi Beauty Co.', city: 'Kochi', categories: ['beauty'], about: 'Skincare and haircare inspired by Ayurveda.' },
  { name: 'Khel Kendra', city: 'Jalandhar', categories: ['sports'], about: 'Cricket, fitness and sports gear from Jalandhar.' },
  { name: 'Chai & Chapters', city: 'Kolkata', categories: ['books'], about: 'An independent bookshop that ships across India.' },
]

export const COLOR_CODES: Record<string, string> = {
  Black: 'BLK', Navy: 'NVY', White: 'WHT', Olive: 'OLV', Grey: 'GRY', Maroon: 'MRN', 'Sky Blue': 'SKY',
  Beige: 'BGE', Mustard: 'MUS', Pink: 'PNK', Teal: 'TEL', Lavender: 'LAV', Peach: 'PCH', Tan: 'TAN',
  Brown: 'BRN', Red: 'RED', Blue: 'BLU', Green: 'GRN', Terracotta: 'TER', Sage: 'SGE', Purple: 'PUR', Orange: 'ORG',
}
