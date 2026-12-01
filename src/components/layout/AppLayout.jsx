import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, CircleHelp, LogOut, Menu } from 'lucide-react'
import { navigationByRole, roles } from '../../config/navigation.js'
import { useAuth } from '../../hooks/useAuth.js'
import './AppLayout.css'

export default function AppLayout({ role }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { user, signOut } = useAuth()
  const links = navigationByRole[role.id]
  const activeLabel = links.find((item) => location.pathname.endsWith(`/${item.path}`))?.label ?? 'Tổng quan'
  const initials = (user?.fullname || user?.username || 'U')
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()

  function handleSignOut() {
    signOut()
    navigate('/', { replace: true })
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar--open' : ''}`}>
        <a className="brand" href={`/${role.id}/dashboard`} aria-label="FixFlow - trang chủ">
          <span className="brand__mark">F</span>
          <span>fixflow<span className="brand__dot">.</span></span>
        </a>
        <div className="workspace-label">KHÔNG GIAN LÀM VIỆC</div>
        <nav className="side-nav" aria-label="Điều hướng chính">
          {links.map((item) => (
            <NavLink
              key={item.path}
              to={`/${role.id}/${item.path}`}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
            >
              <span className="nav-link__icon" aria-hidden="true"><item.icon size={17} strokeWidth={1.8} /></span>
              <span>{item.label}</span>
              {item.path === 'requests' && role.id !== 'equipment-user' && <span className="nav-link__count">5</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar__bottom">
          <div className="help-card">
            <span className="help-card__icon"><CircleHelp size={16} /></span>
            <div><strong>Cần trợ giúp?</strong><span>Liên hệ bộ phận hỗ trợ</span></div>
          </div>
          <button className="profile" onClick={handleSignOut} type="button" title="Đăng xuất">
            <span className="avatar avatar--profile">{initials}</span>
            <span className="profile__details"><strong>{user?.fullname || user?.username || 'Tài khoản'}</strong><small>{role.label}</small></span>
            <LogOut className="profile__more" size={17} />
          </button>
        </div>
      </aside>

      {menuOpen && <button className="sidebar-scrim" aria-label="Đóng menu" onClick={() => setMenuOpen(false)} />}

      <main className="main-area">
        <header className="topbar">
          <button className="menu-toggle" aria-label="Mở menu" onClick={() => setMenuOpen(true)}><Menu size={18} /></button>
          <div className="breadcrumbs"><span>Không gian làm việc</span><span className="breadcrumbs__slash">/</span><strong>{activeLabel}</strong></div>
          <div className="topbar__actions">
            <span className="role-badge">{roles.find((item) => item.id === role.id)?.label}</span>
            <button className="icon-button notification-button" aria-label="Thông báo" type="button"><Bell size={17} /><span /></button>
            <span className="avatar avatar--top">MA</span>
          </div>
        </header>
        <div className="page-content"><Outlet /></div>
      </main>
    </div>
  )
}
