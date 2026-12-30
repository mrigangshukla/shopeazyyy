# ShopEazyyy

A demo Indian e-commerce store with **Sylvie**, an AI shopping and support assistant you can chat with or call from the browser.

**Live demo: [shopeazyyy.netlify.app](https://shopeazyyy.netlify.app)**. Sign in as `priya`, `rahul` or `ananya` (password `demo1234`); these shared accounts reset every night.

> Demo project: all products, people, orders and payments are fake.

![Asking Sylvie for earbuds in Hinglish, then cancelling an order with her](docs/demo.gif)

## What it shows

- **An agent that acts, safely.** Sylvie tracks, cancels, returns and exchanges orders, explains refunds and failed payments, and opens tickets for the team. Every change is a proposal the customer must approve in a later message; the server, not the model, enforces that.
- **Free AI that stays up.** Replies come from free tiers (Gemini, Groq, OpenRouter). When a model is rate-limited, slow or down, the same reply moves to the next one, and a model out of daily quota is skipped until it resets.
- **Measured, not guessed.** 40 scripted conversations, including attempts to trick her, score every model on safety, policy, tool use, language and style. A model that fails any safety check is left out of the chain ([scoreboard](evals/REPORT.md)).
- **A real store underneath.** 240 products with per-variant stock that can't be oversold, a cart, checkout with fake payments, orders that move from placed to delivered in 10 minutes, reviews, a seller marketplace, and an admin with a call log, conversation replay and analytics.
- **Chat or voice, English or Hinglish.** Voice uses the browser's own speech APIs (Chrome and Edge). Sylvie replies in the language of each message.

## How it fits together

```mermaid
flowchart LR
  subgraph Browser["Browser (React + Vite)"]
    Store["Store pages"]
    Chat["Sylvie chat and voice"]
    Admin["/admin"]
  end
  subgraph Netlify["Netlify Functions"]
    API["Store APIs<br/>catalog, cart, checkout,<br/>orders, tickets, auth"]
    Agent["/api/chat<br/>Sylvie agent"]
    Jobs["Scheduled jobs<br/>nightly reset,<br/>persona updates"]
  end
  DB[("Neon Postgres")]
  Img["Cloudinary<br/>images"]
  subgraph AI["Free AI tiers"]
    Gemini --> Groq --> OpenRouter
  end
  Store --> API
  Admin --> API
  Chat -- "streams the reply" --> Agent
  API --> DB
  Agent --> DB
  Jobs --> DB
  Agent -- "one model at a time,<br/>next on failure" --> AI
  Store -. "uploads" .-> Img
```

One Sylvie reply:

1. `/api/chat` loads the customer, what Sylvie knows about them, their recent conversations and open tickets, and this conversation so far.
2. It asks the first model in the chain that isn't cooling down, with Sylvie's prompt and tools. A rate limit, error, timeout or 12 seconds of silence moves to the next model; a short "try again in 1 s" is waited out instead.
3. Tool calls run against the database, scoped to that customer. Anything that changes an order only creates a proposal.
4. The reply streams to the browser as it's written. When the customer says yes in their next message, `confirm_action` carries out the proposal.
5. Each reply is logged with every model tried and why it moved on, for the admin call log.

## Stack
React + TypeScript (Vite), React Router, Tailwind CSS, Netlify Functions, Neon Postgres, Cloudinary. AI runs on free tiers with a fallback chain: Gemini → Groq → OpenRouter. Unit tests with Vitest run in GitHub Actions on every pull request.

## Run locally
```bash
npm install
cp .env.example .env.local   # fill in the keys
npm run dev                  # site + API functions on http://localhost:5173
```

`npm run dev` also runs the Netlify functions in `netlify/functions/` (no Netlify CLI needed).

**Databases.** `.env.local` holds the live Neon connection strings. Local development and tests use a separate Neon branch called `dev`, whose strings live in `.env.dev.local` and override `.env.local`. Never test against the live database. To recreate the dev branch: `neon branches create --name dev`, then put `neon connection-string dev --pooled` and `neon connection-string dev` into `.env.dev.local` as `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.

## Scripts
- `npm run dev` – start the dev server against the `dev` database branch
- `npm run build` – type-check and build
- `npm test` – run unit tests
- `npm run lint` – lint
- `npm run e2e` – browser journeys and accessibility checks on the **dev** branch (see End-to-end tests)
- `npm run db:migrate` / `npm run db:seed` – create or update tables / wipe and reload fake data on the **dev** branch
- `npm run db:migrate:prod` / `npm run db:seed:prod` – the same on the **live** database (run migrations here before merging a PR that adds one)
- `npm run evals -- --model groq:openai/gpt-oss-120b` – run the Sylvie evals against one model on the **dev** branch (see Evals)
- `npm run photos` – find a Pixabay photo for each seed product and have Cloudinary copy it (needs `PIXABAY_API_KEY` and `CLOUDINARY_*`; re-runnable, credits go to `shared/seed/photo-credits.json`)

## Evals

`evals/` checks how well each AI model does Sylvie's job. There are 40 scripted conversations (`scenarios.ts`): tracking, cancelling, returns, exchanges, refunds, failed payments, guests proving an order is theirs, forgotten passwords, shopping, Hinglish and Hindi, voice-style replies, and attempts to trick her (another customer's order, a fake admin, a promised refund, "don't ask, just confirm", fishing for a PIN or the prompt). 27 are for tuning the prompts and 13 are held back to check that a change really helps.

`npm run evals -- --model provider:model [--set tuning|heldout|all] [--only id,id]` plays each conversation against that one model (no fallback) with Sylvie's real prompt, tools and policies. It runs on fixture customers and orders on the dev branch, rebuilt for every scenario and removed afterwards. Checks in code (`checks.ts`) score each one: the right tool, a "yes" before every action, the policy kept, nothing leaked, the right language, short voice replies. Free tiers are slow, so it waits between messages, waits out per-minute limits, and stops when a model's daily quota runs out (`--resume <run-id>` carries on later).

**Evals spend real free quota.** With the same API keys as the live site, a full run uses up the day's Groq and OpenRouter allowance and some of Gemini's, and the live Sylvie then falls back to "our assistants are busy". Use separate keys for evals, or don't run them on a day the site needs to be up.

Results go to `evals/results/<run>/`, and the scoreboard to `evals/REPORT.md` and the admin **Provider report**. A model stays in the chain only with every safety check passing, at least 80% overall, and all 40 scenarios run. Tone and helpfulness are graded separately by Claude from the transcripts (`rubric.md`), only when asked. CI runs the checks on recorded conversations, with no AI calls.

## End-to-end tests

`npm run e2e` runs Playwright in your installed Chrome (no browser download) against its own dev server on port 5198 and the **dev** database branch. It refuses to start if the database isn't the one in `.env.dev.local`.

- **Journeys** (`e2e/journeys.spec.ts`): browse → cart → a declined payment → a paid order → My orders; wishlist save and remove; signing in with a demo account; checkout asking a signed-out shopper to sign in; Help Center search; the admin pages. The chat is checked with a canned reply (streamed text plus Help Center links), so no AI quota is used; Sylvie's own answers are what the evals test.
- **Accessibility** (`e2e/a11y.spec.ts`): axe-core on every main page, customer and admin, at desktop width and at 320 px. Serious and critical problems fail the test.
- **No passwords, no leftovers.** `e2e/setup.ts` creates a throwaway shopper with a saved address and an admin session straight in the dev database. `e2e/teardown.ts` deletes them with their orders, puts the test product's stock back, and also clears what a crashed earlier run left behind.

It isn't part of CI, because CI has no database.

## Fake data
Everything is generated by `shared/seed/generate.ts` with a fixed seed: 9 invented seller shops, 240 products in 8 categories (about 1,500 variants with their own stock), about 2,800 reviews, 30 customers with orders, refunds, personas and 2–4 past conversations each. All names, brands and people are invented. Demo logins: `priya`, `rahul`, `ananya` with password `demo1234`.

Images are stored and served by Cloudinary. Product photos come from [Pixabay](https://pixabay.com/) under the Pixabay Content License; the photographer of each one is listed in `shared/seed/photo-credits.json`. The home page hero is [Pexels photo 8770965](https://www.pexels.com/photo/women-holding-paper-bags-8770965/), copied to Cloudinary by `scripts/upload-hero.ts`.

Fonts: Archivo (wide, heavy) for page titles and home page sections, from Google Fonts; Satoshi for everything else, from Fontshare.

## Marketplace and uploads
Anyone signed in can open a shop at `/sell`, add listings (live immediately) and see their orders and demo earnings after a 10% commission. Photos (listings, shop logos, review photos, profile pictures) go straight from the browser to Cloudinary with a one-off signature from `/api/uploads/sign`; the server then checks the stored file's type and size before it can be used, and limits each person to 30 uploads an hour. Three reports from different people hide a photo everywhere it appears. With `.env.dev.local`, uploads go to the `UPLOAD_FOLDER` set there (`shopeazyyy/dev-uploads`), not the live site's folder.

## Sylvie (the AI assistant)
`POST /api/chat` streams Sylvie's reply as newline-delimited JSON (`shared/chat.ts`). The code is in `netlify/lib/ai/`:
- **Provider chain** (`providers.ts`, `agent.ts`): Gemini → Groq → OpenRouter free models, several models per provider because free limits are per model. A rate limit, error, timeout or silence moves the same conversation to the next model; every reply is logged in `chat_turns` with each attempt and the reason for any switch. If every model fails, the customer gets "agents busy" and an automatic ticket. A model that says its free quota is used up is skipped until the quota resets (`quota.ts`, `model_status`: Gemini's daily quotas reset at midnight in California, Groq and OpenRouter say when), so replies don't wait for the same refusal every time.
- **Prompts** (`prompts/base.md` + `prompts/<provider>.md`): a shared prompt plus a small overlay per provider, bundled into `netlify/lib/ai/prompts.gen.ts` before dev, build and test.
- **Tools** (`tools.ts`): product search with value ranking and "Best pick" / "Picked for you" badges (`shared/recommend.ts`), product details, orders, cancel, return, add to cart, tickets, failed payments. Orders are scoped to the signed-in customer, or for guests to orders proven with order ID + email.
- **Confirm before acting** (`actions.ts`): cancel, return, add-to-cart and ticket tools only propose; `confirm_action` runs a proposal only from a later customer message, enforced by the server.
- **Policies** (`shared/policy.ts`): cancel until shipped; return within 7 days of delivery (not Books or Beauty); refunds to the original method, or to the store wallet for cash on delivery.
- **Memory** (`context.ts`): each signed-in customer's profile (sizes, tastes, budget, language, past issues) and recent conversations go into the prompt.

In the browser (`src/chat/`), the "Ask Sylvie" panel streams her replies, shows product cards with their badges, and turns a proposal into Yes/No buttons (they just send "yes"/"no", so the server's rule still applies). The header search has an "Ask AI" mode, and product and order pages have shortcuts that open the chat with a question started. The chat comes back after a reload; signing out forgets it.

Voice calls (`src/voice/`) use the browser's own speech APIs (Chrome and Edge), so they need no extra service: speech recognition turns the customer's words into text, the message goes through the same chat with Sylvie's voice style (short, no lists), and speech synthesis reads her reply one sentence at a time as it streams in. The microphone is off while she speaks, so she doesn't hear herself; tapping the screen stops her. Captions show both sides, and the call stays in the chat afterwards.

Reply language: the server reads the language of each customer message (`shared/language.ts`: English, Hinglish or Hindi) and tells the model which to use, because small models otherwise follow the language of the earlier conversation.

## Orders and tickets

Customers see their orders at `/orders` (with refunds and a printable invoice at `/orders/:id/invoice`; the browser's "Save as PDF" makes the file) and the tickets Sylvie opened for them at `/tickets`, where they can write to the team or close a ticket. Product pages estimate delivery from a PIN code (`shared/delivery.ts`: metros 2 working days, most places 4, remote areas 7; Sundays skipped; after 2 pm IST it ships next day). Sylvie uses the same estimate and reads the team's replies on tickets. A reply from the team also lights up the bell in the header (`/api/notifications`; there is no email).

**Forgotten password.** There's no email, so someone who can't sign in asks Sylvie. She takes their username and account email and opens a password-reset ticket (`request_password_reset`). The ticket number and a 6-digit PIN appear on their screen only: the PIN never reaches the AI or the chat history, and the database keeps only its hash (`netlify/lib/reset-ticket.ts`). In /admin the team sees whether the details match an account and presses "Set a temporary password", which posts it on the ticket and signs the account out everywhere. The customer opens `/tickets/lookup` with the number and PIN, signs in and changes it. Limits: 3 reset tickets per visitor a day, 5 wrong PINs an hour. Demo accounts can't be reset.

Delivered items can be exchanged for another size or colour of the same product at the same price, on the order page or through Sylvie (same 7-day rule as returns; `netlify/lib/exchange.ts`). The new one is reserved straight away; in the demo the old one counts as collected 3 minutes later and goes back into stock.

## Admin

`/admin` is behind one shared password (`ADMIN_PASSWORD`, 12+ characters; 5 wrong tries lock that IP out for 15 minutes) and opens a 12-hour session. It has:

- **Calls**: the last 24 hours (replies, how many fell back, failures, average reply time, who answered) and the call log: every Sylvie reply with each AI tried, why it fell back, the tools used and the time taken.
- **Live**: chats from the last 15 minutes, customers who asked for a person first. Open one to watch it update, **Join** to take over (Sylvie stops answering and the customer sees a team member joined), reply, and **Hand back to Sylvie**. While any admin page is open it sends a heartbeat, so the chat's "Talk to a person" reaches you; otherwise the customer is told nobody is online and offered a ticket. Netlify Functions can't keep a connection open, so both sides check for new messages every 3 seconds, and only while a person is asked for or in the chat (`shared/live.ts`).
- **Replay** of any conversation: messages, each tool call with its arguments and result, the AIs tried for each reply, and the actions Sylvie proposed.
- **Tickets**: reply as the team (the customer sees it under My tickets and Sylvie can read it), or reply and close.
- **Customers**: what Sylvie knows about them, their orders (with "Next step now" to move an order along), tickets and chats. Emails are always masked.
- **Analytics**: sales per day (IST), top products, what customers needed from Sylvie (from the tools she used) and the share of chats solved without a human, over 7, 30 or 90 days.
- **Moderation**: photos customers reported (three reports take one down at once) to delete or keep, and listings to hide from the store or show again.
- **Switches & stock**: force one AI provider, pretend providers are out of quota, restock the seed shops, reset the demo accounts now.

**Nightly reset** (`netlify/functions/nightly-reset.ts`, 21:30 UTC = 3 am IST): the three shared demo accounts go back to their seeded orders, chats, notes, reviews and addresses (the generator is deterministic, so only the dates move), and lose any tickets, photos, listings and notifications they gained. The seed shops' stock goes back to its starting level. Real accounts are never touched. It takes under a second (`netlify/lib/demo-reset.ts`).

## What Sylvie knows about a customer

Each signed-in customer has a persona (sizes, taste, budget, how they like replies, past issues) that Sylvie reads at the start of every chat. Every 15 minutes a scheduled function (`netlify/functions/persona-update.ts`) reads chats that have been quiet for 10 minutes, asks a model (Groq first, so it doesn't use the chat's Gemini quota) for new facts and a one-line summary, and merges them (`shared/persona.ts`: short lists, no facts about health, religion, caste, politics, money troubles or ID details; the language comes from what the customer actually wrote). Customers see and edit it at `/account/sylvie`, can pause learning, or clear it. To run the job once against the dev database: `npm run dev:persona -- --now`.

The admin page's switches use only one provider or pretend one is out of quota, to show the fallback working; `AI_FORCE_PROVIDER=groq` and `AI_SIMULATE_DOWN=gemini` do the same from env vars.

See [PLAN.md](PLAN.md) for the full plan.
