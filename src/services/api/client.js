const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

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

export async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('accessToken')
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    })
  } catch {
    throw new Error('Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối và thử lại.')
  }

  const result = response.status === 204 ? null : await response.json()
  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem('accessToken')
      localStorage.removeItem('refreshToken')
      localStorage.removeItem('user')
      window.dispatchEvent(new Event('cmms:unauthorized'))
    }

    const message = result?.data?.message ?? result?.message
    throw new Error(getLocalizedError(response.status, message))
  }

  return result?.success === true && Object.hasOwn(result, 'data') ? result.data : result
}
