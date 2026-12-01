import { apiRequest } from './client.js'

export const login = (payload) => apiRequest('/auth/login', {
  method: 'POST',
  body: JSON.stringify(payload),
})

export const getCurrentUser = () => apiRequest('/auth/me')
export const changePassword = (payload) => apiRequest('/auth/change-password', {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
