import { apiRequest } from './client.js'

export const getEquipment = (params = '') => apiRequest(`/devices${params}`)
export const getEquipmentById = (id) => apiRequest(`/devices/${encodeURIComponent(id)}`)
export const calculateEquipmentValue = (id) => apiRequest(`/devices/${encodeURIComponent(id)}/calculate`, { method: 'POST' })
export const getDeviceEmployeeAssignments = (params = '') => apiRequest(`/devices/employees${params}`)
export const getDeviceEmployeeAssignmentById = (id) => apiRequest(`/devices/employees/${encodeURIComponent(id)}`)
export const createDeviceEmployeeAssignment = (payload) => apiRequest('/devices/employees', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const getEquipmentHistory = (id, params = '') => apiRequest(`/devices/${encodeURIComponent(id)}/state-history${params}`)
export const createEquipment = (payload) => apiRequest('/devices', { method: 'POST', body: JSON.stringify(payload) })
export const updateEquipment = (id, payload) => apiRequest(`/devices/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) })
export const changeEquipmentState = (id, newState) => apiRequest(`/devices/${encodeURIComponent(id)}/state`, {
  method: 'PATCH',
  body: JSON.stringify({ newState }),
})
export const getDeviceCategories = (params = '') => apiRequest(`/categories${params}`)
export const getDeviceCategoryById = (id) => apiRequest(`/categories/${encodeURIComponent(id)}`)
export const createDeviceCategory = (payload) => apiRequest('/categories', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const updateDeviceCategory = (id, payload) => apiRequest(`/categories/${encodeURIComponent(id)}`, {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
export const deleteDeviceCategory = (id) => apiRequest(`/categories/${encodeURIComponent(id)}`, {
  method: 'DELETE',
})
export const getDeviceSources = (params = '') => apiRequest(`/devices/sources${params}`)
export const getDeviceSourceById = (id) => apiRequest(`/devices/sources/${encodeURIComponent(id)}`)
export const createDeviceSource = (payload) => apiRequest('/devices/sources', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const updateDeviceSource = (id, payload) => apiRequest(`/devices/sources/${encodeURIComponent(id)}`, {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
export const deleteDeviceSource = (id) => apiRequest(`/devices/sources/${encodeURIComponent(id)}`, {
  method: 'DELETE',
})
