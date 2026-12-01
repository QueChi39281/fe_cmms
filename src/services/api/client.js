const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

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

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  })

  const result = response.status === 204 ? null : await response.json()
  if (!response.ok) {
    if (response.status === 401) {
      localStorage.removeItem('accessToken')
      localStorage.removeItem('refreshToken')
      localStorage.removeItem('user')
      window.dispatchEvent(new Event('cmms:unauthorized'))
    }

    const message = result?.data?.message ?? result?.message
    throw new Error(Array.isArray(message) ? message.join(', ') : message || `Yêu cầu thất bại (${response.status})`)
  }

  return result?.success === true && Object.hasOwn(result, 'data') ? result.data : result
}
