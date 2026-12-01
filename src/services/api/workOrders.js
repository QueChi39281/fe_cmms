import { apiRequest } from './client.js'

export const getWorkOrders = (params = '') => apiRequest(`/tasks${params}`)
export const createWorkOrder = (payload) => apiRequest('/tasks', { method: 'POST', body: JSON.stringify(payload) })
export const updateWorkOrder = (id, payload) => apiRequest(`/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const startWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/start`, { method: 'POST' })
export const endWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/end`, { method: 'POST' })
