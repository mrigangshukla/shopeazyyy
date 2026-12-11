// "My wishlist": products the signed-in customer saved, with what changed since (cheaper, sold out).
// The bell says when one comes back in stock or drops in price.
import { Link, Navigate } from 'react-router'
import { wishNote } from '../../shared/wishlist.ts'
import { useAuth } from '../auth/context.ts'
import { CardSkeleton, ProductCard } from '../components/shop.tsx'
import { useTitle } from '../lib/title.ts'
import { useWishlist } from '../lib/wishlist.ts'

export function Wishlist() {
  useTitle('My wishlist')
  const { user, loading } = useAuth()
  const { items } = useWishlist()
  if (loading) return null
  if (!user) return <Navigate to="/signin?next=/wishlist" replace />

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
      <h1 className="font-display text-3xl sm:text-4xl">My wishlist</h1>
      <p className="mt-1 text-sm text-neutral-600">We'll tell you in the bell when something here comes back in stock or gets cheaper.</p>
      {items === null ? (
        <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => <CardSkeleton key={i} />)}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-10 rounded-2xl bg-mist p-8 text-center">
          <p className="font-medium">Nothing saved yet.</p>
          <p className="mt-1 text-sm text-neutral-600">Tap the heart on any product to keep it here, or ask Sylvie to save one for you.</p>
          <Link to="/shop" className="mt-4 inline-block rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper">Start shopping</Link>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((w) => {
            const note = wishNote(w)
            return (
              <div key={w.id}>
                <ProductCard p={w} />
                {note && <p className={`mt-1 text-xs ${w.inStock ? 'font-medium text-green-800' : 'text-neutral-500'}`}>{note}</p>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
