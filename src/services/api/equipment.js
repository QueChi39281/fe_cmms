import { apiRequest } from './client.js'

export const getEquipment = (params = '') => apiRequest(`/devices${params}`)
export const getEquipmentById = (id) => apiRequest(`/devices/${encodeURIComponent(id)}`)
export const getDeviceEmployeeAssignments = (params = '') => apiRequest(`/devices/employees${params}`)
export const getEquipmentHistory = (id, params = '') => apiRequest(`/devices/${encodeURIComponent(id)}/history${params}`)
export const createEquipment = (payload) => apiRequest('/devices', { method: 'POST', body: JSON.stringify(payload) })
export const updateEquipment = (id, payload) => apiRequest(`/devices/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const changeEquipmentState = (id, newState) => apiRequest(`/devices/${encodeURIComponent(id)}/state`, {
  method: 'PATCH',
  body: JSON.stringify({ newState }),
})
export const getDeviceCategories = (params = '') => apiRequest(`/categories${params}`)
export const createDeviceCategory = (payload) => apiRequest('/categories', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const getDeviceSources = (params = '') => apiRequest(`/devices/sources${params}`)
export const createDeviceSource = (payload) => apiRequest('/devices/sources', {
  method: 'POST',
  body: JSON.stringify(payload),
})
