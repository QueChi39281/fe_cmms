import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarCheck2, Clock3, Cpu, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import FieldTitle from '../../../components/forms/FieldTitle.jsx'
import { useAuth } from '../../../hooks/useAuth.js'
import { login } from '../../../services/api/auth.js'
import { notifyRequestError } from '../../../services/feedback/toast.js'
import logo from '../../../assets/logo.png'
import './HomePage.css'

const initialValues = { username: '', password: '' }
const rememberedUsernameKey = 'cmms-remembered-username'

export default function HomePage() {
  const [values, setValues] = useState(() => ({
    ...initialValues,
    username: localStorage.getItem(rememberedUsernameKey) ?? '',
  }))
  const [rememberLogin, setRememberLogin] = useState(() => localStorage.getItem(rememberedUsernameKey) !== null)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()
  const { signIn } = useAuth()

  function updateField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    try {
      const result = await login(values)
      const roleId = {
        ADMIN: 'admin',
        MANAGER: 'manager',
        EMPLOYEE: 'equipment-user',
        TECHNICIAN: 'technician',
      }[result.user?.role?.code]
      if (!roleId) throw new Error('Tài khoản chưa được gán vai trò hợp lệ.')
      if (rememberLogin) localStorage.setItem(rememberedUsernameKey, values.username.trim())
      else localStorage.removeItem(rememberedUsernameKey)
      signIn(result)
      navigate(`/${roleId}/dashboard`)
    } catch (error) {
      notifyRequestError(error)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="welcome-page">
      <section className="welcome-story" aria-labelledby="welcome-title">
        <header className="welcome-brand">
          <img alt="" className="welcome-brand__logo" src={logo} />
          <span>CMMS Bảo Trì</span>
        </header>

        <div className="welcome-copy">
          <p className="welcome-eyebrow"><span /> NỀN TẢNG QUẢN LÝ BẢO TRÌ</p>
          <h1 id="welcome-title">Thiết bị ổn định.<br /><span>Công việc</span> liền mạch.</h1>
          <p className="welcome-description">Một nơi để theo dõi thiết bị, tiếp nhận yêu cầu sửa chữa và đưa mọi lịch bảo trì đi đúng nhịp.</p>

          <div className="welcome-visual" aria-label="Tổng quan tình trạng thiết bị">
            <div className="visual-topline"><span>TRẠNG THÁI VẬN HÀNH</span><span className="live-indicator"><i /> ĐANG THEO DÕI</span></div>
            <div className="visual-content">
              <div className="visual-score"><div className="visual-ring"><span>96<small>%</small></span></div><div><strong>Thiết bị sẵn sàng</strong><span>Hệ thống vận hành ổn định</span></div></div>
              <div className="visual-equipment">
                <div><span className="equipment-glyph equipment-glyph--blue"><Cpu size={14} /></span><span><strong>Thiết bị hoạt động</strong><small>248 thiết bị</small></span><i className="equipment-status equipment-status--green" /></div>
                <div><span className="equipment-glyph equipment-glyph--gold"><Clock3 size={14} /></span><span><strong>Yêu cầu sửa chữa</strong><small>Được theo dõi tập trung</small></span><i className="equipment-status equipment-status--gold" /></div>
                <div><span className="equipment-glyph equipment-glyph--mint"><CalendarCheck2 size={14} /></span><span><strong>Lịch bảo trì</strong><small>Chủ động, đúng thời điểm</small></span><i className="equipment-status equipment-status--green" /></div>
              </div>
            </div>
            <div className="visual-footer"><span>THEO DÕI</span><b /> <span>TIẾP NHẬN</span><b /> <span>HOÀN TẤT</span></div>
          </div>
        </div>

        <footer className="welcome-footer"><span>CMMS BẢO TRÌ</span><span>QUẢN LÝ BẢO TRÌ, ĐƠN GIẢN HƠN</span></footer>
      </section>

      <section className="auth-side" aria-label="Tài khoản CMMS Bảo Trì">
        <div className="auth-card">
          <div className="auth-heading">
            <p className="auth-kicker">CHÀO MỪNG TRỞ LẠI</p>
            <h2>Đăng nhập</h2>
            <p>Đăng nhập để tiếp tục đến không gian làm việc của bạn.</p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="form-field">
              <FieldTitle required>Tên đăng nhập</FieldTitle>
              <input autoComplete="username" name="username" onChange={updateField} placeholder="ten.dang.nhap" required value={values.username} />
            </label>
            <label className="form-field">
              <FieldTitle required>Mật khẩu</FieldTitle>
              <span className="password-input-wrap">
                <input autoComplete="current-password" name="password" onChange={updateField} placeholder="Nhập mật khẩu" required type={showPassword ? 'text' : 'password'} value={values.password} />
                <button
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-pressed={showPassword}
                  className="password-visibility"
                  onClick={() => setShowPassword((visible) => !visible)}
                  type="button"
                >
                  {showPassword ? <EyeOff aria-hidden="true" size={17} /> : <Eye aria-hidden="true" size={17} />}
                </button>
              </span>
            </label>
            <div className="auth-options">
              <label className="remember-option">
                <input
                  checked={rememberLogin}
                  onChange={(event) => {
                    setRememberLogin(event.target.checked)
                    if (!event.target.checked) localStorage.removeItem(rememberedUsernameKey)
                  }}
                  type="checkbox"
                />
                Ghi nhớ tên đăng nhập
              </label>
            </div>
            <button className="auth-submit" disabled={submitting} type="submit">
              {submitting ? 'Đang xử lý...' : 'Đăng nhập'}
            </button>
          </form>

          <div className="auth-secure"><ShieldCheck aria-hidden="true" size={15} /> Kết nối bảo mật cho không gian làm việc của bạn</div>
        </div>
        <p className="auth-copyright">© 2026 CMMS Bảo Trì · Quản lý vận hành thiết bị</p>
      </section>
    </main>
  )
}
