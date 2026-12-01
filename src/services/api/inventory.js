import { apiRequest } from './client.js'

export const getInventoryItems = (params = '') => apiRequest(`/items${params}`)
export const createInventoryItem = (payload) => apiRequest('/items', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const updateInventoryItem = (id, payload) => apiRequest(`/items/${encodeURIComponent(id)}`, {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
