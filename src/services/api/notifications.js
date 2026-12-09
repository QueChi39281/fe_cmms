import { apiRequest, getApiUrl, refreshApiAccessToken } from './client.js'

export const getNotifications = (params = '') => apiRequest(`/notifications${params}`)
export const getUnreadNotificationCount = () => apiRequest('/notifications/unread-count')
export const markNotificationRead = (id) => apiRequest(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' })
export const markAllNotificationsRead = () => apiRequest('/notifications/read-all', {
  method: 'PATCH',
  body: JSON.stringify({}),
})

export async function streamNotifications(onEvent, signal, onConnect) {
  let lastEventId = null
  let refreshedAfterUnauthorized = false

  while (!signal?.aborted) {
    const token = localStorage.getItem('accessToken')
    if (!token) throw new Error('Không tìm thấy access token để kết nối thông báo thời gian thực.')

    const headers = new Headers({ Accept: 'text/event-stream', Authorization: `Bearer ${token}` })
    if (lastEventId) headers.set('Last-Event-ID', lastEventId)

    let response
    try {
      response = await fetch(getApiUrl('/notifications/stream'), { headers, signal })
    } catch {
      if (signal?.aborted) return
      throw new Error('Không thể kết nối kênh thông báo thời gian thực.')
    }

    if (response.status === 401 && !refreshedAfterUnauthorized) {
      refreshedAfterUnauthorized = true
      await refreshApiAccessToken()
      continue
    }
    if (!response.ok) {
      let message = ''
      try {
        const result = await response.json()
        message = result?.data?.message ?? result?.message ?? ''
      } catch {
        message = ''
      }
      throw new Error(message || `Không thể mở kênh thông báo (HTTP ${response.status}).`)
    }
    if (!response.body) throw new Error('Trình duyệt không hỗ trợ đọc kênh thông báo thời gian thực.')
    onConnect?.()

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let eventName = ''
    let eventId = ''
    let dataLines = []

    function dispatchEvent() {
      if (eventId) lastEventId = eventId
      if (dataLines.length || eventName) {
        onEvent({ event: eventName || 'message', data: dataLines.join('\n'), id: eventId || lastEventId })
      }
      eventName = ''
      eventId = ''
      dataLines = []
    }

    function processLine(rawLine) {
      const lineWithoutBom = rawLine.startsWith('\uFEFF') ? rawLine.slice(1) : rawLine
      const line = lineWithoutBom.endsWith('\r') ? lineWithoutBom.slice(0, -1) : lineWithoutBom
      if (!line) {
        dispatchEvent()
        return
      }
      if (line.startsWith(':')) return
      const separator = line.indexOf(':')
      const field = separator < 0 ? line : line.slice(0, separator)
      const value = separator < 0 ? '' : line.slice(separator + 1).replace(/^ /, '')
      if (field === 'event') eventName = value
      if (field === 'data') dataLines.push(value)
      if (field === 'id' && !value.includes('\0')) eventId = value
    }

    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        lines.forEach(processLine)
      }
    } catch {
      if (signal?.aborted) return
      throw new Error('Kết nối kênh thông báo thời gian thực đã bị gián đoạn.')
    }

    if (signal?.aborted) return
    buffer += decoder.decode()
    if (buffer) processLine(buffer)
    dispatchEvent()
    throw new Error('Kênh thông báo thời gian thực đã đóng.')
  }
}
