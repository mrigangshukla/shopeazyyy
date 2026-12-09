import { createContext, useContext } from 'react'

export interface User {
  id: string
  username: string
  email: string
  name: string | null
  phone: string | null
  avatar: string | null
  walletBalance: number
  isDemo: boolean
  createdAt: string
}

export interface AuthState {
  user: User | null
  /** true until the first /me check finishes */
  loading: boolean
  signIn: (identifier: string, password: string) => Promise<User>
  signUp: (input: { username: string; email: string; password: string; name?: string; phone?: string }) => Promise<User>
  signOut: () => Promise<void>
  setUser: (u: User | null) => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
