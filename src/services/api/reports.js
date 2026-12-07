import { apiRequest } from './client.js'

export const getReportOverview = () => apiRequest('/reports/overview')
export const getRequestsByStatus = () => apiRequest('/reports/requests/by-status')
export const getRequestsByMonth = (year) => apiRequest(`/reports/requests/by-month?year=${year}`)
export const getRequestsByEquipmentType = () => apiRequest('/reports/requests/by-equipment-type')
export const getTopFaultyEquipment = (limit = 10) => apiRequest(`/reports/top-faulty-equipment?limit=${limit}`)
export const getReportUsers = () => apiRequest('/reports/users')

const withPeriod = (path, from, to) => {
  const params = new URLSearchParams()
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  const query = params.toString()
  return apiRequest(query ? `${path}?${query}` : path)
}

export const getReportJobs = (from, to) => withPeriod('/reports/jobs', from, to)
export const getReportDevices = (from, to) => withPeriod('/reports/devices', from, to)
export const getReportInventory = (from, to) => withPeriod('/reports/inventory', from, to)