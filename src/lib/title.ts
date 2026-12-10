import { useEffect } from 'react'

const SITE = 'ShopEazyyy'

/** Sets the browser tab title ("My orders · ShopEazyyy") while the page is shown. Null keeps the site name. */
export function useTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE}` : SITE
    return () => { document.title = SITE }
  }, [title])
}
