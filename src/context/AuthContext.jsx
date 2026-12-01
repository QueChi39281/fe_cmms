import { useEffect, useMemo, useState } from 'react'
import { AuthContext } from './authContext.js'

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user') ?? 'null')
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser)

  useEffect(() => {
    function handleUnauthorized() {
      setUser(null)
    }

    window.addEventListener('cmms:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('cmms:unauthorized', handleUnauthorized)
  }, [])

  function signIn(result) {
    localStorage.setItem('accessToken', result.accessToken)
    localStorage.setItem('refreshToken', result.refreshToken)
    localStorage.setItem('user', JSON.stringify(result.user))
    setUser(result.user)
  }

  function signOut() {
    localStorage.removeItem('accessToken')
    localStorage.removeItem('refreshToken')
    localStorage.removeItem('user')
    setUser(null)
  }

  const value = useMemo(() => ({
    user,
    setUser,
    signIn,
    signOut,
    isAuthenticated: Boolean(user && localStorage.getItem('accessToken')),
  }), [user])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
