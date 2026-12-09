# ShopEazyyy

A demo Indian e-commerce store with **Sylvie**, an AI shopping and support assistant you can chat with or call from the browser.

> Demo project: all products, orders and payments are fake.

## Stack
React + TypeScript (Vite), React Router, Tailwind CSS, Netlify Functions, Neon Postgres. AI runs on free tiers with a fallback chain: Gemini → Groq → OpenRouter.

## Run locally
```bash
npm install
cp .env.example .env   # fill in the keys
npm run dev
```

## Scripts
- `npm run dev` – start the dev server
- `npm run build` – type-check and build
- `npm test` – run unit tests
- `npm run lint` – lint

See [PLAN.md](PLAN.md) for the full plan.
