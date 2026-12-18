import { apiRequest } from './client.js'

export const getUsers = (params = '') => apiRequest(`/users${params}`)
export const createUser = (payload) => apiRequest('/users', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const updateUser = (id, payload) => apiRequest(`/users/${encodeURIComponent(id)}`, {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
export const updateUserRole = (id, roleCode) => apiRequest(`/users/${encodeURIComponent(id)}/role`, {
  method: 'PATCH',
  body: JSON.stringify({ roleCode }),
})
export const activateUser = (id) => apiRequest(`/users/${encodeURIComponent(id)}/activate`, {
  method: 'PATCH',
})
export const deactivateUser = (id) => apiRequest(`/users/${encodeURIComponent(id)}/deactivate`, {
  method: 'PATCH',
})
