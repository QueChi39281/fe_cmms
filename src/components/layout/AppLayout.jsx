import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, CircleHelp, LogOut, Menu } from 'lucide-react'
import { appLogo, appName } from '../../config/branding.js'
import { navigationByRole, roles } from '../../config/navigation.js'
import { useAuth } from '../../hooks/useAuth.js'
import { getMaintenanceRequests } from '../../services/api/requests.js'
import {
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  streamNotifications,
} from '../../services/api/notifications.js'
import { notifyRequestError } from '../../services/feedback/toast.js'
import { formatDate } from '../../utils/formatters.js'
import './AppLayout.css'

export default function AppLayout({ role }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [notificationPanelOpen, setNotificationPanelOpen] = useState(false)
  const [notificationReloadKey, setNotificationReloadKey] = useState(0)
  const [notificationState, setNotificationState] = useState({
    items: [],
    unreadCount: null,
    loading: true,
    listError: null,
    countError: null,
  })
  const [pendingRequestCount, setPendingRequestCount] = useState(null)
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
  const menuToggleLabel = menuOpen
    ? 'Đóng menu'
    : sidebarCollapsed || window.matchMedia('(max-width: 760px)').matches
      ? 'Mở menu'
      : 'Thu gọn menu'

  useEffect(() => {
    let active = true
    const loadNotifications = () => {
      setNotificationState((current) => ({
        ...current,
        loading: current.items.length === 0,
        listError: null,
        countError: null,
      }))
      const listRequest = getNotifications()
        .then((notificationPage) => {
          if (!active) return
          if (!Array.isArray(notificationPage?.items)) {
            throw new Error('Danh sách thông báo trả về không đúng định dạng.')
          }
          setNotificationState((current) => ({ ...current, items: notificationPage.items }))
        })
        .catch((error) => {
          if (!active) return
          setNotificationState((current) => ({ ...current, listError: error }))
        })
      const countRequest = getUnreadNotificationCount()
        .then((countResult) => {
          if (!active) return
          if (!Number.isSafeInteger(countResult?.unreadCount)) {
            throw new Error('Số lượng thông báo trả về không đúng định dạng.')
          }
          setNotificationState((current) => ({ ...current, unreadCount: countResult.unreadCount }))
        })
        .catch((error) => {
          if (!active) return
          setNotificationState((current) => ({ ...current, countError: error }))
        })
      Promise.all([listRequest, countRequest]).finally(() => {
        if (active) setNotificationState((current) => ({ ...current, loading: false }))
      })
    }

    loadNotifications()
    const intervalId = window.setInterval(loadNotifications, 60000)
    return () => {
      active = false
      window.clearInterval(intervalId)
    }
  }, [notificationReloadKey])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    let errorReported = false
    let retryTimer
    let retryDelay = 1000
    const connect = () => {
      streamNotifications(
        () => {
          if (active) setNotificationReloadKey((key) => key + 1)
        },
        controller.signal,
        () => {
          if (!active) return
          errorReported = false
          retryDelay = 1000
          setNotificationReloadKey((key) => key + 1)
        },
      )
        .catch((error) => {
          if (!active || controller.signal.aborted) return
          if (!errorReported) notifyRequestError(error)
          errorReported = true
          retryTimer = window.setTimeout(connect, retryDelay)
          retryDelay = Math.min(retryDelay * 2, 30000)
        })
    }
    connect()
    return () => {
      active = false
      controller.abort()
      window.clearTimeout(retryTimer)
    }
  }, [])

  useEffect(() => {
    if (role.id !== 'admin' && role.id !== 'manager') return undefined
    let active = true
    let errorReported = false
    const loadPendingRequestCount = () => {
      getMaintenanceRequests('?page=1&limit=1&me=false')
        .then((result) => {
          if (!active) return
          if (!Number.isSafeInteger(result?.total) || result.total < 0) {
            throw new Error('Dữ liệu yêu cầu sửa chữa trả về không đúng định dạng.')
          }
          setPendingRequestCount(result.total)
          errorReported = false
        })
        .catch((error) => {
          if (!active) return
          setPendingRequestCount(null)
          if (!errorReported) notifyRequestError(error)
          errorReported = true
        })
    }

    loadPendingRequestCount()
    const intervalId = window.setInterval(loadPendingRequestCount, 60000)
    window.addEventListener('cmms:requests-updated', loadPendingRequestCount)
    return () => {
      active = false
      window.clearInterval(intervalId)
      window.removeEventListener('cmms:requests-updated', loadPendingRequestCount)
    }
  }, [role.id])

  function handleSignOut() {
    signOut()
    navigate('/', { replace: true })
  }

  function toggleSidebar() {
    if (window.matchMedia('(max-width: 760px)').matches) {
      setMenuOpen((open) => !open)
      return
    }
    setSidebarCollapsed((collapsed) => !collapsed)
  }

  async function handleNotificationSelect(notification) {
    if (!notification.isRead) {
      try {
        const result = await markNotificationRead(notification.id)
        setNotificationState((current) => ({
          ...current,
          items: current.items.map((item) => item.id === notification.id ? { ...item, isRead: true } : item),
          unreadCount: result.unreadCount,
          countError: null,
        }))
      } catch (error) {
        notifyRequestError(error)
      }
    }

    setNotificationPanelOpen(false)
    if (notification.refType === 'ticket') navigate(`/${role.id}/requests`)
    if (notification.refType === 'task' && notification.refId) navigate(`/${role.id}/work-orders/${notification.refId}`)
    if (notification.refType === 'device' && notification.refId) navigate(`/${role.id}/equipment/${notification.refId}`)
  }

  async function handleMarkAllNotificationsRead() {
    try {
      const result = await markAllNotificationsRead()
      setNotificationState((current) => ({
        ...current,
        items: current.items.map((item) => ({ ...item, isRead: true })),
        unreadCount: result.unreadCount,
        countError: null,
      }))
    } catch (error) {
      notifyRequestError(error)
    }
  }

  return (
    <div className={`app-shell${sidebarCollapsed ? ' app-shell--sidebar-collapsed' : ''}`}>
      <aside className={`sidebar ${menuOpen ? 'sidebar--open' : ''}`}>
        <a className="brand" href={`/${role.id}/dashboard`} aria-label={`${appName} - trang chủ`}>
          <img alt="" className="brand__logo" src={appLogo} />
          <span className="brand__name">{appName}</span>
        </a>
        <div className="workspace-label">KHÔNG GIAN LÀM VIỆC</div>
        <nav className="side-nav" aria-label="Điều hướng chính">
          {links.map((item) => (
            <NavLink
              aria-label={item.label}
              key={item.path}
              to={`/${role.id}/${item.path}`}
              onClick={() => setMenuOpen(false)}
              title={item.label}
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
            >
              <span className="nav-link__icon" aria-hidden="true"><item.icon size={17} strokeWidth={1.8} /></span>
              <span>{item.label}</span>
              {item.path === 'requests' && pendingRequestCount !== null && (
                <span className="nav-link__count">{pendingRequestCount > 99 ? '99+' : pendingRequestCount}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar__bottom">
          <div className="help-card">
            <span className="help-card__icon"><CircleHelp size={16} /></span>
            <div><strong>Cần trợ giúp?</strong><span>Liên hệ bộ phận hỗ trợ</span></div>
          </div>
          <div className="profile">
            <button
              className="profile__account"
              onClick={() => navigate(`/${role.id}/settings`)}
              title="Cài đặt cá nhân"
              type="button"
            >
              <span className="avatar avatar--profile">{initials}</span>
              <span className="profile__details"><strong>{user?.fullname || user?.username || 'Tài khoản'}</strong><small>{role.label}</small></span>
            </button>
            <button aria-label="Đăng xuất" className="profile__logout" onClick={handleSignOut} title="Đăng xuất" type="button">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      {menuOpen && <button className="sidebar-scrim" aria-label="Đóng menu" onClick={() => setMenuOpen(false)} />}

      <main className="main-area">
        <header className="topbar">
          <button
            aria-label={menuToggleLabel}
            className="menu-toggle"
            onClick={toggleSidebar}
            title={menuToggleLabel}
            type="button"
          ><Menu size={18} /></button>
          <div className="breadcrumbs"><span>Không gian làm việc</span><span className="breadcrumbs__slash">/</span><strong>{activeLabel}</strong></div>
          <div className="topbar__actions">
            <span className="role-badge">{roles.find((item) => item.id === role.id)?.label}</span>
            <div className="notification-menu">
              <button
                aria-expanded={notificationPanelOpen}
                aria-label={`Thông báo${notificationState.unreadCount ? `, ${notificationState.unreadCount} chưa đọc` : ''}`}
                className="icon-button notification-button"
                onClick={() => {
                  const opening = !notificationPanelOpen
                  setNotificationPanelOpen(opening)
                  if (opening) setNotificationReloadKey((key) => key + 1)
                }}
                type="button"
              >
                <Bell size={17} />
                {notificationState.unreadCount > 0 && (
                  <span className="notification-button__count">{notificationState.unreadCount > 99 ? '99+' : notificationState.unreadCount}</span>
                )}
              </button>
              {notificationPanelOpen && (
                <section aria-label="Danh sách thông báo" className="notification-panel">
                  <header className="notification-panel__header">
                    <div><strong>Thông báo</strong><small>{notificationState.unreadCount ?? '—'} chưa đọc</small></div>
                    {notificationState.unreadCount > 0 && (
                      <button className="notification-panel__mark-all" onClick={handleMarkAllNotificationsRead} type="button">Đọc tất cả</button>
                    )}
                  </header>
                  {notificationState.loading && <p className="notification-panel__state">Đang tải thông báo...</p>}
                  {!notificationState.loading && notificationState.listError && (
                    <div className="notification-panel__state notification-panel__state--error">
                      <span>{notificationState.listError.message || 'Không thể tải danh sách thông báo.'}</span>
                      <button onClick={() => setNotificationReloadKey((key) => key + 1)} type="button">Thử lại</button>
                    </div>
                  )}
                  {!notificationState.loading && !notificationState.listError && notificationState.items.length === 0 && (
                    <p className="notification-panel__state">Bạn chưa có thông báo.</p>
                  )}
                  {!notificationState.loading && !notificationState.listError && notificationState.items.map((notification) => (
                    <button
                      className={`notification-item${notification.isRead ? '' : ' notification-item--unread'}`}
                      key={notification.id}
                      onClick={() => handleNotificationSelect(notification)}
                      type="button"
                    >
                      <span className="notification-item__title">{notification.title}</span>
                      {notification.content && <span className="notification-item__content">{notification.content}</span>}
                      <span className="notification-item__time">{notification.createdAt ? formatDate(notification.createdAt) : ''}</span>
                    </button>
                  ))}
                  {!notificationState.loading && notificationState.countError && (
                    <p className="notification-panel__state notification-panel__state--error">
                      Không thể tải số thông báo chưa đọc: {notificationState.countError.message}
                    </p>
                  )}
                </section>
              )}
            </div>
            <button
              aria-label="Mở cài đặt cá nhân"
              className="avatar avatar--top"
              onClick={() => navigate(`/${role.id}/settings`)}
              title="Cài đặt cá nhân"
              type="button"
            >{initials}</button>
          </div>
        </header>
        <div className="page-content"><Outlet /></div>
      </main>
    </div>
  )
}
