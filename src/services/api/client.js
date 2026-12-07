const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'
export const getApiUrl = (path) => `${API_BASE_URL}${path}`

function createApiError(message) {
  const error = new Error(message)
  error.isApiError = true
  return error
}

function getLocalizedError(status, message) {
  const messages = Array.isArray(message) ? message : [message]
  const first = messages.find((item) => typeof item === 'string') ?? ''
  if (/[ăâđêôơưà-ỹ]/i.test(first)) return messages.join(', ')
  if (status === 400) return 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại các trường đã nhập.'
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.'
  if (status === 404) return 'Không tìm thấy dữ liệu được yêu cầu.'
  if (status === 409) return 'Thao tác không thể thực hiện do dữ liệu đang ở trạng thái không phù hợp.'
  if (status === 422) return 'Dữ liệu gửi lên không thể xử lý. Vui lòng kiểm tra lại.'
  if (status === 502 || status === 503 || status === 504) return 'Dịch vụ hiện không phản hồi. Vui lòng thử lại sau.'
  if (status >= 500) return 'Đã xảy ra lỗi máy chủ. Vui lòng thử lại sau.'
  return 'Yêu cầu không thành công. Vui lòng thử lại.'
}

let refreshPromise = null

function clearAuthentication() {
  localStorage.removeItem('accessToken')
  localStorage.removeItem('refreshToken')
  localStorage.removeItem('user')
  window.dispatchEvent(new Event('cmms:unauthorized'))
}

async function refreshAccessToken() {
  const refreshToken = localStorage.getItem('refreshToken')
  if (!refreshToken) return null
  if (!refreshPromise) {
    refreshPromise = fetch(getApiUrl('/auth/refresh-token'), {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (response) => {
        let result
        try {
          result = response.status === 204 ? null : await response.json()
        } catch {
          throw createApiError('Phản hồi làm mới phiên đăng nhập không đúng định dạng.')
        }
        if (!response.ok) {
          throw createApiError(getLocalizedError(response.status, result?.data?.message ?? result?.message))
        }
        const data = result?.success === true && Object.hasOwn(result, 'data') ? result.data : result
        if (typeof data?.accessToken !== 'string' || !data.accessToken) {
          throw createApiError('Máy chủ không trả về access token mới.')
        }
        localStorage.setItem('accessToken', data.accessToken)
        if (typeof data.refreshToken === 'string' && data.refreshToken) {
          localStorage.setItem('refreshToken', data.refreshToken)
        }
        return data.accessToken
      })
      .catch((error) => {
        if (error?.isApiError) throw error
        throw createApiError('Không thể làm mới phiên đăng nhập. Vui lòng đăng nhập lại.')
      })
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

export async function apiRequest(path, options = {}) {
  async function sendRequest(token) {
    const headers = new Headers(options.headers)
    headers.set('Accept', 'application/json')
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json')
    }
    if (token) headers.set('Authorization', `Bearer ${token}`)

    try {
      return await fetch(getApiUrl(path), { ...options, headers })
    } catch {
      throw createApiError('Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối và thử lại.')
    }
  }

  const isAuthAction = ['/auth/login', '/auth/refresh-token', '/auth/change-password']
    .includes(path.split('?')[0])
  let token = localStorage.getItem('accessToken')
  let response = await sendRequest(token)
  if (response.status === 401 && token && !isAuthAction) {
    try {
      token = await refreshAccessToken()
    } catch (refreshError) {
      clearAuthentication()
      throw refreshError
    }
    if (token) response = await sendRequest(token)
  }

  let result
  try {
    result = response.status === 204 ? null : await response.json()
  } catch {
    throw createApiError('Phản hồi từ máy chủ không đúng định dạng.')
  }

  if (!response.ok) {
    const message = result?.data?.message ?? result?.message
    if (response.status === 401 && !isAuthAction) clearAuthentication()
    throw createApiError(getLocalizedError(response.status, message))
  }

  return result?.success === true && Object.hasOwn(result, 'data') ? result.data : result
}
