import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router'
import { AuthProvider } from './auth/AuthContext.tsx'
import { CartProvider } from './cart/CartProvider.tsx'
import { ChatProvider } from './chat/ChatProvider.tsx'
import { Layout } from './components/Layout.tsx'
import { Cart } from './pages/Cart.tsx'
import { Home } from './pages/Home.tsx'
import { NotFound } from './pages/NotFound.tsx'
import { Product } from './pages/product/Product.tsx'
import { Shop } from './pages/Shop.tsx'
import { ShopPage } from './pages/ShopPage.tsx'

// Browsing pages are in the main bundle; the rest load when first opened (the layout shows a
// placeholder meanwhile), and admin pages are their own bundle that shoppers never download.
const page = <M,>(load: () => Promise<M>, name: keyof M) => lazy(() => load().then((m) => ({ default: m[name] as React.ComponentType })))
const AdminApp = lazy(() => import('./pages/admin/AdminApp.tsx'))
const Account = page(() => import('./pages/Account.tsx'), 'Account')
const Ask = page(() => import('./pages/Ask.tsx'), 'Ask')
const Compare = page(() => import('./pages/Compare.tsx'), 'Compare')
const Wishlist = page(() => import('./pages/Wishlist.tsx'), 'Wishlist')
const Help = page(() => import('./pages/help/Help.tsx'), 'Help')
const HelpArticle = page(() => import('./pages/help/HelpArticle.tsx'), 'HelpArticle')
const Checkout = page(() => import('./pages/checkout/Checkout.tsx'), 'Checkout')
const ForgotPassword = page(() => import('./pages/auth/ForgotPassword.tsx'), 'ForgotPassword')
const Invoice = page(() => import('./pages/Invoice.tsx'), 'Invoice')
const ListingForm = page(() => import('./pages/sell/ListingForm.tsx'), 'ListingForm')
const Order = page(() => import('./pages/Order.tsx'), 'Order')
const Orders = page(() => import('./pages/Orders.tsx'), 'Orders')
const Privacy = page(() => import('./pages/Privacy.tsx'), 'Privacy')
const SellerDashboard = page(() => import('./pages/sell/SellerDashboard.tsx'), 'SellerDashboard')
const SignIn = page(() => import('./pages/auth/SignIn.tsx'), 'SignIn')
const SignUp = page(() => import('./pages/auth/SignUp.tsx'), 'SignUp')
const SylvieKnows = page(() => import('./pages/SylvieKnows.tsx'), 'SylvieKnows')
const Ticket = page(() => import('./pages/Tickets.tsx'), 'Ticket')
const TicketLookup = page(() => import('./pages/Tickets.tsx'), 'TicketLookup')
const Tickets = page(() => import('./pages/Tickets.tsx'), 'Tickets')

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
              <Route path="compare" element={<Compare />} />
              <Route path="wishlist" element={<Wishlist />} />
              <Route path="help" element={<Help />} />
              <Route path="help/:slug" element={<HelpArticle />} />
              <Route path="cart" element={<Cart />} />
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
