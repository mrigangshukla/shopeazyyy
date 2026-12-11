import { useTitle } from '../lib/title.ts'

export function Privacy() {
  useTitle('Privacy')
  return (
    <article className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
      <p className="text-xs uppercase tracking-[0.3em] text-saffron-ink">Privacy</p>
      <h1 className="mt-2 font-display text-4xl font-light">How ShopEazyyy handles your data</h1>
      <p className="mt-4 text-neutral-600">ShopEazyyy is a portfolio demo, not a real shop. Nothing is ever shipped or charged. Please don't enter real personal details or reuse a real password.</p>

      <Section title="What we store">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Your account: username, email, a scrambled (hashed) password, and an optional name and mobile number.</li>
          <li>What you do in the store: addresses, orders, returns, reviews, wishlist, images you upload, and support tickets.</li>
          <li>Your chats and calls with Sylvie, and a short profile she keeps to help you (sizes, favourite colours, budget). You can view, correct or clear it from your account.</li>
        </ul>
      </Section>

      <Section title="What we don't do">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>We never send emails. Your email is only used to match you to your orders.</li>
          <li>No advertising or tracking cookies. The only cookie keeps you signed in.</li>
          <li>We don't sell or share your data with anyone, apart from the services below that make the site work.</li>
        </ul>
      </Section>

      <Section title="Services that see some of your data">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>AI providers.</strong> Sylvie's replies come from free tiers of Google Gemini, Groq and OpenRouter. Your messages (and images you send her) go to them, and free tiers may log or use them to improve their models. A photo you send for photo search goes only to Google Gemini, which describes it; we don't save the photo, only that short description in your chat.
          </li>
          <li>
            <strong>The store admin.</strong> To check how Sylvie is doing and answer tickets, the person running this demo can read chats, tickets and Sylvie&apos;s profile of you. Your email address is hidden from them. If you ask for a password reset, they see the username and email you gave, to check them against the account.
          </li>
          <li>
            <strong>Voice calls.</strong> Speech recognition is done by your browser. In Chrome and Edge, audio is sent to Google or Microsoft to turn it into text.
          </li>
          <li>
            <strong>Hosting.</strong> The site runs on Netlify, data is kept in a Neon Postgres database (Singapore), and images are stored by Cloudinary.
          </li>
        </ul>
      </Section>

      <Section title="Shared demo accounts">
        <p>The demo logins (Priya, Rahul, Ananya) are used by everyone. Anything done in them is visible to other visitors and wiped every night at 3 am IST.</p>
      </Section>

      <Section title="Deleting your data">
        <p>
          Go to <strong>Account → Delete account</strong>. Your account, orders, reviews, uploads, chats and Sylvie's profile of you are deleted immediately and permanently.
        </p>
        <p className="mt-3">
          If you opened a shop, listings nobody has bought are deleted. Listings that other people have ordered are taken off sale but kept, without your name, so their orders still make sense.
        </p>
      </Section>

      <Section title="Photos you upload">
        <p>
          Review photos, shop logos, listing photos and profile pictures are public as soon as you upload them. Anyone signed in can report a photo; after three reports it is hidden until we look at it. Only upload photos you took or have the right to use, and avoid photos that show people's faces or personal details.
        </p>
      </Section>
    </article>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10 text-neutral-700">
      <h2 className="mb-3 text-lg font-medium text-ink">{title}</h2>
      {children}
    </section>
  )
}
