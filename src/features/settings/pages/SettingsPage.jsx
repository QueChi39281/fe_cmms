import { useState } from 'react'
import { changePassword } from '../../../services/api/auth.js'

export default function SettingsPage({ role }) {
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    if (formData.get('newPassword') !== formData.get('confirmPassword')) {
      setFeedback({ type: 'error', text: 'Mật khẩu mới nhập lại không khớp.' })
      return
    }

    setSubmitting(true)
    setFeedback(null)
    try {
      await changePassword({
        currentPassword: formData.get('currentPassword'),
        newPassword: formData.get('newPassword'),
      })
      event.currentTarget.reset()
      setFeedback({ type: 'success', text: 'Đã đổi mật khẩu.' })
    } catch (error) {
      setFeedback({ type: 'error', text: error.message })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><p className="eyebrow">{role.label}</p><h1>Cài đặt tài khoản</h1><p className="page-description">Cập nhật thông tin bảo mật cho tài khoản CMMS.</p></div>
      </div>
      {feedback && <div className={`api-feedback api-feedback--${feedback.type}`} role="status">{feedback.text}</div>}
      <form className="api-form" onSubmit={handleSubmit}>
        <h2>Đổi mật khẩu</h2>
        <label className="api-form__wide">Mật khẩu hiện tại<input autoComplete="current-password" name="currentPassword" required type="password" /></label>
        <label>Mật khẩu mới<input autoComplete="new-password" minLength="8" maxLength="72" name="newPassword" required type="password" /></label>
        <label>Nhập lại mật khẩu mới<input autoComplete="new-password" minLength="8" maxLength="72" name="confirmPassword" required type="password" /></label>
        <div className="api-form__actions"><button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang lưu...' : 'Cập nhật mật khẩu'}</button></div>
      </form>
    </section>
  )
}
