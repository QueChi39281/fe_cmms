import { useState } from 'react'
import { Eye, EyeOff, Pencil, Save, X } from 'lucide-react'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import { useApi } from '../../../hooks/useApi.js'
import { useAuth } from '../../../hooks/useAuth.js'
import { changePassword } from '../../../services/api/auth.js'
import { updateUser } from '../../../services/api/users.js'
import { notifyRequestError, notifyToast } from '../../../services/feedback/toast.js'
import EmployeeHistoryPanel from '../../workforce/components/EmployeeHistoryPanel.jsx'

const roleLabels = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Người dùng thiết bị',
  TECHNICIAN: 'Kỹ thuật viên',
}

function dateForInput(value) {
  if (!value || value === 'Missing') return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function profileValuesFor(user) {
  return {
    fullname: user?.fullname === 'No name' ? '' : user?.fullname ?? '',
    phone: user?.phone === 'Missing' ? '' : user?.phone ?? '',
    dob: dateForInput(user?.dob),
  }
}

export default function SettingsPage({ role }) {
  const { setUser } = useAuth()
  const { data: user, loading, error, reload } = useApi('/auth/me')
  const [profileValues, setProfileValues] = useState(null)
  const [profileEditing, setProfileEditing] = useState(false)
  const [profileSubmitting, setProfileSubmitting] = useState(false)
  const [passwordSubmitting, setPasswordSubmitting] = useState(false)
  const [visiblePasswords, setVisiblePasswords] = useState({})

  function updateProfileField(event) {
    const { name, value } = event.target
    setProfileValues((current) => ({ ...profileValuesFor(user), ...current, [name]: value }))
  }

  function cancelProfileEdit() {
    setProfileValues(null)
    setProfileEditing(false)
  }

  function beginProfileEdit() {
    setProfileValues(currentProfileValues)
    setProfileEditing(true)
  }

  function togglePasswordVisibility(field) {
    setVisiblePasswords((current) => ({ ...current, [field]: !current[field] }))
  }

  async function handleProfileSubmit(event) {
    event.preventDefault()
    if (!profileEditing || !user) return
    const values = profileValues ?? profileValuesFor(user)
    setProfileSubmitting(true)
    try {
      const updatedUser = await updateUser(user.id, {
        fullname: values.fullname.trim(),
        phone: values.phone.trim(),
        dob: values.dob,
      })
      localStorage.setItem('user', JSON.stringify(updatedUser))
      setUser(updatedUser)
      setProfileValues(profileValuesFor(updatedUser))
      setProfileEditing(false)
      notifyToast('success', 'Đã cập nhật thông tin cá nhân.')
      reload()
    } catch (requestError) {
      notifyRequestError(requestError)
    } finally {
      setProfileSubmitting(false)
    }
  }

  const currentProfileValues = profileValues ?? profileValuesFor(user)
  const profileFields = user ? (
    <>
      <label>Tên đăng nhập<input disabled readOnly value={user.username} /></label>
      <label>Email<input disabled readOnly value={user.email} /></label>
      <label>Vai trò<input disabled readOnly value={roleLabels[user.role?.code] ?? user.role?.name ?? role.label} /></label>
      <label><FieldTitle required>Họ và tên</FieldTitle><input disabled={!profileEditing || profileSubmitting} maxLength="100" name="fullname" onChange={updateProfileField} required value={currentProfileValues.fullname} /></label>
      <label><FieldTitle required>Số điện thoại</FieldTitle><input disabled={!profileEditing || profileSubmitting} name="phone" onChange={updateProfileField} required value={currentProfileValues.phone} /></label>
      <label><FieldTitle required>Ngày sinh</FieldTitle><input disabled={!profileEditing || profileSubmitting} name="dob" onChange={updateProfileField} required type="date" value={currentProfileValues.dob} /></label>
    </>
  ) : null

  async function handleSubmit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(event.currentTarget)
    if (formData.get('newPassword') !== formData.get('confirmPassword')) {
      notifyToast('error', 'Mật khẩu mới nhập lại không khớp.')
      return
    }

    setPasswordSubmitting(true)
    try {
      await changePassword({
        currentPassword: formData.get('currentPassword'),
        newPassword: formData.get('newPassword'),
      })
      form.reset()
      setVisiblePasswords({})
      notifyToast('success', 'Đã đổi mật khẩu.')
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setPasswordSubmitting(false)
    }
  }

  return (
    <section className="resource-page">
      <div className="page-heading">
        <div><h1>Cài đặt cá nhân</h1><p className="page-description">Cập nhật hồ sơ và thông tin bảo mật của tài khoản CMMS.</p></div>
      </div>
      {loading && <p className="api-table-state">Đang tải hồ sơ tài khoản...</p>}
      {error && (
        <div className="api-feedback api-feedback--error" role="status">
          <span>Không thể tải hồ sơ tài khoản.</span>
          <button className="button button--secondary" onClick={reload} type="button">Thử lại</button>
        </div>
      )}
      {user && (
        <div className="api-form settings-profile-form">
          <h2>Thông tin cá nhân</h2>
          {profileEditing ? (
            <form className="settings-profile-form__edit" onSubmit={handleProfileSubmit}>
              {profileFields}
              <div className="api-form__actions">
                <button className="button button--primary" disabled={profileSubmitting} type="submit">
                  <Save size={14} />{profileSubmitting ? 'Đang lưu...' : 'Lưu'}
                </button>
                <button className="button button--secondary" disabled={profileSubmitting} onClick={cancelProfileEdit} type="button">
                  <X size={14} />Hủy
                </button>
              </div>
            </form>
          ) : (
            <>
              {profileFields}
              <div className="api-form__actions">
                <button className="button button--primary" onClick={beginProfileEdit} type="button">
                  <Pencil size={14} />Chỉnh sửa
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {user && <EmployeeHistoryPanel currentUserOnly description="Lịch sử công tác của tài khoản hiện tại." user={user} />}
      <form className="api-form" onSubmit={handleSubmit}>
        <h2>Đổi mật khẩu</h2>
        <label className="api-form__wide"><FieldTitle required>Mật khẩu hiện tại</FieldTitle>
          <span className="password-input-wrap">
            <input autoComplete="current-password" name="currentPassword" required type={visiblePasswords.currentPassword ? 'text' : 'password'} />
            <button aria-label={visiblePasswords.currentPassword ? 'Ẩn mật khẩu hiện tại' : 'Hiện mật khẩu hiện tại'} aria-pressed={Boolean(visiblePasswords.currentPassword)} className="password-visibility" onClick={() => togglePasswordVisibility('currentPassword')} type="button">
              {visiblePasswords.currentPassword ? <EyeOff aria-hidden="true" size={17} /> : <Eye aria-hidden="true" size={17} />}
            </button>
          </span>
        </label>
        <label><FieldTitle required>Mật khẩu mới</FieldTitle>
          <span className="password-input-wrap">
            <input autoComplete="new-password" maxLength="72" minLength="8" name="newPassword" required type={visiblePasswords.newPassword ? 'text' : 'password'} />
            <button aria-label={visiblePasswords.newPassword ? 'Ẩn mật khẩu mới' : 'Hiện mật khẩu mới'} aria-pressed={Boolean(visiblePasswords.newPassword)} className="password-visibility" onClick={() => togglePasswordVisibility('newPassword')} type="button">
              {visiblePasswords.newPassword ? <EyeOff aria-hidden="true" size={17} /> : <Eye aria-hidden="true" size={17} />}
            </button>
          </span>
        </label>
        <label><FieldTitle required>Nhập lại mật khẩu mới</FieldTitle>
          <span className="password-input-wrap">
            <input autoComplete="new-password" maxLength="72" minLength="8" name="confirmPassword" required type={visiblePasswords.confirmPassword ? 'text' : 'password'} />
            <button aria-label={visiblePasswords.confirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'} aria-pressed={Boolean(visiblePasswords.confirmPassword)} className="password-visibility" onClick={() => togglePasswordVisibility('confirmPassword')} type="button">
              {visiblePasswords.confirmPassword ? <EyeOff aria-hidden="true" size={17} /> : <Eye aria-hidden="true" size={17} />}
            </button>
          </span>
        </label>
        <div className="api-form__actions"><button className="button button--primary" disabled={passwordSubmitting} type="submit">{passwordSubmitting ? 'Đang lưu...' : 'Cập nhật mật khẩu'}</button></div>
      </form>
    </section>
  )
}
