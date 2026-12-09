import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from './api.ts'

interface Result<T> { key: string; data: T | null; error: ApiError | null }

/** GETs /api/<path> whenever `path` changes. Pass null to skip. */
export function useApi<T>(path: string | null) {
  const [reload, setReload] = useState(0)
  const key = path === null ? null : `${path}#${reload}`
  const [result, setResult] = useState<Result<T> | null>(null)
  // The last good data, kept while a new path loads (avoids flashing empty grids between filters).
  const [last, setLast] = useState<T | null>(null)

  useEffect(() => {
    if (key === null || path === null) return
    let live = true
    api<T>(path)
      .then((data) => {
        if (!live) return
        setResult({ key, data, error: null })
        setLast(data)
      })
      .catch((error: ApiError) => live && setResult({ key, data: null, error }))
    return () => {
      live = false
    }
  }, [key, path])

  const current = result?.key === key ? result : null
  const refetch = useCallback(() => setReload((n) => n + 1), [])
  return {
    data: current ? current.data : last,
    error: current?.error ?? null,
    loading: key !== null && current === null,
    refetch,
  }
}
