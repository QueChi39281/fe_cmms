import { apiRequest } from './client.js'

export const getEmployeeById = (id) => apiRequest(`/employees/${encodeURIComponent(id)}`)
