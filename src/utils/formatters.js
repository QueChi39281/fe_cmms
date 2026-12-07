export function formatDate(value, locale = 'vi-VN') {
  if (!value) return '—'
  if (value === 'Missing') return 'Chưa cập nhật'

  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)

  const dateParts = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date)
  const datePart = (type) => dateParts.find((part) => part.type === type)?.value ?? ''
  const dateText = `${datePart('day')}/${datePart('month')}/${datePart('year')}`
  const hasTime = value instanceof Date
    || typeof value === 'number'
    || /[T ]\d{2}:\d{2}/.test(String(value))

  if (!hasTime) return dateText

  const timeParts = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const timePart = (type) => timeParts.find((part) => part.type === type)?.value ?? ''
  return `${timePart('hour')}:${timePart('minute')}:${timePart('second')} ${dateText}`
}

export function formatNumber(value, locale = 'vi-VN') {
  return new Intl.NumberFormat(locale).format(value)
}
