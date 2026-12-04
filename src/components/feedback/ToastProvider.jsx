import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import './ToastProvider.css'

const TOAST_DURATION = 5000

function ToastItem({ toast, onDismiss }) {
  const [progress, setProgress] = useState(100)
  const [paused, setPaused] = useState(false)
  const remainingTime = useRef(TOAST_DURATION)
  const timer = useRef(null)
  const progressTimer = useRef(null)
  const startedAt = useRef(0)

  const startTimer = useCallback(() => {
    if (timer.current !== null || remainingTime.current <= 0) return
    setPaused(false)
    startedAt.current = Date.now()
    timer.current = window.setTimeout(() => {
      timer.current = null
      if (progressTimer.current !== null) {
        window.clearInterval(progressTimer.current)
        progressTimer.current = null
      }
      setProgress(0)
      onDismiss(toast.id)
    }, remainingTime.current)
    progressTimer.current = window.setInterval(() => {
      const elapsed = Date.now() - startedAt.current
      setProgress(Math.max(0, ((remainingTime.current - elapsed) / TOAST_DURATION) * 100))
    }, 100)
  }, [onDismiss, toast.id])

  const pauseTimer = useCallback(() => {
    if (timer.current === null) return
    window.clearTimeout(timer.current)
    window.clearInterval(progressTimer.current)
    timer.current = null
    progressTimer.current = null
    remainingTime.current = Math.max(0, remainingTime.current - (Date.now() - startedAt.current))
    setProgress((remainingTime.current / TOAST_DURATION) * 100)
    setPaused(true)
  }, [])

  useEffect(() => {
    startTimer()
    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current)
        timer.current = null
      }
      if (progressTimer.current !== null) {
        window.clearInterval(progressTimer.current)
        progressTimer.current = null
      }
    }
  }, [startTimer])

  const Icon = toast.type === 'success' ? CheckCircle2 : AlertCircle
  const close = () => onDismiss(toast.id)

  return (
    <article
      aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
      className={`toast toast--${toast.type}`}
      onClick={close}
      onMouseEnter={pauseTimer}
      onMouseLeave={startTimer}
      onTouchCancel={startTimer}
      onTouchEnd={close}
      onTouchStart={pauseTimer}
      role={toast.type === 'error' ? 'alert' : 'status'}
    >
      <Icon aria-hidden="true" className="toast__icon" size={19} />
      <p className="toast__message">{toast.message}</p>
      <button
        aria-label="Đóng thông báo"
        className="toast__close"
        onClick={(event) => {
          event.stopPropagation()
          close()
        }}
        type="button"
      >
        <X aria-hidden="true" size={16} />
      </button>
      <div aria-hidden="true" className="toast__progress">
        <span
          className={`toast__progress-bar${paused ? ' toast__progress-bar--paused' : ''}`}
          style={{ width: `${progress}%` }}
        />
      </div>
    </article>
  )
}

export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(0)
  const recentToasts = useRef(new Map())

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  useEffect(() => {
    function handleToast(event) {
      const { type, message } = event.detail ?? {}
      if (!['success', 'error'].includes(type) || !message) return
      const now = Date.now()
      const key = `${type}:${message}`
      const lastShown = recentToasts.current.get(key)
      if (lastShown && now - lastShown < 1500) return
      recentToasts.current.set(key, now)
      for (const [recentKey, timestamp] of recentToasts.current) {
        if (now - timestamp >= 5000) recentToasts.current.delete(recentKey)
      }

      setToasts((current) => {
        if (current.some((toast) => toast.type === type && toast.message === message)) return current
        return [
          ...current.slice(-4),
          { id: nextId.current++, type, message },
        ]
      })
    }

    window.addEventListener('cmms:toast', handleToast)
    return () => window.removeEventListener('cmms:toast', handleToast)
  }, [])

  return (
    <>
      {children}
      <div aria-label="Thông báo" className="toast-region">
        {toasts.map((toast) => <ToastItem key={toast.id} onDismiss={dismiss} toast={toast} />)}
      </div>
    </>
  )
}
