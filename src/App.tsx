import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router'
import { AuthProvider } from './auth/AuthContext.tsx'
import { CartProvider } from './cart/CartProvider.tsx'
import { ChatProvider } from './chat/ChatProvider.tsx'
import { Layout } from './components/Layout.tsx'
import { Account } from './pages/Account.tsx'
import { Ask } from './pages/Ask.tsx'
import { Invoice } from './pages/Invoice.tsx'
import { Orders } from './pages/Orders.tsx'
import { Ticket, TicketLookup, Tickets } from './pages/Tickets.tsx'
import { SylvieKnows } from './pages/SylvieKnows.tsx'

// Admin pages load only when /admin is opened, so shoppers never download them.
const AdminApp = lazy(() => import('./pages/admin/AdminApp.tsx'))
import { ForgotPassword } from './pages/auth/ForgotPassword.tsx'
import { SignIn } from './pages/auth/SignIn.tsx'
import { SignUp } from './pages/auth/SignUp.tsx'
import { Checkout } from './pages/checkout/Checkout.tsx'
import { Home } from './pages/Home.tsx'
import { NotFound } from './pages/NotFound.tsx'
import { Order } from './pages/Order.tsx'
import { Privacy } from './pages/Privacy.tsx'
import { Product } from './pages/product/Product.tsx'
import { ListingForm } from './pages/sell/ListingForm.tsx'
import { SellerDashboard } from './pages/sell/SellerDashboard.tsx'
import { Shop } from './pages/Shop.tsx'
import { ShopPage } from './pages/ShopPage.tsx'

/** Start each new page at the top (but keep scroll for filter changes on the same page). */
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])
  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthProvider>
        <CartProvider>
          <ChatProvider>
          <Routes>
            <Route path="admin/*" element={<Suspense fallback={null}><AdminApp /></Suspense>} />
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="shop" element={<Shop />} />
              <Route path="ask" element={<Ask />} />
              <Route path="shop/:category" element={<Shop />} />
              <Route path="p/:slug" element={<Product />} />
              <Route path="checkout" element={<Checkout />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<Order />} />
              <Route path="orders/:id/invoice" element={<Invoice />} />
              <Route path="account/sylvie" element={<SylvieKnows />} />
              <Route path="tickets" element={<Tickets />} />
              <Route path="tickets/lookup" element={<TicketLookup />} />
              <Route path="tickets/:id" element={<Ticket />} />
              <Route path="shops/:slug" element={<ShopPage />} />
              <Route path="sell" element={<SellerDashboard />} />
              <Route path="sell/listings/new" element={<ListingForm />} />
              <Route path="sell/listings/:id" element={<ListingForm />} />
              <Route path="signin" element={<SignIn />} />
              <Route path="signup" element={<SignUp />} />
              <Route path="forgot-password" element={<ForgotPassword />} />
              <Route path="account" element={<Account />} />
              <Route path="privacy" element={<Privacy />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
          </ChatProvider>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
