// The heart: saves a product to the wishlist (signed in), or sends a guest to sign in first.
import { useLocation, useNavigate } from 'react-router'
import { useWishlist } from '../lib/wishlist.ts'

export function WishButton({ productId, name, className = '', withLabel = false }: { productId: string; name: string; className?: string; withLabel?: boolean }) {
  const { has, toggle } = useWishlist()
  const navigate = useNavigate()
  const location = useLocation()
  const saved = has(productId)
  const onClick = async () => {
    if (!(await toggle(productId))) navigate(`/signin?next=${encodeURIComponent(location.pathname)}`)
  }
  return (
    <button
      type="button" onClick={() => void onClick()} aria-pressed={saved}
      aria-label={saved ? `Remove ${name} from your wishlist` : `Save ${name} to your wishlist`}
      title={saved ? 'Saved to your wishlist' : 'Save to wishlist'}
      className={`inline-flex items-center gap-2 ${className}`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" aria-hidden className={saved ? 'text-red-600' : ''}>
        <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
      </svg>
      {withLabel && <span>{saved ? 'Saved' : 'Save'}</span>}
    </button>
  )
}
