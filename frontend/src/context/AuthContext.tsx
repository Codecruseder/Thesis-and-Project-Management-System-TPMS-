import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  fetchCurrentUser,
  loginUser,
  logoutUser,
  registerStudent,
} from '../api/auth'
import { ApiError } from '../api/client'
import type {
  LoginPayload,
  StudentRegisterPayload,
  User,
} from '../types/auth'
import { AuthContext } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true
    fetchCurrentUser()
      .then((currentUser) => {
        if (active) setUser(currentUser)
      })
      .catch((err: unknown) => {
        if (!active) return
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          setUser(null)
        } else {
          setUser(null)
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (payload: LoginPayload) => {
    const loggedInUser = await loginUser(payload)
    setUser(loggedInUser)
    return loggedInUser
  }, [])

  const register = useCallback(async (payload: StudentRegisterPayload) => {
    const createdUser = await registerStudent(payload)
    setUser(createdUser)
    return createdUser
  }, [])

  const logout = useCallback(async () => {
    await logoutUser()
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    try {
      const currentUser = await fetchCurrentUser()
      setUser(currentUser)
      return currentUser
    } catch {
      setUser(null)
      return null
    }
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        register,
        logout,
        refreshUser,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
