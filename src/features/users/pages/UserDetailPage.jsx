import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Save } from 'lucide-react'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import EmployeeHistoryPanel from '../../workforce/components/EmployeeHistoryPanel.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { useAuth } from '../../../hooks/useAuth.js'
import { updateUser } from '../../../services/api/users.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import { formatDate } from '../../../utils/formatters.js'

const roleLabels = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Người dùng thiết bị',
  TECHNICIAN: 'Kỹ thuật viên',
}

function dateForInput(value) {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`
}

export default function UserDetailPage({ role }) {
  const { userId } = useParams()
  const { user: currentUser, setUser } = useAuth()
  const [editing, setEditing] = useState(false)
  const [historyVisible, setHistoryVisible] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const { data: user, loading, error, reload } = useApi(`/users/${encodeURIComponent(userId)}`)
  const isOwnAccount = Number(currentUser?.id) === Number(user?.id)

  async function handleUpdate(event) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setSubmitting(true)
    try {
      const updatedUser = await updateUser(user.id, {
        fullname: String(formData.get('fullname')).trim(),
        phone: String(formData.get('phone')).trim(),
        dob: formData.get('dob'),
      })
      if (isOwnAccount) {
        localStorage.setItem('user', JSON.stringify(updatedUser))
        setUser(updatedUser)
      }
      setEditing(false)
      notifyToast('success', 'Đã cập nhật thông tin tài khoản.')
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <section className="resource-page"><p className="api-table-state">Đang tải thông tin người dùng...</p></section>
  if (error) {
    return (
      <section className="resource-page">
        <div className="api-feedback api-feedback--error" role="status">Không thể tải thông tin người dùng.</div>
        <button className="button button--secondary" onClick={reload} type="button">Thử tải lại</button>
      </section>
    )
  }
  if (!user) return <section className="resource-page"><p className="api-table-state">Không tìm thấy người dùng.</p></section>

  const details = [
    ['Tên đăng nhập', user.username],
    ['Họ và tên', user.fullname === 'No name' ? 'Chưa cập nhật' : user.fullname],
    ['Email', user.email],
    ['Vai trò', roleLabels[user.role?.code] ?? user.role?.name],
    ['Trạng thái', user.isActive ? 'Đang hoạt động' : 'Đã vô hiệu hóa'],
    ['Ngày sinh', formatDate(user.dob)],
    ['Số điện thoại', user.phone === 'Missing' ? 'Chưa cập nhật' : user.phone],
    ['Ngày tạo tài khoản', formatDate(user.createdAt)],
    ['Cập nhật lần cuối', formatDate(user.updatedAt)],
  ]
  const backPath = `/${role.id}/${role.id === 'admin' ? 'users' : role.id === 'technician' ? 'work-orders' : 'requests'}`
  const backLabel = role.id === 'admin' ? 'Quay lại danh sách người dùng' : 'Quay lại'

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><h1>{user.username}</h1><p className="page-description">Thông tin tài khoản đầy đủ. Chỉ một số trường có thể chỉnh sửa.</p></div>
        <div className="row-actions">
          {isOwnAccount && <button className="button button--primary" onClick={() => setEditing((value) => !value)} type="button">{editing ? 'Đóng chỉnh sửa' : 'Chỉnh sửa thông tin'}</button>}
          {role.id === 'admin' && <button className="button button--secondary" onClick={() => setHistoryVisible((visible) => !visible)} type="button">{historyVisible ? 'Ẩn lịch sử công tác' : 'Lịch sử công tác'}</button>}
          <Link className="button button--secondary" to={backPath}>{backLabel}</Link>
        </div>
      </div>
      {editing && isOwnAccount && (
        <form className="api-form" onSubmit={handleUpdate}>
          <h2>Cập nhật thông tin cá nhân</h2>
          <label><FieldTitle>Tên đăng nhập</FieldTitle><input disabled readOnly value={user.username} /></label>
          <label><FieldTitle>Email</FieldTitle><input disabled readOnly value={user.email} /></label>
          <label><FieldTitle required>Họ và tên</FieldTitle><input defaultValue={user.fullname} name="fullname" required /></label>
          <label><FieldTitle required>Số điện thoại</FieldTitle><input defaultValue={user.phone === 'Missing' ? '' : user.phone} name="phone" required /></label>
          <label><FieldTitle required>Ngày sinh</FieldTitle><input defaultValue={dateForInput(user.dob)} name="dob" required type="date" /></label>
          <p className="page-description api-form__wide">Tên đăng nhập, email, vai trò và trạng thái chỉ xem, không chỉnh sửa được.</p>
          <div className="api-form__actions">
            <button className="button button--primary" disabled={submitting} type="submit"><Save size={14} />{submitting ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
            <button className="button button--secondary" disabled={submitting} onClick={() => setEditing(false)} type="button">Hủy</button>
          </div>
        </form>
      )}
      <section className="panel">
        <div className="panel__header"><div><h2>Thông tin tài khoản</h2><p>Thông tin được lấy trực tiếp từ user service.</p></div></div>
        <dl className="detail-grid user-detail-grid">
          {details.map(([label, value]) => (
            <div className="detail-field" key={label}>
              <dt>{label}</dt>
              <dd>{value || '—'}</dd>
            </div>
          ))}
        </dl>
      </section>
      {role.id === 'admin' && historyVisible && (
        <EmployeeHistoryPanel
          description={`Lịch sử công tác của ${user.fullname || user.username}.`}
          key={user.id}
          user={user}
        />
      )}
    </section>
  )
}
