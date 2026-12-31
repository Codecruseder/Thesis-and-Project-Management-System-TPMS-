import { createContext, useContext } from 'react'
import type {
  LoginPayload,
  StudentRegisterPayload,
  StudentRegisterResponse,
  User,
} from '../types/auth'

export interface AuthContextValue {
  user: User | null
  isLoading: boolean
  login: (payload: LoginPayload) => Promise<User>
  register: (payload: StudentRegisterPayload) => Promise<StudentRegisterResponse>
  logout: () => Promise<void>
  refreshUser: () => Promise<User | null>
  setUser: (user: User | null) => void
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.')
  }
  return ctx
}
