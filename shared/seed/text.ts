// Text templates for fake reviews and past conversations.

export const REVIEW_TITLES: Record<number, string[]> = {
  5: ['Absolutely love it', 'Worth every rupee', 'Exceeded expectations', 'Best purchase this year', 'Superb quality'],
  4: ['Really good', 'Happy with it', 'Good value', 'Nice, with a small catch', 'Solid buy'],
  3: ['It is okay', 'Average', 'Decent for the price', 'Mixed feelings', 'Does the job'],
  2: ['Not great', 'Expected better', 'Disappointed', 'Quality could be better'],
  1: ['Waste of money', 'Very poor', 'Would not recommend', 'Returned it'],
}

export const REVIEW_BODIES: Record<number, string[]> = {
  5: [
    'The {thing} feels premium and looks exactly like the photos.',
    'Using the {thing} daily for a month now and it still feels new.',
    'Delivery was quick and the {thing} is excellent quality.',
    'Bought the {thing} as a gift and they loved it.',
  ],
  4: [
    'Good {thing} overall, packaging could be better.',
    'The {thing} is nice, the colour is slightly different from the photo.',
    'Happy with the {thing}, took a day longer to arrive than shown.',
    'Good quality {thing} for this price range.',
  ],
  3: [
    'The {thing} is fine, nothing special.',
    'Average {thing}, works but I expected a bit more.',
    'Okay for the price, but the {thing} feels a little cheap.',
  ],
  2: [
    'The {thing} started showing wear within two weeks.',
    'Not happy with the {thing}, the finish is rough.',
    'The {thing} does not match the description.',
  ],
  1: [
    'The {thing} stopped working after a few days.',
    'Terrible quality {thing}, I asked for a return.',
    'The {thing} arrived damaged and support took a while.',
  ],
}

export const HINGLISH_BODIES: Record<number, string[]> = {
  5: ['Ekdum mast {thing} hai, paisa vasool!', 'Quality bahut acchi hai, {thing} roz use kar raha hoon.'],
  4: ['Accha {thing} hai, bas delivery thodi late thi.', 'Price ke hisaab se {thing} badhiya hai.'],
  3: ['Theek-thaak {thing} hai, kuch khaas nahi.', '{thing} chal jayega, but expectations zyada thi.'],
  2: ['{thing} ki quality utni acchi nahi hai.', 'Photo mein {thing} zyada accha lag raha tha.'],
  1: ['Bekaar {thing}, paise waste ho gaye.', '{thing} do din mein kharab ho gaya.'],
}

export const FIT_NOTES = {
  runs_small: ['Runs a bit small, go one size up.', 'Size thoda chhota hai, ek size bada lena.', 'Snug fit, order a size larger.'],
  true_to_size: ['True to size.', 'Fits perfectly as per the size chart.', 'Size bilkul sahi hai.'],
  runs_large: ['Runs slightly large, consider one size down.', 'A little loose, size down if you like a fitted look.'],
} as const

export type ConversationTopic =
  | 'order_status'
  | 'return_request'
  | 'recommendation'
  | 'delivery_delay'
  | 'size_question'
  | 'refund_status'
  | 'failed_payment'

export interface ConvContext {
  name: string
  orderId: string
  product: string
  category: string
  size?: string
  budget: number
  courier: string
  amount: number
}

type Turn = [role: 'customer' | 'sylvie', text: string]

/** Past conversations used as seed history. `hinglish` switches the customer's lines (Sylvie mirrors them). */
export function conversationScript(topic: ConversationTopic, c: ConvContext, hinglish: boolean): { summary: string; turns: Turn[] } {
  const H = hinglish
  switch (topic) {
    case 'order_status':
      return {
        summary: `Asked where order ${c.orderId} was; Sylvie shared ${c.courier} tracking.`,
        turns: [
          ['customer', H ? `Hi, mera order ${c.orderId} kahan pahuncha?` : `Hi, where is my order ${c.orderId}?`],
          ['sylvie', H ? `Hi ${c.name}! Aapka order ${c.courier} ke saath hai aur kal tak pahunch jayega.` : `Hi ${c.name}! Your order is with ${c.courier} and should reach you by tomorrow.`],
          ['customer', H ? 'Theek hai, thanks!' : 'Great, thanks!'],
        ],
      }
    case 'return_request':
      return {
        summary: `Returned ${c.product} from ${c.orderId} (size issue); refund of ₹${c.amount} to original payment method.`,
        turns: [
          ['customer', H ? `${c.product} ka size fit nahi hua, return karna hai.` : `The ${c.product} doesn't fit, I'd like to return it.`],
          ['sylvie', H ? `Koi baat nahi! Order ${c.orderId} se ${c.product} return kar doon? Refund ₹${c.amount} original payment method mein aayega.` : `No problem! Shall I start a return for the ${c.product} from order ${c.orderId}? You'll get ₹${c.amount} back to your original payment method.`],
          ['customer', H ? 'Haan, kar do.' : 'Yes please.'],
          ['sylvie', H ? 'Ho gaya! Pickup 2 din mein hoga.' : 'Done! A pickup is scheduled within 2 days.'],
        ],
      }
    case 'recommendation':
      return {
        summary: `Asked for ${c.category} suggestions under ₹${c.budget}; Sylvie suggested ${c.product}.`,
        turns: [
          ['customer', H ? `₹${c.budget} ke andar koi accha ${c.category} item batao.` : `Can you suggest something good in ${c.category} under ₹${c.budget}?`],
          ['sylvie', H ? `${c.product} try karo — reviews bahut acche hain aur price bhi budget mein hai.` : `Try the ${c.product}: great reviews and well within your budget.`],
          ['customer', H ? 'Nice, cart mein daal deta hoon.' : 'Nice, adding it to my cart.'],
        ],
      }
    case 'delivery_delay':
      return {
        summary: `Frustrated about a late delivery for ${c.orderId}; Sylvie apologised and confirmed the new date.`,
        turns: [
          ['customer', H ? `Yaar ${c.orderId} abhi tak nahi aaya, 3 din late hai!` : `My order ${c.orderId} is 3 days late. This is really annoying.`],
          ['sylvie', H ? `Sorry ${c.name}, delay ke liye maafi. ${c.courier} ne confirm kiya hai ki kal deliver hoga.` : `I'm really sorry, ${c.name}. ${c.courier} has confirmed delivery for tomorrow.`],
          ['customer', H ? 'Theek hai, dekhte hain.' : 'Okay, let us see.'],
        ],
      }
    case 'size_question':
      return {
        summary: `Asked about sizing for ${c.product}; Sylvie suggested size ${c.size ?? 'M'} based on reviews.`,
        turns: [
          ['customer', H ? `${c.product} mein kaunsa size lun?` : `Which size should I pick for the ${c.product}?`],
          ['sylvie', H ? `Reviews ke hisaab se ye thoda chhota hai, toh ${c.size ?? 'M'} lena better rahega.` : `Reviews say it runs slightly small, so ${c.size ?? 'M'} would be the safer choice.`],
        ],
      }
    case 'refund_status':
      return {
        summary: `Checked refund for ${c.orderId}; ₹${c.amount} already processed.`,
        turns: [
          ['customer', H ? `Mera refund ${c.orderId} ka kab aayega?` : `When will I get the refund for ${c.orderId}?`],
          ['sylvie', H ? `₹${c.amount} ka refund process ho chuka hai, 3–5 din mein account mein dikhega.` : `Your refund of ₹${c.amount} has been processed and should show up in 3–5 working days.`],
        ],
      }
    case 'failed_payment':
      return {
        summary: `Payment failed but money was deducted; Sylvie confirmed an automatic refund of ₹${c.amount}.`,
        turns: [
          ['customer', H ? 'Payment fail ho gaya par paise kat gaye!' : 'My payment failed but the money was deducted!'],
          ['sylvie', H ? `Ghabraiye mat — ₹${c.amount} automatically refund ho gaya hai, 2–3 din mein wapas aa jayega.` : `Don't worry, the ₹${c.amount} has been refunded automatically and will be back in 2–3 days.`],
          ['customer', H ? 'Phew, thanks.' : 'Phew, thank you.'],
        ],
      }
  }
}
