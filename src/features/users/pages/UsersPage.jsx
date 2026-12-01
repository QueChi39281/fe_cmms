import { useState } from 'react'
import { Plus } from 'lucide-react'
import ApiTable from '../../../components/data-display/ApiTable.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { createUser, updateUserRole } from '../../../services/api/users.js'

const roleLabels = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Người dùng thiết bị',
  TECHNICIAN: 'Kỹ thuật viên',
}

export default function UsersPage({ role }) {
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const { data, loading, error, reload } = useApi('/users?page=1&limit=100')
  const rows = data?.items ?? []

  async function handleRoleChange(user, roleCode) {
    setFeedback(null)
    try {
      await updateUserRole(user.id, roleCode)
      setFeedback({ type: 'success', text: `Đã cập nhật vai trò cho ${user.fullname}.` })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    }
  }

  async function handleCreate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setSubmitting(true)
    setFeedback(null)
    try {
      await createUser({
        username: String(formData.get('username')).trim(),
        password: formData.get('password'),
        email: String(formData.get('email')).trim(),
        roleCode: formData.get('roleCode'),
        fullname: String(formData.get('fullname')).trim(),
        dob: formData.get('dob'),
        phone: String(formData.get('phone')).trim(),
      })
      event.currentTarget.reset()
      setShowForm(false)
      setFeedback({ type: 'success', text: 'Đã tạo tài khoản người dùng.' })
      reload()
    } catch (requestError) {
      setFeedback({ type: 'error', text: requestError.message })
    } finally {
      setSubmitting(false)
    }
  }

  const columns = [
    { key: 'id', label: 'ID', render: (user) => <strong>#{user.id}</strong> },
    { key: 'fullname', label: 'Họ và tên' },
    { key: 'username', label: 'Tên đăng nhập' },
    { key: 'email', label: 'Email' },
    { key: 'role', label: 'Vai trò', render: (user) => roleLabels[user.role?.code] ?? user.role?.name ?? '—' },
    { key: 'isActive', label: 'Trạng thái', render: (user) => <span className={`status-label ${user.isActive ? 'status-label--green' : ''}`}>{user.isActive ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}</span> },
  ]

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><p className="eyebrow">{role.label}</p><h1>Người dùng</h1><p className="page-description">Quản lý tài khoản và vai trò được cấp trong hệ thống.</p></div>
        <button className="button button--primary" onClick={() => setShowForm((visible) => !visible)} type="button"><Plus size={16} /> Tạo người dùng</button>
      </div>
      {showForm && (
        <form className="api-form" onSubmit={handleCreate}>
          <h2>Tạo tài khoản</h2>
          <label>Họ và tên<input autoComplete="name" name="fullname" required /></label>
          <label>Tên đăng nhập<input autoComplete="username" minLength="3" maxLength="32" name="username" required /></label>
          <label>Email<input autoComplete="email" name="email" required type="email" /></label>
          <label>Mật khẩu<input autoComplete="new-password" minLength="8" maxLength="72" name="password" required type="password" /></label>
          <label>Vai trò<select defaultValue="EMPLOYEE" name="roleCode"><option value="EMPLOYEE">Người dùng thiết bị</option><option value="TECHNICIAN">Kỹ thuật viên</option><option value="MANAGER">Quản lý</option><option value="ADMIN">Quản trị viên</option></select></label>
          <label>Ngày sinh<input name="dob" required type="date" /></label>
          <label>Số điện thoại<input autoComplete="tel" name="phone" required /></label>
          <div className="api-form__actions"><button className="button button--primary" disabled={submitting} type="submit">{submitting ? 'Đang tạo...' : 'Tạo người dùng'}</button><button className="button button--secondary" onClick={() => setShowForm(false)} type="button">Hủy</button></div>
        </form>
      )}
      {feedback && <div className={`api-feedback api-feedback--${feedback.type}`} role="status">{feedback.text}</div>}
      <ApiTable
        actions={role.id === 'admin' ? (user) => (
          <select
            aria-label={`Vai trò của ${user.fullname}`}
            className="inline-select"
            onChange={(event) => handleRoleChange(user, event.target.value)}
            value={user.role?.code}
          >
            {Object.entries(roleLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        ) : null}
        columns={columns}
        error={error}
        loading={loading}
        onRetry={reload}
        rows={rows}
      />
    </section>
  )
}
