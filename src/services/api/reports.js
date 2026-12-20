import { apiRequest } from './client.js'

function reportPath(path, query = {}) {
  const params = new URLSearchParams()
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  })
  const search = params.toString()
  return `/reports/${path}${search ? `?${search}` : ''}`
}

export const getUserStats = () => apiRequest('/reports/users/stats')
export const getDeviceStats = (query) => apiRequest(reportPath('devices/stats', query))
export const getTaskStats = (query) => apiRequest(reportPath('tasks/stats', query))
export const getTicketStats = (query) => apiRequest(reportPath('tickets/stats', query))
