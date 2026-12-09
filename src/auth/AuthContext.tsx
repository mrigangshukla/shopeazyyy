import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '../lib/api.ts'
import { AuthContext, type AuthState, type User } from './context.ts'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api<{ user: User | null }>('auth/me')
      .then((r) => setUser(r.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  const signIn = useCallback(async (identifier: string, password: string) => {
    const r = await api<{ user: User }>('auth/signin', { body: { identifier, password } })
    setUser(r.user)
    return r.user
  }, [])

  const signUp = useCallback(async (input: Parameters<AuthState['signUp']>[0]) => {
    const r = await api<{ user: User }>('auth/signup', { body: input })
    setUser(r.user)
    return r.user
  }, [])

  const signOut = useCallback(async () => {
    await api('auth/signout', { body: {} })
    setUser(null)
  }, [])

  const value = useMemo(() => ({ user, loading, signIn, signUp, signOut, setUser }), [user, loading, signIn, signUp, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
