import { apiRequest } from './client.js'

export const getEmployees = (params = '') => apiRequest(`/employees${params}`)
export const getEmployeeById = (id) => apiRequest(`/employees/${encodeURIComponent(id)}`)
