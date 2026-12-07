import { apiRequest } from './client.js'

function withQuery(path, params = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
  })
  const search = query.toString()
  return search ? `${path}?${search}` : path
}

function jsonBody(method, body) {
  return { method, body: JSON.stringify(body) }
}

export const getWorkforceEmployees = (params = {}) => apiRequest(withQuery('/employees', params))
export const getCurrentEmployee = (userId) => apiRequest(`/employees/current/${encodeURIComponent(userId)}`)
export const createEmployee = (body) => apiRequest('/employees', jsonBody('POST', body))
export const endEmployeeTenure = (id, body) => apiRequest(`/employees/${encodeURIComponent(id)}`, jsonBody('DELETE', body))

export const getEmployeeHistory = (params = {}) => apiRequest(withQuery('/employees/history', params))

export const getDepartments = (params = {}) => apiRequest(withQuery('/departments', params))
export const createDepartment = (body) => apiRequest('/departments', jsonBody('POST', body))

export const getExpertises = (params = {}) => apiRequest(withQuery('/expertises', params))
export const getExpertiseById = (id) => apiRequest(`/expertises/${encodeURIComponent(id)}`)
export const getAssignedExpertises = (userId) => apiRequest(`/expertises/assigned/${encodeURIComponent(userId)}`)
export const createExpertise = (body) => apiRequest('/expertises', jsonBody('POST', body))
export const assignExpertise = (body) => apiRequest('/expertises/assign', jsonBody('POST', body))
export const unassignExpertise = (body) => apiRequest('/expertises', jsonBody('DELETE', body))
