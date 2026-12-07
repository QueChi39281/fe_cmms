import { apiRequest } from './client.js'

function queryString(params) {
  if (params instanceof URLSearchParams) return params.toString()
  return String(params ?? '').replace(/^\?/, '')
}

function documentPath(id) {
  return `/ai/documents/${encodeURIComponent(id)}`
}

export const getAiDocuments = (params = '') => {
  const query = queryString(params)
  return apiRequest(`/ai/documents${query ? `?${query}` : ''}`)
}

export const getAiDocumentById = (id) => apiRequest(documentPath(id))

export const requestAiDocumentUpload = (payload) => apiRequest('/ai/documents/upload-url', {
  method: 'POST',
  body: JSON.stringify(payload),
})

export async function uploadAiDocumentFile(ticket, file) {
  if (!ticket?.uploadUrl || ticket.method !== 'PUT' || !ticket.headers || typeof ticket.headers !== 'object') {
    throw new Error('Dữ liệu URL tải lên không đầy đủ hoặc không hợp lệ.')
  }

  let url
  try {
    url = new URL(ticket.uploadUrl)
  } catch {
    throw new Error('URL tải lên do máy chủ trả về không hợp lệ.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Giao thức URL tải lên không được hỗ trợ.')
  }

  let response
  try {
    response = await fetch(url, {
      method: ticket.method,
      headers: new Headers(ticket.headers),
      body: file,
      credentials: 'omit',
    })
  } catch {
    throw new Error('Không thể tải file lên kho lưu trữ. Vui lòng kiểm tra kết nối hoặc URL đã hết hạn.')
  }

  if (!response.ok) {
    throw new Error(`Kho lưu trữ từ chối file tải lên (HTTP ${response.status}).`)
  }
}

export const confirmAiDocumentUpload = (id) => apiRequest(`${documentPath(id)}/confirm`, {
  method: 'POST',
})

export const getAiDocumentDownloadUrl = (id, download = true) => {
  const query = new URLSearchParams({ download: String(download) })
  return apiRequest(`${documentPath(id)}/download-url?${query}`)
}

export const deleteAiDocument = (id) => apiRequest(documentPath(id), {
  method: 'DELETE',
})

export const reindexAiDocument = (id) => apiRequest(`${documentPath(id)}/reindex`, {
  method: 'POST',
})

export const reindexAllAiDocuments = () => apiRequest('/ai/documents/reindex', {
  method: 'POST',
  body: JSON.stringify({}),
})

export const diagnoseAiTicket = (payload) => apiRequest('/ai/diagnose', {
  method: 'POST',
  body: JSON.stringify(payload),
})

export const getAiConversations = (params = '') => {
  const query = queryString(params)
  return apiRequest(`/ai/conversations${query ? `?${query}` : ''}`)
}
