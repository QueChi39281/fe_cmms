import { apiRequest } from './client.js'

export const getWorkOrders = (params = '') => apiRequest(`/tasks${params}`)
export const createWorkOrder = (payload) => apiRequest('/tasks', { method: 'POST', body: JSON.stringify(payload) })
export const updateWorkOrder = (id, payload) => apiRequest(`/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const deleteWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const startWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/start`, { method: 'POST' })
export const endWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/end`, { method: 'POST' })
export const cancelWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
export const reopenWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/reopen`, { method: 'POST' })
export const evaluateWorkOrder = (id, newStage) => apiRequest(`/tasks/${encodeURIComponent(id)}/evaluate`, {
  method: 'POST',
  body: JSON.stringify({ newStage }),
})
export const getWorkOrderAssignees = (params = '') => apiRequest(`/assignees${params}`)
export const createWorkOrderAssignee = (payload) => apiRequest('/assignees', {
  method: 'POST',
  body: JSON.stringify(payload),
})
