export function notifyToast(type, message) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('cmms:toast', {
    detail: { type, message: String(message ?? '') },
  }))
}

export function notifyRequestError(error) {
  notifyToast('error', error?.message || 'Đã xảy ra lỗi. Vui lòng thử lại.')
}
