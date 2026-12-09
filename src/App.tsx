import { BrowserRouter, Route, Routes } from 'react-router'

function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6">
      <p className="text-sm uppercase tracking-[0.3em] text-saffron">Coming soon</p>
      <h1 className="mt-4 font-display text-6xl font-light">ShopEazyyy</h1>
      <p className="mt-6 max-w-xl text-lg text-neutral-600">
        A demo store with Sylvie, an AI assistant you can chat with or call.
      </p>
    </main>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
      </Routes>
    </BrowserRouter>
  )
}
