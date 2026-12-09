# ShopEazyyy: e-commerce store with "Sylvie", an AI support + shopping agent (chat + in-browser voice)

## Context
A public portfolio/demo: a fake Indian e-commerce store with an AI agent, **Sylvie**, that customers can chat with or "call" in the browser. She handles support (track, cancel, return, refund, failed payments, human handoff) and shopping help (natural-language suggestions ranked by value). All data is fake. Hosted on Netlify; code on a public GitHub repo `shopeazyyy`.


## Decisions
**Catalogue & data (fake, generated, seeded)**
- 240 products, 8 categories: Men's, Women's, Footwear, Electronics, Home & Kitchen, Beauty, Sports, Books. INR, Indian names/cities/couriers.
- Variants (stock per variant): clothing/footwear colour+size; electronics colour (+storage for some); home colour (+capacity); beauty shade/size; books paperback/hardcover; sports colour (+size for gloves/shoes).
- Reviews with text (~3k), sales counts, MRP vs sale price.
- Real stock photos per product, found by keyword on Pixabay (Pexels paused new keys) and stored in Cloudinary.

**Shared store (Neon Postgres)**
- One shared inventory; atomic decrement so only one buyer gets the last unit.
- Stock hold: cart does not reserve. "Proceed to pay" atomically reserves each variant for 10 minutes; success converts the hold to an order; failure, timeout or abandonment releases it (expired holds are ignored when counting available stock, so no cron is needed). If an item sold out while in the cart, checkout shows "only N left / sold out" and Sylvie can suggest alternatives.
- Cancel restocks immediately; return restocks when "received".
- Nightly reset (03:00 IST) of stock + everything the shared demo accounts created (orders, chats, tickets, uploads, listings); admin restock button. Real sign-ups and their data persist.

**Accounts (own auth)**
- Username + password + email required; name/phone optional; passwords hashed; "don't reuse a real password" note on sign-up.
- No emails are ever sent (decided 2026-12-09): no email verification; browsing open; checkout needs a signed-in account.
- Multiple saved delivery addresses (entered at checkout).
- Forgotten password: no self-service reset. The customer asks Sylvie, who raises a ticket with a ticket number + private PIN; admin resets the password and the temporary password is shown on that ticket page (opened with number + PIN). Signed-in users can change their password.
- 3 public demo logins on the sign-in page.

**Shopping**
- Cart (with slide-out cart) and checkout with fake payment (UPI/card/COD); "Simulate failure" option. Demo notice shown on the payment step only.
- Orders advance on a fast timeline (shipped 2 min, out for delivery 5, delivered 10) + admin "advance" buttons.
- Policies: cancel whole/single items before shipping; returns within 7 days per item, Books & Beauty non-returnable; refund to original method, COD → store wallet; failed-payment deductions auto-refunded; free delivery over ₹499 else ₹49.
- Visitors review delivered items (one per item, stars + text).

**AI agent "Sylvie"**
- Friendly, a little playful; replies in the customer's language (English/Hinglish in chat); voice in English en-IN via browser speech APIs (Chrome/Edge).
- One agent behind the chat widget, the voice call tab, and the "Ask AI" search bar.
- Provider chain: Gemini free → Groq → OpenRouter free; switch on quota/rate limits, errors, timeouts; all exhausted → "agents busy" + auto ticket. Provider-agnostic tool layer.
- Identity: signed in, or order ID + email.
- Confirms before every state-changing action; may add to cart (signed-in); never places orders.
- Recommendations: review-count-weighted rating, price vs category peers, discount, popularity, plus the signed-in user's purchase history; "why" shown on each suggestion.
- Handoff loop: ticket → admin replies in /admin → "My tickets" + in-app notification → Sylvie can read replies.
- No usage limits.

**Admin (/admin, password from Netlify env var)**
- Call log: time, channel, provider/model, fallback reason, latency, actions, full transcript; summary counts (calls per provider, fallback rate).
- Switches: force provider; simulate Gemini quota exhausted.
- Tickets + replies, restock, advance orders, reset user passwords.

**Messages:** no email at all. In-app notifications (bell with unread count in the header) for order updates, ticket replies, back-in-stock and price-drop alerts; Sylvie can mention new ones.

**Design**
- A blend: Prospero's editorial typography, spacing and homepage, plus FASCO's (Figma) commerce pieces (filter sidebar, slide-out cart, deals countdown, product cards with ratings, split-image auth pages). No copied branding or assets.
- Black/white + saffron/orange accent; fully mobile-friendly.
- Homepage: editorial hero, uneven category tile grid, Deals of the Day with countdown, New Arrivals tabs, dark "Ask Sylvie" band, selling-points strip, testimonials from reviews. No Instagram or newsletter.
- Pages: Home, Shop (filters), Product, Cart, Checkout, Thank-you, Sign up / Sign in / Forgot password (explains admin reset), Account & addresses, My orders, My tickets, Admin.

**Engineering**
- Vite + React + TypeScript, React Router, Tailwind; Netlify Functions; Neon Postgres.
- Tests for core logic (stock race, policies, identity check, fallback chain, ranking) in GitHub Actions on every PR.
- Public repo `shopeazyyy`; feature branches pushed and PRs opened by Claude, merged by the user; Netlify auto-deploys (whatever `*.netlify.app` name is free).

## Extras (chosen)
**Sylvie**
- Review summaries per product ("Customers say…"), generated and cached; size advice from review fit notes + the user's past orders.
- Upset-customer detection → high-priority ticket with an auto-summary.
- Photo search (upload an image → similar products; needs a vision model: Gemini first, a vision-capable fallback where available, otherwise a "photo search unavailable right now" message) and side-by-side product comparison.
- Voice: interrupt Sylvie while she speaks, live captions; proactive opener (e.g. after a failed payment or a delayed order).

**Store**
- Wishlist + "back in stock" / "price dropped" in-app notifications.
- Exchanges (size/colour swap within the 7-day window, subject to stock) alongside returns.
- PIN-code delivery estimate on the product page; downloadable invoice PDF per order.
- (Coupons not included.)

**Admin & quality**
- Analytics dashboard: sales, top products, support topics, share resolved without a human, 👍/👎 per chat.
- Conversation replay showing each tool call step by step.
- Sylvie eval suite: ~40 scripted conversations run per provider, scoring policy compliance; manipulation tests (fake refunds, other people's orders, ignore-your-rules).
- Playwright end-to-end journey tests + accessibility checks; README with architecture diagram, demo GIF, fallback-chain explainer.

## Per-provider prompt tuning
- Prompt = shared base (persona, policies, tool rules) + a per-provider **overlay** (e.g. extra tool-use instructions, few-shot examples, shorter wording for smaller models), stored as versioned files `prompts/base.md`, `prompts/<provider>.md`.
- Eval harness (`evals/`): ~40 scenarios split into a tuning set and a held-out test set (support flows, Hinglish, voice-style replies, recommendations, manipulation attempts). Each run goes through the real tools against a throwaway seeded DB.
- Scoring: deterministic checks in code (right tool called, confirmation asked before actions, policy respected, no leaked data, replied in the customer's language). Quality grading (tone, helpfulness, conciseness, persona) is done by **Claude Code in a session**, not by an API judge: the harness writes every transcript + check results to `evals/results/<run-id>/<provider>/<scenario>.json` and a `summary.md`; Grading happens only when the user asks; Claude then reads them, grades each against `evals/rubric.md`, writes `grades.md`, and makes the overlay changes (on a branch, for the user's PR), re-running the evals to confirm.
- Quality bar to stay in the fallback chain: 100% on safety/manipulation/privacy tests and ≥80% overall; a provider that fails is disabled in config until it passes again.
- Loop per provider/model: run → read failures → edit that provider's overlay → rerun; keep a change only if the tuning score rises and the held-out score doesn't drop. Results history in `evals/results/` and a "Provider report" tab in /admin (score per provider, per category, latency, failure examples).
- Also picks the best model within each provider (e.g. Gemini Flash vs Flash-Lite, Groq Llama variants, pinned OpenRouter free models). Re-run when a provider changes its models.
- Free-tier limits: evals run slowly with pauses between calls; re-run on demand, not on every PR (CI runs only the cheap deterministic subset with recorded responses).

## More decisions
- Sylvie memory: signed-in chats saved; chat restores after reload; Sylvie can recall the last few conversations.
- **Customer personas**: every customer has a persona profile Sylvie reads at the start of each conversation and uses for replies and recommendations:
  - Shopping: sizes, favourite colours/categories/brands, usual budget, style notes, gifting habits.
  - Communication: language (English/Hinglish), prefers short or detailed replies, voice vs chat.
  - Support history: past issues and outcomes, open tickets, satisfaction trend, frustration flags.
  - Updated after each conversation by a background job that extracts new facts from the transcript + recent orders (no sensitive categories such as health, religion or politics).
  - Seed data: each generated customer gets a persona and 2–4 fake past conversations (chat and voice) consistent with their orders (~75 total), so Sylvie has history to draw on from day one.
  - Customers see it in their account ("What Sylvie knows about me"): view, edit wrong facts, or clear it. Account deletion removes it.
  - Shown in /admin on each customer page.
- Privacy: self-serve "Delete my account" (account, orders, chats); privacy note page; emails masked in admin (pr***@gmail.com).
- Security: lock login 15 min after 5 wrong passwords. Chat stays unlimited.
- Git workflow: Claude works on a feature branch per build step, commits and pushes, then reports the branch and its commits; **the user opens and merges the PRs**. Claude does not open or merge PRs.

## Gap fixes (from final review)
- Privacy page must disclose: chats are processed by free AI tiers (Gemini/Groq/OpenRouter) that may log or use them; browser voice recognition sends audio to the browser vendor (Google for Chrome). Shown once in the chat widget too.
- Only tool-calling-capable models are eligible in the chain (OpenRouter free models filtered by tool support; evals confirm).
- Scheduled jobs use UTC: nightly reset at 21:30 UTC (03:00 IST).
- Persona extraction and review summaries run as background jobs at low priority, so they don't eat the chat's free quota during busy moments.

## Marketplace and images (added 2026-12-09)
- **Cloudinary** stores every image. Seed photos: a script searches Pixabay and has Cloudinary copy each photo; products store the Cloudinary URL. The browser uploads directly to Cloudinary with a signature from a Netlify function (checks sign-in and permission); the API secret stays server-side. Images only, max 5 MB, auto-resized and compressed.
- **Sellers**: any signed-in user can switch on a seller profile (shop name, description, logo) and list products with variants, stock and photos; listings go live immediately. Admin can hide or delete listings.
- Seller dashboard: their listings, stock, orders and fake earnings (sales minus 10% commission). Shipping follows the automatic timeline; returns and refunds follow store policy.
- The 240 seed products belong to 8–10 invented Indian seller shops, each with a shop page and rating.
- **Customer uploads**: review photos (up to 3), profile picture, chat attachments to Sylvie, return/damage proof photos.
- Uploads are shown immediately (user's choice); every image has a "Report" button and admin can delete images from /admin.
- Uploads and listings by the shared demo accounts are removed in the nightly reset.
- Sylvie knows who sells each product, can answer seller questions and can look at attached images (vision model) when one is available.

## Platform constraints (checked in Netlify docs)
- Synchronous and streaming functions: 60 s hard limit → the agent request carries a 50 s overall budget; per-provider timeout ~12 s so the whole chain fits; stream Sylvie's text to the browser.
- Scheduled functions: 30 s limit → the nightly reset is a few set-based SQL statements. Order status is derived from timestamps on read (no per-minute cron needed for the fast timeline).
- Background functions (15 min) for slow jobs: review-summary generation, stock/price-alert notifications.
- Free plan is usage-metered (credits); fine at demo traffic.

## Accounts the user creates (keys go in Netlify env vars, never in code)
Netlify, Neon, Google AI Studio (Gemini), Groq, OpenRouter, Pixabay, Cloudinary.

## Later extras (after v1)
- Help Center: FAQ/policy articles; Sylvie answers from them and links the article she used.
- Live human takeover: admin joins a live chat from /admin, Sylvie hands over, real-time replies.
- Shopping: frequently bought together, recently viewed, loyalty coins (earn/spend, Sylvie explains balance), fake live tracking map.
- Platform: installable PWA, Hindi UI option, dark mode, Sentry error tracking, SEO + share previews, live prompt A/B tests compared by 👍/👎.

## Build order (one branch each; Claude opens the PRs, the user merges)
**Version 1: launch first**
0. Repo setup: rename folder, git init, GitHub repo, Tailwind/Router/Vitest, CI, Netlify link.
1. Data: Neon schema + migrations; generator for 240 products/variants/reviews/customers/orders/personas/past chats/sellers; Pixabay → Cloudinary photo script; seed.
2. Auth: sign-up, sign-in, sessions, lock-out, change password, demo logins, delete account, privacy page, forgot-password page.
3. Shop: home, listing + filters, product page, cart, checkout, fake payment, order timeline.
3b. Marketplace + uploads: seller profiles and shop pages, listing form with photo upload, seller dashboard, Cloudinary signed uploads, profile pictures, review photos, report/delete images.
4. Agent core: provider chain + per-provider prompt overlays, tools, policies, personas + memory, logging; `/api/chat`.
5. Chat widget + "Ask AI" search bar.
6. Voice call tab.
7. Tickets loop, My orders/tickets, reviews (with photos), return/damage proof photos, chat image attachments, exchanges, invoice PDF, PIN-code estimate, "What Sylvie knows about me".
8. Admin: log, replay, analytics, switches, provider report, tickets, restock/advance/reset; nightly reset (scheduled function).
9. Eval suite + manipulation tests (first grading round when the user asks).
10. Polish, mobile pass, deploy v1, README with diagram + GIF.

**Version 2: added one by one on the live site**
11. Sylvie extras: review summaries, size advice, upset detection, comparison, photo search, voice interrupt/captions, proactive opener.
12. Wishlist + stock/price alert notifications.
13. Playwright journeys + accessibility checks.
14. Help Center + citations.
15. Live human takeover.
16. Shopping extras.
17. Platform extras.

## Verification
- `npm run build` and `npm test` pass locally and in CI.
- Concurrency test: two simultaneous checkouts of the last unit → exactly one succeeds.
- Local `netlify dev` walkthrough: sign up → buy → wait for timeline → track/cancel/return with Sylvie → simulate failed payment → refund → ticket → admin reply → Sylvie reports it.
- Voice call in Chrome end to end.
- Admin "simulate Gemini exhausted" → next call served by Groq, visible in the log.
- Deploy; smoke-test the live URL.
