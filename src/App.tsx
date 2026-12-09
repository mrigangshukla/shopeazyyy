import { BrowserRouter, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthContext.tsx'
import { Layout } from './components/Layout.tsx'
import { Account } from './pages/Account.tsx'
import { ForgotPassword } from './pages/auth/ForgotPassword.tsx'
import { SignIn } from './pages/auth/SignIn.tsx'
import { SignUp } from './pages/auth/SignUp.tsx'
import { NotFound } from './pages/NotFound.tsx'
import { Privacy } from './pages/Privacy.tsx'

function Home() {
  return (
    <section className="mx-auto flex min-h-[70vh] max-w-5xl flex-col justify-center px-6">
      <p className="text-sm uppercase tracking-[0.3em] text-saffron">Coming soon</p>
      <h1 className="mt-4 font-display text-6xl font-light">ShopEazyyy</h1>
      <p className="mt-6 max-w-xl text-lg text-neutral-600">A demo store with Sylvie, an AI assistant you can chat with or call.</p>
    </section>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="signin" element={<SignIn />} />
            <Route path="signup" element={<SignUp />} />
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="account" element={<Account />} />
            <Route path="privacy" element={<Privacy />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
