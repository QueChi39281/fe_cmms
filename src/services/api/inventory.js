import { apiRequest } from './client.js'

export const getInventoryItems = (params = '') => apiRequest(`/items${params}`)
export const getInventoryItemById = (id) => apiRequest(`/items/${encodeURIComponent(id)}`)
export const createInventoryItem = (payload) => apiRequest('/items', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const updateInventoryItem = (id, payload) => apiRequest(`/items/${encodeURIComponent(id)}`, {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
export const createInventoryBatch = (payload) => apiRequest('/inventory/batches', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const createInventoryRequirement = (payload) => apiRequest('/inventory/require', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const getInventoryUsageLists = (params = '') => apiRequest(`/inventory/usage${params}`)
export const createInventoryUsageList = (payload) => apiRequest('/inventory/usage', {
  method: 'POST',
  body: JSON.stringify(payload),
})
export const updateInventoryUsageList = (id, payload) => apiRequest(`/inventory/usage/${encodeURIComponent(id)}`, {
  method: 'PATCH',
  body: JSON.stringify(payload),
})
export const blockInventoryUsageList = (id) => apiRequest(`/inventory/usage/${encodeURIComponent(id)}/block`, {
  method: 'POST',
})

export async function uploadInventoryImage(itemId, file) {
  const upload = await apiRequest(`/items/${encodeURIComponent(itemId)}/images/upload-url`, {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    }),
  })
  if (!upload?.uploadUrl || !upload?.method || !upload?.imageId) {
    throw new Error('API tải ảnh chưa trả về đủ uploadUrl, method và imageId để xác nhận ảnh.')
  }
  if (Number.isFinite(upload.maxBytes) && file.size > upload.maxBytes) {
    throw new Error(`Ảnh vượt quá dung lượng tối đa ${Math.floor(upload.maxBytes / 1024 / 1024)} MB.`)
  }

  let uploadUrl
  try {
    uploadUrl = new URL(upload.uploadUrl)
  } catch {
    throw new Error('API tải ảnh trả về URL không hợp lệ.')
  }
  if (uploadUrl.protocol !== 'https:' && uploadUrl.protocol !== 'http:') {
    throw new Error('Giao thức URL tải ảnh không được hỗ trợ.')
  }

  let response
  try {
    response = await fetch(uploadUrl.href, {
      method: upload.method,
      headers: upload.headers ?? {},
      body: file,
      credentials: 'omit',
    })
  } catch {
    throw new Error('Không thể tải ảnh lên kho lưu trữ. Vui lòng kiểm tra kết nối và thử lại.')
  }
  if (!response.ok) {
    throw new Error(`Không thể tải ảnh lên kho lưu trữ (HTTP ${response.status}).`)
  }

  return apiRequest(`/items/${encodeURIComponent(itemId)}/images/${encodeURIComponent(upload.imageId)}/confirm`, {
    method: 'POST',
  })
}

export const deleteInventoryImage = (itemId, imageId) => apiRequest(
  `/items/${encodeURIComponent(itemId)}/images/${encodeURIComponent(imageId)}`,
  { method: 'DELETE' },
)
