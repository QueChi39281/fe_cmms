import { apiRequest } from './client.js'

export const getWorkOrders = (params = '') => apiRequest(`/tasks${params}`)
export const getWorkOrderById = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}`)
export const createWorkOrder = (payload) => apiRequest('/tasks', { method: 'POST', body: JSON.stringify(payload) })
export const updateWorkOrder = (id, payload) => apiRequest(`/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const deleteWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const getWorkOrderProposals = (params = '') => apiRequest(`/task-proposals${params}`)
export const confirmWorkOrderProposal = (id) => apiRequest(`/task-proposals/${encodeURIComponent(id)}/confirm`, { method: 'PATCH' })
export const createWorkOrderProposal = (payload) => apiRequest('/task-proposals', { method: 'POST', body: JSON.stringify(payload) })
export const updateWorkOrderProposal = (id, payload) => apiRequest(`/task-proposals/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const deleteWorkOrderProposal = (id) => apiRequest(`/task-proposals/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const createWorkOrderDamageReport = (payload) => apiRequest('/damage-reports', { method: 'POST', body: JSON.stringify(payload) })
export const getWorkOrderDamageReports = (params = '') => apiRequest(`/damage-reports${params}`)
export const updateWorkOrderDamageReport = (id, payload) => apiRequest(`/damage-reports/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const confirmWorkOrderDamageReport = (id, payload) => apiRequest(`/damage-reports/${encodeURIComponent(id)}/confirm`, {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
export const deleteWorkOrderDamageReport = (id) => apiRequest(`/damage-reports/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const createWorkOrderDisposeProposal = (payload) => apiRequest('/dispose-proposals', { method: 'POST', body: JSON.stringify(payload) })
export const getWorkOrderDisposeProposals = (params = '') => apiRequest(`/dispose-proposals${params}`)
export const updateWorkOrderDisposeProposal = (id, payload) => apiRequest(`/dispose-proposals/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const confirmWorkOrderDisposeProposal = (id, payload) => apiRequest(`/dispose-proposals/${encodeURIComponent(id)}/confirm`, {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
export const deleteWorkOrderDisposeProposal = (id) => apiRequest(`/dispose-proposals/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const createWorkOrderAcceptance = (payload) => apiRequest('/acceptances', { method: 'POST', body: JSON.stringify(payload) })
export const getWorkOrderAcceptances = (params = '') => apiRequest(`/acceptances${params}`)
export const updateWorkOrderAcceptance = (id, payload) => apiRequest(`/acceptances/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const confirmWorkOrderAcceptance = (id, payload) => apiRequest(`/acceptances/${encodeURIComponent(id)}/confirm`, {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
export const deleteWorkOrderAcceptance = (id) => apiRequest(`/acceptances/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const startWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/start`, { method: 'POST' })
export const endWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/end`, { method: 'POST' })
export const cancelWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
export const reopenWorkOrder = (id) => apiRequest(`/tasks/${encodeURIComponent(id)}/reopen`, { method: 'POST' })
export const evaluateWorkOrder = (id, newStage) => apiRequest(`/tasks/${encodeURIComponent(id)}/evaluate`, {
  method: 'POST',
  body: JSON.stringify({ newStage }),
})
export const attachWorkOrderTicket = (id, attachmentId) => apiRequest(`/tasks/${encodeURIComponent(id)}/attach/tickets`, {
  method: 'POST',
  body: JSON.stringify({ attachmentId }),
})
export const attachWorkOrderDevice = (id, attachmentId) => apiRequest(`/tasks/${encodeURIComponent(id)}/attach/devices`, {
  method: 'POST',
  body: JSON.stringify({ attachmentId }),
})
export const getWorkOrderAssignees = (params = '') => apiRequest(`/assignees${params}`)
export const getWorkOrderAssigneeById = (id) => apiRequest(`/assignees/${encodeURIComponent(id)}`)
export const createWorkOrderAssignee = (payload) => apiRequest('/assignees', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const deleteWorkOrderAssignee = (id) => apiRequest(`/assignees/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const getMaintenanceTicketById = (id) => apiRequest(`/tickets/${encodeURIComponent(id)}`)
export const confirmMaintenanceTicket = (id) => apiRequest(`/tickets/${encodeURIComponent(id)}/confirm`, { method: 'PATCH' })
