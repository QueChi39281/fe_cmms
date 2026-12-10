import { apiRequest } from './client.js'

export const getMaintenanceRequests = (params = '') => apiRequest(`/tickets${params}`)
export const getMaintenanceRequestById = (id) => apiRequest(`/tickets/${encodeURIComponent(id)}`)
export const createMaintenanceRequest = (payload) => apiRequest('/tickets', { method: 'POST', body: JSON.stringify(payload) })
export const updateMaintenanceRequest = (id, payload) => apiRequest(`/tickets/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const confirmMaintenanceRequest = (id, updatedAt) => apiRequest(`/tickets/${encodeURIComponent(id)}/confirm`, {
  method: 'PATCH',
  body: JSON.stringify({ updatedAt }),
})
export const resolveMaintenanceRequest = (id) => apiRequest(`/tickets/${encodeURIComponent(id)}/resolve`, { method: 'PATCH' })
export const deleteMaintenanceRequest = (id) => apiRequest(`/tickets/${encodeURIComponent(id)}`, { method: 'DELETE' })
