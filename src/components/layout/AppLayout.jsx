import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ArrowUp, Bell, LogOut, Menu } from 'lucide-react'
import { appLogo, appName } from '../../config/branding.js'
import { navigationByRole, roles } from '../../config/navigation.js'
import { useAuth } from '../../hooks/useAuth.js'
import { getMaintenanceRequests } from '../../services/api/requests.js'
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  streamNotifications,
} from '../../services/api/notifications.js'
import { notifyRequestError } from '../../services/feedback/toast.js'
import { formatDate } from '../../utils/formatters.js'
import './AppLayout.css'

const BACK_TO_TOP_POSITION_KEY = 'cmms-back-to-top-position'
const BACK_TO_TOP_SIZE = 50
const BACK_TO_TOP_EDGE_GAP = 16

function clampBackToTopPosition(left, top) {
  return {
    left: Math.max(0, Math.min(left, window.innerWidth - BACK_TO_TOP_SIZE)),
    top: Math.max(0, Math.min(top, window.innerHeight - BACK_TO_TOP_SIZE)),
  }
}

function saveBackToTopPosition(position) {
  try {
    localStorage.setItem(BACK_TO_TOP_POSITION_KEY, JSON.stringify(position))
  } catch {
    // Keep the current position usable when browser storage is unavailable.
  }
}

function getInitialBackToTopPosition() {
  try {
    const savedPosition = JSON.parse(localStorage.getItem(BACK_TO_TOP_POSITION_KEY) ?? 'null')
    if (Number.isFinite(savedPosition?.left) && Number.isFinite(savedPosition?.top)) {
      return clampBackToTopPosition(savedPosition.left, savedPosition.top)
    }
  } catch {
    // Fall back to the default position when stored data is invalid or unavailable.
  }
  return clampBackToTopPosition(
    window.innerWidth - BACK_TO_TOP_SIZE - BACK_TO_TOP_EDGE_GAP,
    window.innerHeight - BACK_TO_TOP_SIZE - 88,
  )
}

function getBreadcrumbItems(pathname, role, links) {
  const [, , section, resourceId] = pathname.split('/')
  const menuItem = links.find((item) => item.path === section)
  const menuLabels = {
    equipment: 'Thiết bị',
    'work-orders': 'Task',
    users: 'Người dùng',
  }
  const menuLabel = menuItem?.label ?? menuLabels[section]
  if (!menuLabel) return []

  const sectionPath = `/${role.id}/${section}`
  const items = [{ label: menuLabel, to: sectionPath }]
  const listLabels = {
    equipment: 'Danh sách thiết bị',
    'work-orders': 'Danh sách Task',
    users: 'Danh sách người dùng',
  }
  if (listLabels[section]) items.push({ label: listLabels[section], to: sectionPath })

  if (resourceId) {
    const detailLabels = {
      equipment: 'Chi tiết thiết bị',
      'work-orders': 'Chi tiết Task',
      users: 'Hồ sơ người dùng',
    }
    items.push({
      label: detailLabels[section] ?? 'Chi tiết',
      to: pathname,
    })
  } else if (section !== 'equipment' && section !== 'work-orders' && section !== 'users') {
    items[0] = { label: menuLabel, to: pathname }
  }

  return items
}

function parseNotificationEventData(data) {
  if (typeof data !== 'string') return data
  try {
    return JSON.parse(data)
  } catch {
    throw new Error('Dữ liệu thông báo đẩy không hợp lệ.')
  }
}

function compareNotifications(left, right) {
  const leftTime = new Date(left.createdAt ?? 0).getTime()
  const rightTime = new Date(right.createdAt ?? 0).getTime()
  if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) {
    return rightTime - leftTime
  }
  return Number(right.id) - Number(left.id)
}

function limitNotificationItems(items) {
  const uniqueItems = [...new Map(items.map((item) => [String(item.id), item])).values()]
    .sort(compareNotifications)
  const unread = uniqueItems.filter((item) => !item.isRead)
  const recentRead = uniqueItems.filter((item) => item.isRead).slice(0, 5)
  return [...unread, ...recentRead].sort(compareNotifications)
}

async function fetchUnreadNotifications() {
  const notifications = []
  let cursor
  let hasMore = true
  while (hasMore) {
    const params = new URLSearchParams({ limit: '50', unreadOnly: 'true' })
    if (cursor) params.set('cursor', String(cursor))
    const result = await getNotifications(`?${params}`)
    if (!Array.isArray(result?.items)) throw new Error('Danh sách thông báo trả về không đúng định dạng.')
    notifications.push(...result.items)
    if (!result.nextCursor) {
      hasMore = false
      continue
    }
    if (String(result.nextCursor) === String(cursor)) throw new Error('Không thể tải tiếp danh sách thông báo.')
    cursor = result.nextCursor
  }
  return notifications
}

async function fetchRecentReadNotifications() {
  const notifications = []
  const seenIds = new Set()
  let cursor
  while (notifications.length < 5) {
    const params = new URLSearchParams({ limit: '50' })
    if (cursor) params.set('cursor', String(cursor))
    const result = await getNotifications(`?${params}`)
    if (!Array.isArray(result?.items)) throw new Error('Danh sách thông báo trả về không đúng định dạng.')
    for (const notification of result.items) {
      if (notification.isRead && !seenIds.has(String(notification.id))) {
        notifications.push(notification)
        seenIds.add(String(notification.id))
        if (notifications.length === 5) break
      }
    }
    if (!result.nextCursor || String(result.nextCursor) === String(cursor)) break
    cursor = result.nextCursor
  }
  return notifications
}

function playNotificationSound(audioContext) {
  if (!audioContext || audioContext.state !== 'running') return
  const startAt = audioContext.currentTime
  const oscillator = audioContext.createOscillator()
  const volume = audioContext.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.setValueAtTime(880, startAt)
  volume.gain.setValueAtTime(0.0001, startAt)
  volume.gain.exponentialRampToValueAtTime(0.16, startAt + 0.02)
  volume.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.24)
  oscillator.connect(volume)
  volume.connect(audioContext.destination)
  oscillator.start(startAt)
  oscillator.stop(startAt + 0.25)
}

export default function AppLayout({ role }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [notificationPanelOpen, setNotificationPanelOpen] = useState(false)
  const [backToTopPosition, setBackToTopPosition] = useState(getInitialBackToTopPosition)
  const notificationMenuRef = useRef(null)
  const backToTopDragRef = useRef(null)
  const suppressBackToTopClickRef = useRef(false)
  const audioContextRef = useRef(null)
  const pendingNotificationSoundRef = useRef(false)
  const unreadCountRef = useRef(null)
  const notificationPushVersionRef = useRef(0)
  const liveNotificationEventsRef = useRef(new Map())
  const notificationLoadIdRef = useRef(0)
  const [notificationState, setNotificationState] = useState({
    items: [],
    unreadCount: null,
    loading: false,
    listError: null,
    streamError: null,
  })
  const [pendingRequestCount, setPendingRequestCount] = useState(null)
  const navigate = useNavigate()
  const location = useLocation()
  const { user, signOut } = useAuth()
  const links = navigationByRole[role.id]
  const menuLinks = links.filter((item) => item.path !== 'settings')
  const breadcrumbItems = getBreadcrumbItems(location.pathname, role, links)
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
    function keepBackToTopInViewport() {
      setBackToTopPosition((position) => {
        const nextPosition = clampBackToTopPosition(position.left, position.top)
        saveBackToTopPosition(nextPosition)
        return nextPosition
      })
    }
    window.addEventListener('resize', keepBackToTopInViewport)
    return () => window.removeEventListener('resize', keepBackToTopInViewport)
  }, [])

  function handleBackToTopPointerDown(event) {
    if (event.button !== 0) return
    const bounds = event.currentTarget.getBoundingClientRect()
    event.currentTarget.setPointerCapture(event.pointerId)
    backToTopDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: bounds.left,
      startTop: bounds.top,
      moved: false,
    }
  }

  function handleBackToTopPointerMove(event) {
    const drag = backToTopDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const deltaX = event.clientX - drag.startX
    const deltaY = event.clientY - drag.startY
    if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) drag.moved = true
    if (!drag.moved) return
    const position = clampBackToTopPosition(drag.startLeft + deltaX, drag.startTop + deltaY)
    setBackToTopPosition(position)
    saveBackToTopPosition(position)
  }

  function handleBackToTopPointerEnd(event) {
    const drag = backToTopDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    suppressBackToTopClickRef.current = drag.moved
    backToTopDragRef.current = null
  }

  function handleBackToTopPointerCancel(event) {
    const drag = backToTopDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    suppressBackToTopClickRef.current = false
    backToTopDragRef.current = null
  }

  function handleBackToTopClick(event) {
    if (suppressBackToTopClickRef.current) {
      suppressBackToTopClickRef.current = false
      event.preventDefault()
      return
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  useEffect(() => {
    const unlockAudio = () => {
      if (!window.AudioContext) return
      if (!audioContextRef.current) audioContextRef.current = new window.AudioContext()
      const context = audioContextRef.current
      const resume = context.state === 'suspended' ? context.resume() : Promise.resolve()
      resume.then(() => {
        if (pendingNotificationSoundRef.current) {
          pendingNotificationSoundRef.current = false
          playNotificationSound(context)
        }
      }).catch(notifyRequestError)
    }
    window.addEventListener('pointerdown', unlockAudio, { once: true })
    window.addEventListener('keydown', unlockAudio, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlockAudio)
      window.removeEventListener('keydown', unlockAudio)
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(notifyRequestError)
      }
    }
  }, [])

  useEffect(() => {
    if (!notificationPanelOpen) return undefined
    function handleOutsidePointerDown(event) {
      if (!notificationMenuRef.current?.contains(event.target)) setNotificationPanelOpen(false)
    }
    function handleEscape(event) {
      if (event.key === 'Escape') setNotificationPanelOpen(false)
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [notificationPanelOpen])

  async function loadNotificationPanel() {
    const requestId = ++notificationLoadIdRef.current
    const pushVersionAtStart = notificationPushVersionRef.current
    setNotificationState((current) => ({ ...current, loading: true, listError: null }))
    try {
      const [unreadNotifications, recentReadNotifications] = await Promise.all([
        fetchUnreadNotifications(),
        fetchRecentReadNotifications(),
      ])
      if (requestId !== notificationLoadIdRef.current) return
      const apiIds = new Set([...unreadNotifications, ...recentReadNotifications].map((item) => String(item.id)))
      const pushedWhileLoading = [...liveNotificationEventsRef.current.entries()]
        .filter(([, event]) => event.version > pushVersionAtStart && !apiIds.has(String(event.notification.id)))
        .map(([, event]) => event.notification)
      const items = limitNotificationItems([
        ...unreadNotifications,
        ...recentReadNotifications,
        ...pushedWhileLoading,
      ])
      const unreadCount = unreadNotifications.length
        + pushedWhileLoading.filter((item) => !item.isRead).length
      unreadCountRef.current = unreadCount
      setNotificationState((current) => ({
        ...current,
        items,
        unreadCount,
        loading: false,
        listError: null,
      }))
    } catch (error) {
      if (requestId !== notificationLoadIdRef.current) return
      setNotificationState((current) => ({ ...current, loading: false, listError: error }))
      notifyRequestError(error)
    }
  }

  function ringForNotification() {
    const audioContext = audioContextRef.current
    if (audioContext?.state === 'running') {
      playNotificationSound(audioContext)
      return
    }
    pendingNotificationSoundRef.current = true
  }

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    let errorReported = false
    let retryTimer
    let retryDelay = 1000
    const connect = () => {
      streamNotifications(
        (event) => {
          if (!active) return
          if (!['ready', 'notification', 'unread-count', 'unread_count', 'count', 'message', 'resync'].includes(event.event)) return
          try {
            const data = parseNotificationEventData(event.data)
            const pushedUnreadCount = Number(
              typeof data === 'number' || typeof data === 'string'
                ? data
                : data?.unreadCount ?? data?.count,
            )
            const hasPushedUnreadCount = Number.isSafeInteger(pushedUnreadCount) && pushedUnreadCount >= 0
            if (event.event === 'ready') {
              if (hasPushedUnreadCount) {
                unreadCountRef.current = pushedUnreadCount
              }
              setNotificationState((current) => ({
                ...current,
                loading: false,
                unreadCount: unreadCountRef.current,
                streamError: null,
              }))
            } else if (['unread-count', 'unread_count', 'count'].includes(event.event)
              || (event.event === 'message' && hasPushedUnreadCount)) {
              if (!hasPushedUnreadCount) {
                throw new Error('Số lượng thông báo chưa đọc không hợp lệ.')
              }
              if (pushedUnreadCount > (unreadCountRef.current ?? 0)) ringForNotification()
              unreadCountRef.current = pushedUnreadCount
              setNotificationState((current) => {
                return { ...current, unreadCount: pushedUnreadCount, streamError: null }
              })
            } else if (event.event === 'notification') {
              if (!data || !Number.isSafeInteger(Number(data.id))) {
                if (hasPushedUnreadCount) {
                  if (pushedUnreadCount > (unreadCountRef.current ?? 0)) ringForNotification()
                  unreadCountRef.current = pushedUnreadCount
                  setNotificationState((current) => {
                    return { ...current, unreadCount: pushedUnreadCount, streamError: null }
                  })
                  return
                }
                throw new Error('Dữ liệu thông báo đẩy không hợp lệ.')
              }
              const notification = { ...data, isRead: data.isRead ?? false }
              const notificationId = String(notification.id)
              const knownEvent = liveNotificationEventsRef.current.has(notificationId)
              if (!knownEvent) {
                notificationPushVersionRef.current += 1
                liveNotificationEventsRef.current.set(notificationId, {
                  notification,
                  version: notificationPushVersionRef.current,
                })
              }
              const nextUnreadCount = Number.isSafeInteger(pushedUnreadCount)
                ? pushedUnreadCount
                : knownEvent || notification.isRead || unreadCountRef.current === null
                  ? unreadCountRef.current
                  : unreadCountRef.current + 1
              if (!knownEvent && !notification.isRead
                && (Number.isSafeInteger(pushedUnreadCount)
                  ? pushedUnreadCount > (unreadCountRef.current ?? 0)
                  : true)) ringForNotification()
              unreadCountRef.current = nextUnreadCount
              setNotificationState((current) => {
                const exists = current.items.some((item) => String(item.id) === notificationId)
                return {
                  ...current,
                  items: exists ? current.items : limitNotificationItems([notification, ...current.items]),
                  unreadCount: nextUnreadCount,
                  streamError: null,
                }
              })
            } else if (event.event === 'resync') {
              setNotificationState((current) => ({
                ...current,
                streamError: new Error('Không thể đồng bộ toàn bộ thông báo đã bỏ lỡ.'),
              }))
            }
          } catch (error) {
            setNotificationState((current) => ({ ...current, streamError: error, loading: false }))
            notifyRequestError(error)
          }
        },
        controller.signal,
        () => {
          if (!active) return
          errorReported = false
          retryDelay = 1000
          setNotificationState((current) => ({ ...current, streamError: null }))
        },
      )
        .catch((error) => {
          if (!active || controller.signal.aborted) return
          setNotificationState((current) => ({ ...current, loading: false, streamError: error }))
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
    const isRequestsPage = location.pathname.split('/')[2] === 'requests'
    if ((role.id !== 'admin' && role.id !== 'manager') || !isRequestsPage) return undefined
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
  }, [role.id, location.pathname])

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
        unreadCountRef.current = result.unreadCount
        setNotificationState((current) => ({
          ...current,
          items: limitNotificationItems(current.items.map((item) => item.id === notification.id ? { ...item, isRead: true } : item)),
          unreadCount: result.unreadCount,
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
      unreadCountRef.current = result.unreadCount
      setNotificationState((current) => ({
        ...current,
        items: limitNotificationItems(current.items.map((item) => ({ ...item, isRead: true }))),
        unreadCount: result.unreadCount,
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
          {menuLinks.map((item) => (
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
          <div className="profile">
            <Link aria-label="Mở cài đặt cá nhân" className="profile__account" to={`/${role.id}/settings`}>
              <span className="avatar avatar--profile">{initials}</span>
              <span className="profile__details"><strong>{user?.fullname || user?.username || 'Tài khoản'}</strong><small>{role.label}</small></span>
            </Link>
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
          <nav aria-label="Đường dẫn trang" className="breadcrumbs">
            {breadcrumbItems.map((item, index) => (
              <span className="breadcrumbs__item" key={`${item.to}-${item.label}`}>
                {index > 0 && <span aria-hidden="true" className="breadcrumbs__slash">/</span>}
                <Link aria-current={index === breadcrumbItems.length - 1 ? 'page' : undefined} to={item.to}>{item.label}</Link>
              </span>
            ))}
          </nav>
          <div className="topbar__actions">
            <span className="role-badge">{roles.find((item) => item.id === role.id)?.label}</span>
            <div className="notification-menu" ref={notificationMenuRef}>
              <button
                aria-expanded={notificationPanelOpen}
                aria-label={`Thông báo${notificationState.unreadCount ? `, ${notificationState.unreadCount} chưa đọc` : ''}`}
                className="icon-button notification-button"
                onClick={() => {
                  const opening = !notificationPanelOpen
                  setNotificationPanelOpen(opening)
                  if (opening) loadNotificationPanel()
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
                      <button onClick={loadNotificationPanel} type="button">Thử lại</button>
                    </div>
                  )}
                  {!notificationState.loading && notificationState.streamError && (
                    <div className="notification-panel__state notification-panel__state--error">
                      <span>{notificationState.streamError.message || 'Không thể nhận thông báo đẩy.'}</span>
                    </div>
                  )}
                  {!notificationState.loading && !notificationState.listError && notificationState.items.length === 0 && !notificationState.streamError && (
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
      <button
        aria-label="Quay lại đầu trang"
        className="back-to-top"
        onClick={handleBackToTopClick}
        onPointerCancel={handleBackToTopPointerCancel}
        onPointerDown={handleBackToTopPointerDown}
        onPointerMove={handleBackToTopPointerMove}
        onPointerUp={handleBackToTopPointerEnd}
        style={{ left: `${backToTopPosition.left}px`, top: `${backToTopPosition.top}px` }}
        type="button"
      >
        <ArrowUp aria-hidden="true" size={25} />
      </button>
    </div>
  )
}
