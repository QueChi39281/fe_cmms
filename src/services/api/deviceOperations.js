import { apiRequest } from './client.js'

function jsonRequest(path, method, payload) {
  const options = { method }
  if (payload !== undefined) options.body = JSON.stringify(payload)
  return apiRequest(path, options)
}

function resource(path) {
  return {
    list: (query = '') => apiRequest(`${path}${query}`),
    detail: (id) => apiRequest(`${path}/${encodeURIComponent(id)}`),
    create: (payload) => jsonRequest(path, 'POST', payload),
    update: (id, payload) => jsonRequest(`${path}/${encodeURIComponent(id)}`, 'PATCH', payload),
    remove: (id) => jsonRequest(`${path}/${encodeURIComponent(id)}`, 'DELETE'),
  }
}

export const deviceEmployeeAssignmentsApi = {
  ...resource('/devices/employees'),
  returnDevice: (id, payload) => jsonRequest(`/devices/employees/${encodeURIComponent(id)}/return`, 'PATCH', payload),
}

export const assignmentRequestsApi = {
  ...resource('/devices/assign'),
  confirm: (id, payload) => jsonRequest(`/devices/assign/${encodeURIComponent(id)}/confirm`, 'PATCH', payload),
}

export const retrievalRequestsApi = {
  ...resource('/devices/retrieve'),
  confirm: (id) => jsonRequest(`/devices/retrieve/${encodeURIComponent(id)}/confirm`, 'PATCH'),
}

export const handoverRequestsApi = {
  ...resource('/devices/handover'),
  confirm: (id, payload) => jsonRequest(`/devices/handover/${encodeURIComponent(id)}/confirm`, 'PATCH', payload),
}

export const deviceDisposalsApi = {
  list: (query = '') => apiRequest(`/devices/dispose${query}`),
  detail: (id) => apiRequest(`/devices/dispose/${encodeURIComponent(id)}`),
  create: (payload) => jsonRequest('/devices/dispose', 'POST', payload),
}

export const requestDeviceImageUpload = (deviceId, payload) => jsonRequest(
  `/devices/${encodeURIComponent(deviceId)}/images/upload-url`,
  'POST',
  payload,
)

export async function uploadDeviceImage(ticket, file) {
  if (!ticket?.uploadUrl || !ticket?.method || !ticket?.headers) {
    throw new Error('Phản hồi upload-url thiếu uploadUrl, method hoặc headers.')
  }

  let response
  try {
    response = await fetch(ticket.uploadUrl, {
      method: ticket.method,
      headers: ticket.headers,
      body: file,
    })
  } catch {
    throw new Error('Không thể tải ảnh lên kho lưu trữ. Vui lòng kiểm tra kết nối và thử lại.')
  }

  if (!response.ok) {
    throw new Error(`Tải ảnh lên kho lưu trữ thất bại (HTTP ${response.status}).`)
  }
}

export const confirmDeviceImageUpload = (deviceId, imageId) => jsonRequest(
  `/devices/${encodeURIComponent(deviceId)}/images/${encodeURIComponent(imageId)}/confirm`,
  'POST',
)

export const deleteDeviceImage = (deviceId, imageId) => jsonRequest(
  `/devices/${encodeURIComponent(deviceId)}/images/${encodeURIComponent(imageId)}`,
  'DELETE',
)
